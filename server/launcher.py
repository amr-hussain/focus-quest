"""Starts Focus Quest on Linux, macOS and Windows.

Uses only the standard library, so it also runs before the server's own
dependencies are installed. From a git checkout it creates .venv on the first
start; installed as a package (uv, pipx) it uses the environment it lives in.
"""
import argparse
import ast
import json
import os
import plistlib
import shlex
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

from . import __version__
from .paths import data_dir, log_file

ROOT = Path(__file__).resolve().parent.parent
PACKAGE = __package__
WINDOWS = sys.platform == "win32"
MACOS = sys.platform == "darwin"
REQUIREMENTS = ROOT / "server" / "requirements.txt"
IS_CHECKOUT = PACKAGE == "server"
DESKTOP_ID = "focus-quest.desktop"


class LaunchError(Exception):
    """Something the user can fix; shown without a traceback."""


def port() -> int:
    raw = os.environ.get("FQ_PORT") or "8080"
    if not raw.isdigit() or not 0 < int(raw) < 65536:
        raise LaunchError(f"FQ_PORT must be a number from 1 to 65535, not {raw!r}.")
    return int(raw)


def base_url() -> str:
    return f"http://127.0.0.1:{port()}/"


def app_url() -> str:
    # The version makes the browser fetch a new release instead of a cached old one.
    return f"{base_url()}?v={__version__.split('.')[0]}"


# ---- Server lifecycle --------------------------------------------------------

