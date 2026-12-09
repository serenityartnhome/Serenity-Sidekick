#!/bin/sh
# Start the dashboard, pull fresh data in the background, and open it in the browser.
# Ctrl+C (or closing the window) stops the server; a pull already under way still finishes.
#
# Usage: ./launch.sh [port] [--no-pull]    (default port 8000)
#   Every launch runs /serenity-refresh through Claude Code (read-only, 5 to 10 minutes);
#   the page shows progress and loads the new data when it's done. --no-pull skips it.
#        ./launch.sh --install      make "SerenityRefreshDashboard.html" start the
#                                   dashboard when it is opened (nothing runs before that)
#        ./launch.sh --uninstall    undo that

DIR=$(cd "$(dirname "$0")" && pwd)

# Inside the VSCodium flatpak: run on the host instead
if [ -f /.flatpak-info ] && command -v flatpak-spawn >/dev/null; then
  exec flatpak-spawn --host "$DIR/launch.sh" "$@"
fi

# --install makes the .html opener start the dashboard (see server/install.py, which also
# covers macOS and Windows); --uninstall undoes it.
case "$1" in
  --install)   exec python3 "$DIR/server/install.py" ;;
  --uninstall) exec python3 "$DIR/server/install.py" --remove ;;
esac

# Double-clicked in Dolphin (no terminal): reopen in Konsole so it can be stopped
if [ ! -t 1 ] && command -v konsole >/dev/null; then
  exec konsole -e "$DIR/launch.sh" "$@"
fi

PORT=8000 PULL=1
for arg in "$@"; do
  case "$arg" in
    --no-pull) PULL= ;;
    *)         PORT=$arg ;;
  esac
done
URL="http://localhost:$PORT"

# Detached so closing the window doesn't cut a pull short
[ -n "$PULL" ] && setsid python3 "$DIR/server/pull.py" &

if curl -s -o /dev/null "$URL/"; then
  echo "Already running at $URL, opening it."
  xdg-open "$URL" >/dev/null 2>&1
  exit 0
fi

(sleep 1 && xdg-open "$URL" >/dev/null 2>&1) &
exec python3 "$DIR/server/serve.py" "$PORT"
