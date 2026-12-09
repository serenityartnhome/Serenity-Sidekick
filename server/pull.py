#!/usr/bin/env python3
"""Pull fresh Meta, Shopify and Klaviyo data by running the /serenity-refresh skill
through Claude Code, unattended. launch.sh starts it in the background.

Claude reaches the accounts through the claude.ai connectors, read-only. What it fetches
is merged into the saved history (site/private/store.json, see store.py), so a pull only
asks for recent days, and site/private/connector.json is rewritten for the dashboard.
Progress goes to site/private/pull-status.json, which the dashboard polls, and the full
run log to site/private/pull.log.

Usage: python3 server/pull.py [--full]
  Pulls every time it's run; does nothing if a pull is already running.
  --full ignores the saved history and fetches all 90 days again.
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the project folder
PRIVATE = os.path.join(ROOT, "site", "private")
CONNECTOR = os.path.join(PRIVATE, "connector.json")
STATUS = os.path.join(PRIVATE, "pull-status.json")
LOG = os.path.join(PRIVATE, "pull.log")
TIMEOUT = 40 * 60   # seconds

PROMPT = (
    "Run the serenity-refresh skill now. This is an unattended run started by launch.sh: "
    "nobody can answer questions or approve anything, so use read-only calls only and never "
    "call a tool that changes Meta, Shopify or Klaviyo. Keep any working files in "
    "site/private/pull-tmp/ and delete that folder when done. Never write connector.json or "
    "store.json yourself: server/store.py merge does that, and only when its checks pass. Finish with one line: the 30-day revenue, spend, MER and verdict, "
    "or why the pull failed."
)

# Read-only tools only. Anything not listed is denied, because nobody is there to approve it.
META = ["ads_get_ad_entities", "ads_get_ad_accounts", "ads_get_field_context", "ads_get_opportunity_score",
        "ads_get_errors", "ads_insights_industry_benchmark", "ads_insights_performance_trend",
        "ads_insights_anomaly_signal", "ads_insights_advertiser_context", "ads_get_async_result",
        "ads_get_ig_accounts", "ads_get_ig_media"]
SHOPIFY = ["run-analytics-query", "graphql_query", "graphql_schema", "get-shop-info"]
KLAVIYO = ["get_flow_report", "get_campaign_report", "get_metrics", "get_metric"]
NODE = os.path.expanduser("~/.var/app/com.vscodium.codium/data/python/lib/python3.13/site-packages/playwright/driver/node")
ALLOWED = (["Read", "Glob", "Grep", "Write", "Edit", "Skill", "ToolSearch",
            "Bash(python3:*)", "Bash(date:*)", "Bash(TZ=Australia/Brisbane date:*)",
            "Bash(mkdir:*)", "Bash(rm -rf site/private/pull-tmp:*)", "Bash(node:*)", f"Bash({NODE}:*)"]
           + [f"mcp__claude_ai_Meta_Ad__{t}" for t in META]
           + [f"mcp__claude_ai_Shopify__{t}" for t in SHOPIFY]
           + [f"mcp__claude_ai_Klaviyo__{t}" for t in KLAVIYO])
SOURCE = {"claude_ai_Meta_Ad": "Meta", "claude_ai_Shopify": "Shopify", "claude_ai_Klaviyo": "Klaviyo"}


def find_claude():
    """Claude Code on PATH, else the newest binary bundled with the VSCodium extension."""
    found = os.environ.get("SERENITY_CLAUDE") or shutil.which("claude")
    if found:
        return found
    pattern = os.path.expanduser("~/.var/app/com.vscodium.codium/data/codium/extensions/"
                                 "anthropic.claude-code-*/resources/native-binary/claude")
    def version(path):
        return [int(n) for n in re.search(r"claude-code-([\d.]+)", path).group(1).split(".")]
    hits = sorted(glob.glob(pattern), key=version)
    return hits[-1] if hits else None


def now():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def pulled_at():
    try:
        with open(CONNECTOR) as f:
            return json.load(f).get("pulledAt")
    except (OSError, ValueError):
        return None


def read_status():
    try:
        with open(STATUS) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def write_status(**fields):
    s = {**read_status(), **fields}
    tmp = STATUS + ".tmp"
    with open(tmp, "w") as f:
        json.dump(s, f)
    os.replace(tmp, STATUS)


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except (OSError, TypeError):
        return False


def step_name(tool):
    """mcp__claude_ai_Meta_Ad__ads_get_ad_entities -> 'Meta: ads get ad entities'"""
    parts = tool.split("__")
    if len(parts) == 3 and parts[0] == "mcp":
        return f"{SOURCE.get(parts[1], parts[1])}: {parts[2].replace('_', ' ').replace('-', ' ')}"
    return {"Write": "Writing what was fetched", "Bash": "Checking and saving", "Skill": "Reading the refresh steps"}.get(tool, "")


def main():
    s = read_status()
    if s.get("running") and alive(s.get("pid")):
        print("A pull is already running.")
        return
    before = pulled_at()
    claude = find_claude()
    if not claude:
        write_status(running=False, ok=False, finishedAt=now(), message="Claude Code not found. Run /serenity-refresh in Claude Code instead.")
        print("Claude Code not found.")
        return

    started = time.time()
    full = "--full" in sys.argv
    write_status(running=True, pid=os.getpid(), startedAt=now(), finishedAt=None, ok=None, step="Starting Claude", calls=0, message="",
                 mode="full" if full else "recent")
    prompt = PROMPT + (" This is a full pull: run the plan with --full." if full else "")
    cmd = [claude, "-p", prompt, "--output-format", "stream-json", "--verbose",
           "--permission-mode", "acceptEdits", "--allowedTools", ",".join(ALLOWED)]
    calls, result = 0, None
    with open(LOG, "w") as log:
        proc = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=log, text=True)
        # Stop a pull that goes quiet too: the loop below only wakes up when Claude prints
        timer = threading.Timer(TIMEOUT, proc.kill)
        timer.start()
        for line in proc.stdout:
            log.write(line)
            log.flush()
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            if ev.get("type") == "assistant":
                for block in ev.get("message", {}).get("content", []):
                    if block.get("type") == "tool_use":
                        calls += 1
                        step = step_name(block.get("name", ""))
                        write_status(calls=calls, **({"step": step} if step else {}))
            elif ev.get("type") == "result":
                result = ev
        proc.wait()
        timer.cancel()

    after = pulled_at()
    ok = bool(after) and after != before and not (result or {}).get("is_error")
    text = ((result or {}).get("result") or "").strip().splitlines()
    message = text[-1] if text else ""
    if time.time() - started > TIMEOUT:
        message = "Stopped after 40 minutes. " + message
    if not ok and not message:
        message = "Claude stopped without writing new data. See site/private/pull.log."
    write_status(running=False, finishedAt=now(), ok=ok, step="", message=message[:400])
    print(("Done: " if ok else "Pull failed: ") + message)


if __name__ == "__main__":
    main()
