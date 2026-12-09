#!/usr/bin/env python3
"""Make SerenityRefreshDashboard.html start the dashboard when it is opened.

A web page cannot start a program, so each system is told to start the server the
first time something asks for it. Nothing of ours runs before that.

  Linux    systemd holds port 8000 and starts the server on the first connection.
  macOS    launchd does the same.
  Windows  the page asks Windows to open a "serenity-dashboard:" link, which is
           registered to start the server without a console window. The browser
           asks for permission before it does.

Usage: python3 server/install.py            set it up
       python3 server/install.py --remove   undo it
"""
import os
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SERVE = ROOT / "server" / "serve.py"
PORT = "8000"
NAME = "serenity-dashboard"


def run(*cmd):
    return subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def linux(remove):
    units = pathlib.Path.home() / ".config" / "systemd" / "user"
    sock, svc = units / f"{NAME}.socket", units / f"{NAME}.service"
    run("systemctl", "--user", "disable", "--now", sock.name, svc.name)
    if remove:
        sock.unlink(missing_ok=True)
        svc.unlink(missing_ok=True)
        return run("systemctl", "--user", "daemon-reload")
    units.mkdir(parents=True, exist_ok=True)
    sock.write_text("[Unit]\nDescription=Serenity dashboard, started on first visit\n\n"
                    f"[Socket]\nListenStream=127.0.0.1:{PORT}\n\n[Install]\nWantedBy=sockets.target\n")
    svc.write_text("[Unit]\nDescription=Serenity dashboard (this computer only)\n\n"
                   f'[Service]\nExecStart="{sys.executable}" "{SERVE}" {PORT}\nWorkingDirectory={ROOT}\n')
    return run("systemctl", "--user", "daemon-reload") and run("systemctl", "--user", "enable", "--now", sock.name)


def mac(remove):
    import plistlib
    label = "com.serenityartandhome.dashboard"
    plist = pathlib.Path.home() / "Library" / "LaunchAgents" / f"{label}.plist"
    domain = f"gui/{os.getuid()}"
    run("launchctl", "bootout", f"{domain}/{label}")
    if remove:
        plist.unlink(missing_ok=True)
        return True
    plist.parent.mkdir(parents=True, exist_ok=True)
    with open(plist, "wb") as f:
        plistlib.dump({
            "Label": label,
            "ProgramArguments": [sys.executable, str(SERVE), PORT],
            "WorkingDirectory": str(ROOT),
            # launchd holds the port and hands the listening socket over as standard input
            "Sockets": {"Listeners": {"SockNodeName": "127.0.0.1", "SockServiceName": PORT}},
            "inetdCompatibility": {"Wait": True},
            "EnvironmentVariables": {"SERENITY_SOCKET_FD": "0"},
        }, f)
    return run("launchctl", "bootstrap", domain, str(plist))


def windows(remove):
    import winreg
    key = rf"Software\Classes\{NAME}"
    if remove:
        for sub in (r"\shell\open\command", r"\shell\open", r"\shell", ""):
            try:
                winreg.DeleteKey(winreg.HKEY_CURRENT_USER, key + sub)
            except OSError:
                pass
        return True
    pythonw = pathlib.Path(sys.executable).with_name("pythonw.exe")   # no console window
    exe = pythonw if pythonw.exists() else pathlib.Path(sys.executable)
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key) as k:
        winreg.SetValueEx(k, None, 0, winreg.REG_SZ, "URL:Serenity dashboard")
        winreg.SetValueEx(k, "URL Protocol", 0, winreg.REG_SZ, "")
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, key + r"\shell\open\command") as k:
        winreg.SetValueEx(k, None, 0, winreg.REG_SZ, f'"{exe}" "{SERVE}" {PORT}')
    return True


if __name__ == "__main__":
    remove = "--remove" in sys.argv
    setup = windows if sys.platform == "win32" else mac if sys.platform == "darwin" else linux
    if not setup(remove):
        sys.exit("That did not work on this computer. Start the dashboard with the launch script instead.")
    print("Removed. Start the dashboard with the launch script from now on." if remove
          else "Done. SerenityRefreshDashboard.html now starts the dashboard when you open it.")