def health():
    """The running Focus Quest server's health report, or None."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # never through a proxy
    try:
        with opener.open(base_url() + "api/health", timeout=1) as res:
            report = json.load(res)
    except (OSError, ValueError):
        return None
    return report if isinstance(report, dict) and report.get("app") == "focus-quest" else None


def port_busy() -> bool:
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", port())) == 0


def wait_until(check, seconds: float) -> bool:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if check():
            return True
        time.sleep(0.1)
    return False


def legacy_pid_file() -> Path:
    """Version 2.0 and older wrote the process id here instead of reporting it."""
    return ROOT / (".server.pid" if port() == 8080 else f".server-{port()}.pid")


def stop_server() -> bool:
    report = health()
    if not report:
        return False
    pid = report.get("pid")
    if not pid:
        try:
            pid = int(legacy_pid_file().read_text())
        except (OSError, ValueError):
            raise LaunchError("The running server is an older version and can't be stopped from here.") from None
    os.kill(pid, signal.SIGTERM)
    legacy_pid_file().unlink(missing_ok=True)
    if not wait_until(lambda: not port_busy(), 5):
        raise LaunchError(f"The server (process {pid}) did not stop.")
    return True


def venv_python() -> Path:
    return ROOT / ".venv" / ("Scripts/python.exe" if WINDOWS else "bin/python")


def server_python() -> str:
    """The Python that has FastAPI, installing it first if this is a new checkout."""
    if not IS_CHECKOUT:
        return sys.executable
    python = venv_python()
    if (python.parent / ("uvicorn.exe" if WINDOWS else "uvicorn")).exists():
        return str(python)
    if sys.version_info < (3, 10):  # noqa: UP036 (start.sh runs whatever python3 is there)
        raise LaunchError(f"Focus Quest needs Python 3.10 or newer; this is {sys.version.split()[0]}.")
    print("First run: setting up the Focus Quest server (one time)...", flush=True)
    uv = shutil.which("uv")
    try:
        if uv:
            subprocess.run([uv, "venv", "-q", "--allow-existing", str(ROOT / ".venv")], check=True)
            subprocess.run([uv, "pip", "install", "-q", "--python", str(python), "-r", str(REQUIREMENTS)], check=True)
        else:
            subprocess.run([sys.executable, "-m", "venv", str(ROOT / ".venv")], check=True)
            subprocess.run([str(python), "-m", "pip", "install", "-q", "-r", str(REQUIREMENTS)], check=True)
    except subprocess.CalledProcessError:
        raise LaunchError(
            "Setup failed; see the message above. It needs internet access, and on Debian or Ubuntu "
            "also the venv module: sudo apt install python3-venv"
        ) from None
    return str(python)


def start_server() -> None:
    if health():
        return
    if port_busy():
        raise LaunchError(f"Port {port()} is used by another program. Set FQ_PORT to use another port.")
    python = server_python()
    log = log_file()
    log.parent.mkdir(parents=True, exist_ok=True)
    command = [python, "-m", "uvicorn", f"{PACKAGE}.main:app", "--host", "127.0.0.1", "--port", str(port())]
    # Detached, so the server outlives this launcher and its terminal.
    detach = (
        {"creationflags": subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP}
        if WINDOWS else {"start_new_session": True}
    )
    with open(log, "ab") as out:
        process = subprocess.Popen(
            command, cwd=ROOT if IS_CHECKOUT else None,
            stdin=subprocess.DEVNULL, stdout=out, stderr=out, **detach,
        )
    wait_until(lambda: health() or process.poll() is not None, 20)
    if not health():
        raise LaunchError(f"The server did not start. See {log}")


# ---- App window --------------------------------------------------------------

def chrome_profile() -> str:
    """The Chrome profile to open in: $FQ_CHROME_PROFILE, else the one used last.

    Naming it explicitly keeps the Linux dock icon matched to the window.
    """
    if os.environ.get("FQ_CHROME_PROFILE"):
        return os.environ["FQ_CHROME_PROFILE"]
    try:
        local_state = Path.home() / ".config" / "google-chrome" / "Local State"
        return json.loads(local_state.read_text(encoding="utf-8"))["profile"]["last_used"] or "Default"
    except (OSError, ValueError, KeyError, TypeError):
        return "Default"


def browser_command(url: str):
    """A command that opens url in its own window, or None without a Chromium browser."""
    if MACOS:
        for name in ("Google Chrome", "Microsoft Edge", "Brave Browser", "Chromium"):
            for folder in (Path("/Applications"), Path.home() / "Applications"):
                if (folder / f"{name}.app").exists():
                    return ["open", "-na", str(folder / f"{name}.app"), "--args", f"--app={url}"]
    elif WINDOWS:
        bases = [os.environ.get(v) for v in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")]
        for exe in (r"Google\Chrome\Application\chrome.exe", r"Microsoft\Edge\Application\msedge.exe",
                    r"BraveSoftware\Brave-Browser\Application\brave.exe"):
            for base in filter(None, bases):
                if (Path(base) / exe).exists():
                    return [str(Path(base) / exe), f"--app={url}"]
    else:
        chrome = shutil.which("google-chrome") or shutil.which("google-chrome-stable")
        if chrome:
            return [chrome, f"--profile-directory={chrome_profile()}", f"--app={url}"]
        for name in ("chromium", "chromium-browser", "microsoft-edge", "brave-browser"):
            if shutil.which(name):
                return [shutil.which(name), f"--app={url}"]
    return None


def open_app() -> None:
    command = browser_command(app_url())
    if not command:
        webbrowser.open(app_url())
        return
    detach = {} if WINDOWS else {"start_new_session": True}
    subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, **detach)


# ---- Shortcuts: dock, Launchpad, Start menu ----------------------------------

def linux_shortcut() -> Path:
    return Path.home() / ".local" / "share" / "applications" / DESKTOP_ID


def mac_shortcut() -> Path:
    return Path.home() / "Applications" / "Focus Quest.app"


def windows_shortcut() -> Path:
    return Path(os.environ["APPDATA"]) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Focus Quest.lnk"


def set_gnome_favorite(present: bool) -> None:
    """Adds or removes the dock icon. Does nothing on other desktops."""
    key = ["org.gnome.shell", "favorite-apps"]
    try:
        raw = subprocess.run(["gsettings", "get", *key], capture_output=True, text=True, check=True).stdout
        favorites = ast.literal_eval(raw.strip().replace("@as ", ""))
        if present == (DESKTOP_ID in favorites):
            return
        favorites = [f for f in favorites if f != DESKTOP_ID] + ([DESKTOP_ID] if present else [])
        subprocess.run(["gsettings", "set", *key, str(favorites)], capture_output=True, check=True)
    except (OSError, subprocess.CalledProcessError, ValueError, SyntaxError):
        pass


def desktop_quote(arg: str) -> str:
    """Quotes one argument of a .desktop Exec line."""
    for char in '\\"`$':
        arg = arg.replace(char, "\\" + char)
    return '"' + arg.replace("\\", "\\\\").replace("%", "%%") + '"'


def install_linux(python: str) -> str:
    file = linux_shortcut()
    file.parent.mkdir(parents=True, exist_ok=True)
    # Chrome names an --app window "chrome-<host>__-<profile>" (spaces become _);
    # the dock uses StartupWMClass to put that window under this icon.
    file.write_text(f"""[Desktop Entry]
