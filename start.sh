#!/usr/bin/env bash
# Focus Quest launcher. Runs the local FastAPI server on 127.0.0.1 (nothing
# leaves your machine) and opens the app in its own window.
#   ./start.sh            start the server if needed and open the app
#   ./start.sh stop       stop the background server
#   ./start.sh install    add a Focus Quest icon to the Ubuntu dock
#   ./start.sh uninstall  remove that icon
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
DIR="$PWD"

PORT="${FQ_PORT:-8080}"
URL="http://127.0.0.1:${PORT}/"
# The version makes the browser fetch a new release instead of a cached old one.
# Change it here and in index.html together.
APP_URL="${URL}?v=2"
PIDFILE=".server.pid"
[[ "$PORT" != 8080 ]] && PIDFILE=".server-${PORT}.pid"
VENV=".venv"
DESKTOP_FILE="$HOME/.local/share/applications/focus-quest.desktop"
LOG="${XDG_STATE_HOME:-$HOME/.local/state}/focus-quest/server.log"

# The Chrome profile the app window opens in: $FQ_CHROME_PROFILE, else the one
# you used last. Opening it explicitly keeps the dock icon matched to the window.
chrome_profile() {
  if [[ -n "${FQ_CHROME_PROFILE:-}" ]]; then echo "$FQ_CHROME_PROFILE"; return; fi
  python3 - <<'PY' 2>/dev/null || echo "Default"
import json, os
d = json.load(open(os.path.expanduser("~/.config/google-chrome/Local State")))
print(d.get("profile", {}).get("last_used") or "Default")
PY
}

healthy() {
  python3 -c "import sys, json, urllib.request; sys.exit(0 if json.load(urllib.request.urlopen(sys.argv[1], timeout=1)).get('app') == 'focus-quest' else 1)" "${URL}api/health" >/dev/null 2>&1
}

port_busy() {
  python3 -c "import sys, socket; s = socket.socket(); s.settimeout(1); sys.exit(0 if s.connect_ex(('127.0.0.1', int(sys.argv[1]))) == 0 else 1)" "$PORT"
}

stop_server() {
  if [[ -f "$PIDFILE" ]] && kill "$(cat "$PIDFILE")" 2>/dev/null; then
    rm -f "$PIDFILE"
    for _ in $(seq 30); do port_busy || return 0; sleep 0.1; done
    return 0
  fi
  rm -f "$PIDFILE"
  return 1
}

ensure_venv() {
  [[ -x "$VENV/bin/uvicorn" ]] && return
  echo "First run: setting up the Focus Quest server (one time)..."
  if command -v uv >/dev/null || [[ -x "$HOME/.local/bin/uv" ]]; then
    local uv; uv="$(command -v uv || echo "$HOME/.local/bin/uv")"
    "$uv" venv -q "$VENV"
    "$uv" pip install -q --python "$VENV/bin/python" -r server/requirements.txt
  else
    python3 -m venv "$VENV"
    "$VENV/bin/pip" install -q -r server/requirements.txt
  fi
}

start_server() {
  healthy && return
  # Something else on the port: the old static server from an earlier version.
  if port_busy; then
    stop_server || { echo "Port $PORT is used by another program. Set FQ_PORT to use another port." >&2; exit 1; }
  fi
  ensure_venv
  mkdir -p "$(dirname "$LOG")"
  nohup "$VENV/bin/uvicorn" server.main:app --host 127.0.0.1 --port "$PORT" >>"$LOG" 2>&1 &
  echo $! > "$PIDFILE"
  for _ in $(seq 50); do healthy && return; sleep 0.1; done
  echo "The server did not start. See $LOG" >&2
  exit 1
}

open_app() {
  if command -v google-chrome >/dev/null; then
    google-chrome --profile-directory="$(chrome_profile)" --app="$APP_URL" >/dev/null 2>&1 &
  elif command -v chromium >/dev/null; then
    chromium --app="$APP_URL" >/dev/null 2>&1 &
  else
    xdg-open "$APP_URL" >/dev/null 2>&1 &
  fi
}

install_launcher() {
  local profile; profile="$(chrome_profile)"
  mkdir -p "$(dirname "$DESKTOP_FILE")"
  # Chrome names an --app window "chrome-<host>__-<profile>" (spaces become _);
  # the dock uses StartupWMClass to put that window under this icon.
  cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=Focus Quest
Comment=Daily quests, one pomodoro at a time
Exec=$DIR/start.sh
Icon=$DIR/icons/icon-512.png
Terminal=false
Categories=Utility;
StartupNotify=true
StartupWMClass=chrome-127.0.0.1__-${profile// /_}
EOF
  command -v update-desktop-database >/dev/null && update-desktop-database "$(dirname "$DESKTOP_FILE")" 2>/dev/null || true
  if command -v gsettings >/dev/null; then
    python3 - <<'PY'
import ast, subprocess
key = ["org.gnome.shell", "favorite-apps"]
favs = ast.literal_eval(subprocess.check_output(["gsettings", "get", *key], text=True).replace("@as ", ""))
if "focus-quest.desktop" not in favs:
    subprocess.check_call(["gsettings", "set", *key, str(favs + ["focus-quest.desktop"])])
PY
  fi
  echo "🍅 Focus Quest is now in your dock (and in the app grid)."
}

uninstall_launcher() {
  if command -v gsettings >/dev/null; then
    python3 - <<'PY'
import ast, subprocess
key = ["org.gnome.shell", "favorite-apps"]
favs = ast.literal_eval(subprocess.check_output(["gsettings", "get", *key], text=True).replace("@as ", ""))
if "focus-quest.desktop" in favs:
    subprocess.check_call(["gsettings", "set", *key, str([f for f in favs if f != "focus-quest.desktop"])])
PY
  fi
  rm -f "$DESKTOP_FILE"
  echo "Focus Quest removed from the dock."
}

case "${1:-}" in
  stop)
    if stop_server; then echo "Focus Quest server stopped."; else echo "No Focus Quest server was running."; fi
    ;;
  install) install_launcher ;;
  uninstall) uninstall_launcher ;;
  "")
    start_server
    open_app
    cat <<MSG
🍅 Focus Quest is running at $URL
Your progress is saved to ~/.local/share/focus-quest/ (daily backups included).
Add a dock icon: ./start.sh install      Stop the server: ./start.sh stop
MSG
    ;;
  *) echo "Usage: $0 [stop|install|uninstall]" >&2; exit 2 ;;
esac
