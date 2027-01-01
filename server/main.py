"""Focus Quest local server.

Serves the app and keeps its state in a JSON file on disk, so progress
survives clearing the browser. Run through launcher.py (binds to 127.0.0.1 only).

Data lives in $FQ_DATA_DIR, or the default folder from paths.py:
    state.json              the current state (written atomically)
    history.json            every day ever recorded, with its quests and notes
    backups/YYYY-MM-DD.json one copy per day, last 14 kept
"""
import json
import mimetypes
import os
import re
import shutil
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__, paths

ROOT = Path(__file__).resolve().parent.parent
KEEP_BACKUPS = 14
LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}

# Windows reads these from the registry, where other programs sometimes change them.
# A service worker with the wrong type is refused by the browser.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")

app = FastAPI(title="Focus Quest", docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def always_check_for_updates(request: Request, call_next):
    """Without this, browsers may keep showing an old version of the app for days."""
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-cache")
    return response


def host_name(netloc: str):
    try:
        return urlsplit("//" + netloc).hostname
    except ValueError:
        return None


@app.middleware("http")
async def only_this_app(request: Request, call_next):
    """Any website can send requests to 127.0.0.1, so refuse those that aren't ours.

    The Host check stops a foreign domain that points at this machine (DNS
    rebinding); the Origin check stops other sites from overwriting the save.
    """
    host = request.headers.get("host", "")
    origin = request.headers.get("origin")
    if host_name(host) not in LOCAL_HOSTS:
        return JSONResponse({"detail": "Unknown host"}, 403)
    if origin is not None and request.method not in ("GET", "HEAD") and urlsplit(origin).netloc != host:
        return JSONResponse({"detail": "Requests from other sites are not allowed"}, 403)
    return await call_next(request)


def data_dir() -> Path:
    d = paths.data_dir()
    d.mkdir(parents=True, exist_ok=True)
    return d


def write_atomic(path: Path, text: str) -> None:
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(text)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)


def backup_daily(d: Path, state_file: Path) -> None:
    backups = d / "backups"
    backups.mkdir(exist_ok=True)
    today = backups / f"{date.today().isoformat()}.json"
    if not today.exists():
        shutil.copyfile(state_file, today)
    for old in sorted(backups.glob("*.json"))[:-KEEP_BACKUPS]:
        old.unlink()


# ---- History: the app only keeps recent days itself, everything older lives here ----

def is_day(key, day) -> bool:
    return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(key))) and isinstance(day, dict) \
        and isinstance(day.get("tasks"), list) and isinstance(day.get("pomodoros"), list)


def merge_days(history: dict, days) -> bool:
    """Add days to the history. Pomodoros are never removed in the app, so a copy
    with fewer of them is an old one and must not replace what we have."""
    changed = False
    for key, day in (days if isinstance(days, dict) else {}).items():
        if not is_day(key, day):
            continue
        old = history.get(key)
        if old != day and (old is None or len(day["pomodoros"]) >= len(old["pomodoros"])):
            history[key] = day
            changed = True
    return changed


def write_history(d: Path, history: dict) -> None:
    write_atomic(d / "history.json", json.dumps({"version": 1, "days": history}, ensure_ascii=False))


def load_history(d: Path) -> dict:
    f = d / "history.json"
    if f.exists():
        try:
            return json.loads(f.read_text(encoding="utf-8"))["days"]
        except (ValueError, KeyError, TypeError):
            f.rename(d / f"history-damaged-{datetime.now():%Y%m%d-%H%M%S}.json")
    # First run: collect whatever the daily backups still remember.
    history: dict = {}
    for source in [*sorted((d / "backups").glob("*.json")), d / "state.json"]:
        try:
            merge_days(history, json.loads(source.read_text(encoding="utf-8")).get("days"))
        except (OSError, ValueError, AttributeError):
            continue
    write_history(d, history)
    return history


@app.get("/api/history")
async def get_history():
    return {"days": load_history(data_dir())}


@app.delete("/api/history")
async def clear_history():
    """Used by "Reset everything". The old file is set aside, not destroyed."""
    d = data_dir()
    load_history(d)
    (d / "history.json").rename(d / f"history-before-reset-{datetime.now():%Y%m%d-%H%M%S-%f}.json")
    write_history(d, {})
    return {"ok": True}


def saved_version(state_file: Path):
    try:
        return json.loads(state_file.read_text(encoding="utf-8")).get("version", 0)
    except (OSError, ValueError, AttributeError):
        return 0


@app.get("/api/health")
def health():
    return {"ok": True, "app": "focus-quest", "version": __version__, "pid": os.getpid()}


@app.get("/api/state")
def get_state():
    f = data_dir() / "state.json"
    if not f.exists():
        return None
    try:
        return json.loads(f.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        raise HTTPException(500, "state.json is unreadable; restore one from the backups folder") from None


# POST as well as PUT, because navigator.sendBeacon (used when the window closes) can only POST.
@app.api_route("/api/state", methods=["PUT", "POST"])
async def put_state(request: Request):
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(422, "Body must be JSON") from None
    version = body.get("version") if isinstance(body, dict) else None
    if isinstance(version, bool) or not isinstance(version, (int, float)):
        raise HTTPException(422, "Not a Focus Quest state")
    d = data_dir()
    f = d / "state.json"
    if version < saved_version(f):
        raise HTTPException(409, "This window runs an older version of Focus Quest. Close it and open the app again.")
    history = load_history(d)
    if merge_days(history, body.get("days")):
        write_history(d, history)
    write_atomic(f, json.dumps(body, ensure_ascii=False))
    backup_daily(d, f)
    return {"ok": True}


# The app itself. Only the app's own files are exposed, not the whole folder.
@app.get("/", include_in_schema=False)
def index():
    return FileResponse(ROOT / "index.html")


for name in ("index.html", "manifest.json", "sw.js"):
    app.add_api_route(f"/{name}", lambda name=name: FileResponse(ROOT / name), include_in_schema=False)

for folder in ("css", "js", "icons"):
    app.mount(f"/{folder}", StaticFiles(directory=ROOT / folder), name=folder)