Type=Application
Name=Focus Quest
Comment=Daily quests, one pomodoro at a time
Exec={desktop_quote(python)} -m {PACKAGE}
Path={ROOT}
Icon={ROOT / "icons" / "icon-512.png"}
Terminal=false
Categories=Utility;
StartupNotify=true
StartupWMClass=chrome-127.0.0.1__-{chrome_profile().replace(" ", "_")}
""", encoding="utf-8")
    if shutil.which("update-desktop-database"):
        subprocess.run(["update-desktop-database", str(file.parent)], capture_output=True)
    set_gnome_favorite(True)
    return "Focus Quest is now in your app menu (and in the dock on GNOME)."


def install_mac(python: str) -> str:
    contents = mac_shortcut() / "Contents"
    (contents / "MacOS").mkdir(parents=True, exist_ok=True)
    (contents / "Resources").mkdir(exist_ok=True)
    shutil.copyfile(ROOT / "icons" / "icon.icns", contents / "Resources" / "icon.icns")
    with open(contents / "Info.plist", "wb") as fh:
        plistlib.dump({
            "CFBundleName": "Focus Quest",
            "CFBundleIdentifier": "local.focus-quest.launcher",
            "CFBundleExecutable": "focus-quest",
            "CFBundleIconFile": "icon",
            "CFBundlePackageType": "APPL",
            "CFBundleShortVersionString": __version__,
        }, fh)
    script = contents / "MacOS" / "focus-quest"
    script.write_text(f"#!/bin/sh\ncd {shlex.quote(str(ROOT))} && exec {shlex.quote(python)} -m {PACKAGE}\n", encoding="utf-8")
    script.chmod(0o755)
    return f"Focus Quest is now in {mac_shortcut().parent}. Drag it to the Dock to keep it there."


def install_windows(python: str) -> str:
    def ps(text) -> str:
        return "'" + str(text).replace("'", "''") + "'"

    windowless = Path(python).with_name("pythonw.exe")
    target = windowless if windowless.exists() else python
    windows_shortcut().parent.mkdir(parents=True, exist_ok=True)
    script = "; ".join([
        "$ErrorActionPreference = 'Stop'",
        f"$s = (New-Object -ComObject WScript.Shell).CreateShortcut({ps(windows_shortcut())})",
        f"$s.TargetPath = {ps(target)}",
        f"$s.Arguments = {ps('-m ' + PACKAGE)}",
        f"$s.WorkingDirectory = {ps(ROOT)}",
        f"$s.IconLocation = {ps(ROOT / 'icons' / 'icon.ico')}",
        "$s.Save()",
    ])
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", script], check=True)
    return "Focus Quest is now in your Start menu. Right-click it there to pin it to the taskbar."


def install_shortcut() -> str:
    python = server_python()
    return install_windows(python) if WINDOWS else install_mac(python) if MACOS else install_linux(python)


def uninstall_shortcut() -> str:
    if WINDOWS:
        windows_shortcut().unlink(missing_ok=True)
    elif MACOS:
        shutil.rmtree(mac_shortcut(), ignore_errors=True)
    else:
        set_gnome_favorite(False)
        linux_shortcut().unlink(missing_ok=True)
    return "Focus Quest shortcut removed. Your progress is still saved."


# ---- Command line ------------------------------------------------------------

def run(command: str, browser: bool) -> int:
    if command == "stop":
        print("Focus Quest server stopped." if stop_server() else "No Focus Quest server was running.")
    elif command == "status":
        running = health()
        print(f"Running at {base_url()}" if running else "Not running.")
        print(f"Data: {data_dir()}")
        return 0 if running else 1
    elif command == "install":
        print("🍅 " + install_shortcut())
    elif command == "uninstall":
        print(uninstall_shortcut())
    else:
        start_server()
        if browser:
            open_app()
        print(f"🍅 Focus Quest is running at {base_url()}")
        print(f"Your progress is saved to {data_dir()} (daily backups included).")
        print("Run it again with 'install' to add an app icon, or 'stop' to stop the server.")
    return 0


def main(argv=None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")  # older Windows consoles can't print emoji
    parser = argparse.ArgumentParser(prog="focus-quest", description="A gamified daily-focus app that runs on your machine.")
    parser.add_argument("command", nargs="?", default="start", choices=["start", "stop", "status", "install", "uninstall"],
                        help="start the app (default), stop its server, show its status, or add/remove an app icon")
    parser.add_argument("--no-browser", action="store_true", help="start the server without opening a window")
    parser.add_argument("--version", action="version", version=f"Focus Quest {__version__}")
    args = parser.parse_args(argv)
    try:
        return run(args.command, not args.no_browser)
    except LaunchError as error:
        print(error, file=sys.stderr)
        return 1
