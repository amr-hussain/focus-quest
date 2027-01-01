"""Where Focus Quest keeps its files on each platform."""
import os
import sys
from pathlib import Path


def data_dir() -> Path:
    """$FQ_DATA_DIR, or the platform's usual place for application data."""
    if os.environ.get("FQ_DATA_DIR"):
        return Path(os.environ["FQ_DATA_DIR"]).expanduser()
    if sys.platform == "win32":
        return Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "focus-quest"
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "focus-quest"
    return Path.home() / ".local" / "share" / "focus-quest"


def log_file() -> Path:
    if sys.platform in ("win32", "darwin"):
        return data_dir() / "server.log"
    return Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local" / "state") / "focus-quest" / "server.log"
