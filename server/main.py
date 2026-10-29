"""Focus Quest local server.

Serves the app and keeps its state in a JSON file on disk, so progress
survives clearing the browser. Run through start.sh (binds to 127.0.0.1 only).

Data lives in $FQ_DATA_DIR, default ~/.local/share/focus-quest:
    state.json              the current state (written atomically)
    backups/YYYY-MM-DD.json one copy per day, last 14 kept
"""
import json
import os
import shutil
from datetime import date
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent.parent
KEEP_BACKUPS = 14

app = FastAPI(title="Focus Quest", docs_url=None, redoc_url=None, openapi_url=None)


def data_dir() -> Path:
    d = Path(os.environ.get("FQ_DATA_DIR") or Path.home() / ".local" / "share" / "focus-quest")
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


@app.get("/api/health")
def health():
    return {"ok": True, "app": "focus-quest"}


@app.get("/api/state")
def get_state():
    f = data_dir() / "state.json"
    if not f.exists():
        return None
    try:
        return json.loads(f.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        raise HTTPException(500, "state.json is unreadable; restore one from the backups folder")


# POST as well as PUT, because navigator.sendBeacon (used when the window closes) can only POST.
@app.api_route("/api/state", methods=["PUT", "POST"])
async def put_state(request: Request):
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(422, "Body must be JSON")
    version = body.get("version") if isinstance(body, dict) else None
    if isinstance(version, bool) or not isinstance(version, (int, float)):
        raise HTTPException(422, "Not a Focus Quest state")
    d = data_dir()
    f = d / "state.json"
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
