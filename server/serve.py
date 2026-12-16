#!/usr/bin/env python3
"""Serve the dashboard on this computer only, without browser caching.

A reload always picks up new code and the latest connector snapshot. Binding to
127.0.0.1 keeps site/private/ (business data) off the local network.

Usage: python3 server/serve.py [port]    (default 8000)
"""
import functools
import http.server
import json
import os
import pathlib
import socket
import subprocess
import sys
import time
from datetime import datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent   # the project folder
SITE = ROOT / "site"
STATUS = SITE / "private" / "pull-status.json"
PLAN = SITE / "private" / "plan.json"   # tasks, ideas and the rest of the planning data
TEAM_PLAN = SITE / "data" / "team-plan.json"   # the same, tracked in git: a new laptop and Supabase start from it
CONNECTOR = SITE / "private" / "connector.json"
STORE = SITE / "private" / "store.json"


def pull_status():
    try:
        return json.loads(STATUS.read_text())
    except (OSError, ValueError):
        return {}


def start_pull():
    """Start pull.py detached (it refuses to run twice) and wait until it reports in."""
    before = pull_status().get("startedAt")
    subprocess.Popen([sys.executable, str(ROOT / "server" / "pull.py")], cwd=str(ROOT), start_new_session=True,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(25):
        time.sleep(0.2)
        s = pull_status()
        if s.get("startedAt") != before or s.get("running"):
            return s
    return pull_status()


# ---------------------------------------------------------------- Claude in the dashboard
# The page can ask the Claude Code on this computer to write a draft, answer a question
# about the numbers, or save a draft into Klaviyo. Nothing here can send or schedule.
BRAND = (
    "You are helping the team at Serenity Art & Home, an Australian online store that sells feng shui "
    "jewellery (jade, cinnabar and obsidian bracelets and necklaces), cleansing items and home pieces. "
    "Voice: warm, plain and specific, respectful of Chinese tradition, never hype. Australian spelling. "
    "No em dashes. No emojis unless the brief asks for them."
)
# Klaviyo tools a push may use: look things up, and create drafts. Sending, scheduling,
# deleting and profile changes are not on the list, so Claude Code refuses them.
KLAVIYO_DRAFT_TOOLS = ["get_account_details", "get_lists", "get_segments", "get_campaigns", "get_campaign", "get_campaign_message",
                       "list_email_templates", "get_email_template", "create_email_template", "create_campaign",
                       "create_campaign_message", "update_campaign_message", "assign_template_to_campaign_message"]


def run_claude(prompt, allowed=None, timeout=240):
    """Run one prompt through Claude Code and return (ok, text)."""
    import pull
    claude = pull.find_claude()
    if not claude:
        return False, "Claude Code was not found on this computer."
    cmd = [claude, "-p", prompt, "--output-format", "json", "--tools", ""]
    if allowed:
        cmd += ["--allowedTools", ",".join(allowed)]
    else:
        cmd += ["--strict-mcp-config"]      # plain writing: no connectors needed, starts faster
    try:
        out = subprocess.run(cmd, check=False, cwd=str(ROOT), stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return False, "Claude took too long and was stopped."
    try:
        res = json.loads(out.stdout)
        return (not res.get("is_error")), str(res.get("result") or "").strip()
    except ValueError:
        return False, (out.stderr or out.stdout or "Claude returned nothing.").strip()[-400:]


def json_block(text):
    """The first {...} object in Claude's reply, or None."""
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        return json.loads(text[start:end + 1])
    except ValueError:
        return None


def voice(req):
    """The team's own voice notes from the drafter, or the built-in starting point."""
    notes = str(req.get("voice") or "").strip()[:3000]
    return f"You are helping the team at Serenity Art & Home. {notes}" if notes else BRAND


def claude_draft(req):
    sms = req.get("kind") == "SMS"
    brief = str(req.get("brief") or "").strip()[:4000]
    if not brief:
        return {"ok": False, "error": "Write a brief first: what is it about, who is it for, what should they do?"}
    shape = ('Reply with only this JSON: {"body": "..."}. One SMS, 160 characters or fewer if you can and never over 300. '
             'Start with "Serenity:", use [LINK] where the link goes, end with "Reply STOP to opt out".') if sms else (
             'Reply with only this JSON: {"subject": "...", "preview": "...", "body": "..."}. Subject under 50 characters. '
             'Preview text under 90 characters and not a repeat of the subject. Body in plain text, 100 to 200 words, short paragraphs, '
             'one clear call to action, [LINK] where the link goes, signed "Serenity Art & Home".')
    ok, text = run_claude(f"{voice(req)}\n\nWrite {'an SMS' if sms else 'a marketing email'} from this brief.\n\nBrief:\n{brief}\n\n{shape}")
    data = json_block(text) if ok else None
    if not data or not data.get("body"):
        return {"ok": False, "error": text[:400] or "Claude did not return a draft."}
    return {"ok": True, "subject": data.get("subject", ""), "preview": data.get("preview", ""), "body": data["body"]}


def claude_ask(req):
    question = str(req.get("question") or "").strip()[:2000]
    if not question:
        return {"ok": False, "error": "Type a question first."}
    context = str(req.get("context") or "")[:12000]
    ok, text = run_claude(f"{voice(req)}\n\nAnswer the team's question using the dashboard numbers below. Lead with the answer, keep it under 150 words, "
                          f"plain text only, and say so if the numbers cannot answer it.\n\nDashboard numbers:\n{context}\n\nQuestion: {question}")
    return {"ok": ok, "text": text} if ok else {"ok": False, "error": text[:400]}


def klaviyo_push(req):
    sms = req.get("kind") == "SMS"
    name = str(req.get("title") or "Dashboard draft").strip()[:120]
    body = str(req.get("body") or "").strip()[:20000]
    audience = str(req.get("audience") or "").strip()[:200]
    if not body:
        return {"ok": False, "error": "The draft is empty."}
    rules = ("Rules that override everything else: create DRAFTS only. Never send, schedule, delete or change an audience, "
             "and never touch profiles. If a step would do any of those, stop and report. Do not guess an audience.")
    if sms:
        task = (f'Save this SMS in Klaviyo as a draft SMS campaign named "{name}". '
                + (f'Use the list or segment named "{audience}" as its audience; if no list or segment has exactly that name, stop and report. ' if audience else
                   "No audience was given, so if Klaviyo needs one to create the campaign, do not create it and report that an audience name is needed. ")
                + f"Leave it unscheduled.\n\nSMS text:\n{body}")
    else:
        task = (f'Save this email in Klaviyo as an email template named "{name}" (simple, clean HTML: one paragraph per paragraph of the text, nothing added or reworded). '
                + (f'Then create a draft email campaign named "{name}" for the list or segment named "{audience}" using that template, with the subject and preview text below, and leave it unscheduled. '
                   f'If no list or segment has exactly that name, keep the template and report that the campaign was not created. ' if audience else
                   "No audience was given, so create the template only. ")
                + f"\n\nSubject: {req.get('subject', '')}\nPreview text: {req.get('preview', '')}\n\nBody:\n{body}")
    allowed = ["ToolSearch"] + [f"mcp__claude_ai_Klaviyo__{t}" for t in KLAVIYO_DRAFT_TOOLS]
    ok, text = run_claude(f"{rules}\n\n{task}\n\nFinish with one line that starts with DONE: or FAILED: and says exactly what now exists in Klaviyo and what it is called.",
                          allowed=allowed, timeout=420)
    last = (text.splitlines() or [""])[-1].strip()
    done = ok and last.upper().startswith("DONE")
    return {"ok": done, "text": last[:500]} if done else {"ok": False, "error": (last or text)[:500] or "Claude did not confirm the draft."}


def save_plan(raw):
    """Keep the planning data on disk, so it survives a browser that clears its storage.

    The page reads it back as private/plan.json. The first save of each day keeps the
    previous file as plan.<date>.json (the last 14 are kept).
    """
    try:
        data = json.loads(raw)
    except ValueError:
        return {"ok": False}
    if not isinstance(data, dict) or not isinstance(data.get("tables"), dict):
        return {"ok": False}
    PLAN.parent.mkdir(parents=True, exist_ok=True)
    backup = PLAN.with_name(f"plan.{time.strftime('%Y-%m-%d')}.json")
    if PLAN.exists() and not backup.exists():
        backup.write_bytes(PLAN.read_bytes())
        for old in sorted(PLAN.parent.glob("plan.20*.json"))[:-14]:
            old.unlink()
    write_atomic(PLAN, raw)
    # The copy that travels with the repo. Who is signed in on this computer stays out of it.
    shared = {k: v for k, v in data.items() if k != "me"}
    TEAM_PLAN.parent.mkdir(parents=True, exist_ok=True)
    write_atomic(TEAM_PLAN, (json.dumps(shared, indent=1, ensure_ascii=False) + "\n").encode())
    return {"ok": True}


def write_atomic(path, raw):
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(raw)
    tmp.replace(path)


def when(stamp):
    try:
        return datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0


def save_shared_pull(raw):
    """Take a newer pull that a teammate shared through Supabase.

    Writes connector.json (what the dashboard reads) and store.json (the saved history),
    so the next pull on this computer only asks for the days since theirs.
    """
    try:
        data = json.loads(raw)
    except ValueError:
        return {"ok": False}
    connector, store = (data.get("connector"), data.get("store")) if isinstance(data, dict) else (None, None)
    if not isinstance(connector, dict) or not connector.get("pulledAt") or not isinstance(connector.get("shopify"), dict):
        return {"ok": False}
    try:
        if json.loads(STATUS.read_text()).get("running"):
            return {"ok": False, "error": "A pull is running on this computer."}
    except (OSError, ValueError):
        pass
    try:
        mine = json.loads(CONNECTOR.read_text()).get("pulledAt")
    except (OSError, ValueError):
        mine = None
    if mine and when(mine) >= when(connector["pulledAt"]):
        return {"ok": True, "kept": True}   # this computer already has it, or something newer
    CONNECTOR.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(store, dict):
        write_atomic(STORE, json.dumps(store).encode())
    write_atomic(CONNECTOR, json.dumps(connector).encode())
    return {"ok": True}


# ---------------------------------------------------------------- Inspo library
# The saved Instagram posts. The folder sits outside the project; site/private/inspo links to it.
INSPO = SITE / "private" / "inspo"


def inspo_update(_req):
    """Start the library's own updater detached; the page follows it through inspo/status.json."""
    script = INSPO / "update.py"
    if not script.exists():
        return {"ok": False, "error": "The inspo library is not on this computer."}
    with open(INSPO.resolve() / "update.log", "ab") as log:
        subprocess.Popen([sys.executable, str(script.resolve())], cwd=str(INSPO.resolve()), start_new_session=True,
                         stdin=subprocess.DEVNULL, stdout=log, stderr=log)
    time.sleep(1)
    return {"ok": True}


def inspo_edit(req):
    """Keep a category the team corrected. It wins over Claude's sorting, now and after updates."""
    folder = INSPO.resolve()
    code, key, value = (str(req.get(k) or "") for k in ("code", "key", "value"))
    try:
        known = {p["code"] for p in json.loads((folder / "library.json").read_text(encoding="utf-8"))}
        options = json.loads((folder / "options.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"ok": False, "error": "The inspo library is not on this computer."}
    if code not in known or value not in options.get(key, []):
        return {"ok": False, "error": "That is not a category the library uses."}
    path = folder / "edits.json"
    edits = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    edits.setdefault(code, {})[key] = value
    write_atomic(path, json.dumps(edits, indent=1).encode())
    built = subprocess.run([sys.executable, str(folder / "build_page.py")], check=False, cwd=str(folder), capture_output=True, timeout=60)
    return {"ok": True} if built.returncode == 0 else {"ok": False, "error": "Saved, but the page could not be rebuilt."}


def inspo_batch(req):
    """Make posts in the background: a new batch, or one draft again with a change. batch/status.json follows it."""
    folder = INSPO.resolve()
    if not (folder / "batch.py").exists():
        return {"ok": False, "error": "The post maker is not on this computer."}
    try:
        status = json.loads((folder / "batch" / "status.json").read_text(encoding="utf-8"))
        if status.get("running"):
            os.kill(int(status.get("pid") or 0) or os.getpid(), 0)   # raises if that batch is no longer alive
            return {"ok": False, "error": "Posts are already being made. Wait for them to finish."}
    except (OSError, ValueError):
        pass
    text = lambda k: " ".join(str(req.get(k) or "").split())[:400]
    if req.get("redo"):
        if not inspo_draft_path(folder, req["redo"]):
            return {"ok": False, "error": "That draft is not here any more."}
        args = [f"--redo={req['redo']}", f"--note={text('note')}"]
    else:
        count = req.get("count")
        args = [str(count if type(count) is int and 1 <= count <= 10 else 6), f"--about={text('about')}"]
    with open(folder / "batch" / "batch.log", "ab") as log:
        subprocess.Popen([sys.executable, str(folder / "batch.py"), *args], cwd=str(folder), start_new_session=True,
                         stdin=subprocess.DEVNULL, stdout=log, stderr=log)
    time.sleep(1)
    return {"ok": True}


def inspo_draft_path(folder, name):
    """The draft's file, only for a name that is really in the drafts folder."""
    drafts = folder / "batch" / "drafts"
    if not drafts.is_dir() or name not in [p.name for p in drafts.iterdir()]:
        return None
    path = drafts / name / "draft.json"
    return path if path.exists() else None


def inspo_draft(req):
    """Keep the team's answer on a draft: Yes, No, a note, the caption, or that Jiali checked it."""
    folder = INSPO.resolve()
    path = inspo_draft_path(folder, req.get("name"))
    if not path:
        return {"ok": False, "error": "That draft is not here any more."}
    draft = json.loads(path.read_text(encoding="utf-8"))
    if req.get("verdict") in ("", "Yes", "No"):
        draft["verdict"] = req["verdict"]
    if isinstance(req.get("jiali"), bool):
        draft["jiali"] = req["jiali"]
    for key in ("note", "caption"):
        if isinstance(req.get(key), str):
            draft[key] = req[key].strip()[:3000]
    write_atomic(path, json.dumps(draft, ensure_ascii=False, indent=1).encode())
    subprocess.run([sys.executable, str(folder / "build_page.py")], check=False, cwd=str(folder), capture_output=True, timeout=60)
    return {"ok": True}


API = {"/api/claude/draft": claude_draft, "/api/claude/ask": claude_ask, "/api/klaviyo/draft": klaviyo_push,
       "/api/inspo/update": inspo_update, "/api/inspo/edit": inspo_edit,
       "/api/inspo/batch": inspo_batch, "/api/inspo/draft": inspo_draft}


LOCAL_HOSTS = ("localhost", "127.0.0.1")


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def local(self):
        # Only answer requests addressed to this computer by name. A web page can point
        # its own domain at 127.0.0.1 (DNS rebinding) but can't fake the Host header.
        return (self.headers.get("Host") or "").rsplit(":", 1)[0] in LOCAL_HOSTS

    def do_GET(self):
        return super().do_GET() if self.local() else self.send_error(404)

    def do_HEAD(self):
        return super().do_HEAD() if self.local() else self.send_error(404)

    def end_headers(self):
        # Revalidate every file on every load; unchanged files still come back as a quick 304
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_POST(self):
        # Buttons on the page. Only this page may call them: other sites can't send the
        # custom header, and the Host check blocks requests aimed at another name.
        if self.headers.get("X-Serenity") != "pull" or not self.local():
            return self.send_error(404)
        if self.path == "/api/pull":
            return self.reply(start_pull())
        if self.path in ("/api/plan", "/api/shared-pull"):
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                return self.send_error(400)
            if not 0 < length <= 20_000_000:
                return self.send_error(413)
            save = save_plan if self.path == "/api/plan" else save_shared_pull
            return self.reply(save(self.rfile.read(length)))
        if self.path in API:
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                return self.send_error(400)
            if not 0 <= length <= 200_000:
                return self.send_error(413)
            try:
                req = json.loads(self.rfile.read(length) or b"{}")
            except ValueError:
                return self.send_error(400)
            return self.reply(API[self.path](req if isinstance(req, dict) else {}))
        return self.send_error(404)

    def reply(self, data):
        body = json.dumps(data).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def inherited_socket():
    """The listening socket the system already holds for us, if it started this script.

    After server/install.py, systemd (Linux) or launchd (macOS) holds the port and starts
    this script the first time SerenityRefreshDashboard.html asks for the dashboard.
    """
    if os.environ.get("LISTEN_PID") == str(os.getpid()) and os.environ.get("LISTEN_FDS") == "1":
        return socket.socket(fileno=3)                                    # systemd
    if os.environ.get("SERENITY_SOCKET_FD", "").isdigit():
        return socket.socket(fileno=int(os.environ["SERENITY_SOCKET_FD"]))   # launchd
    return None


def make_server(port, handler):
    held = inherited_socket()
    if not held:
        return http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler, bind_and_activate=False)
    httpd.socket.close()
    httpd.socket = held
    httpd.server_address = held.getsockname()
    return httpd


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    if sys.stderr is None:   # started without a console (pythonw on Windows): the request log needs somewhere to go
        sys.stdout = sys.stderr = open(os.devnull, "w")
    handler = functools.partial(NoCacheHandler, directory=str(SITE))
    with make_server(port, handler) as httpd:
        print(f"Serenity dashboard: http://localhost:{port}  (Ctrl+C to stop)")
        httpd.serve_forever()
