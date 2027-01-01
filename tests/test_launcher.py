"""Launcher tests, for the platform they run on. Run with: .venv/bin/python tests/test_launcher.py

Uses a free port and temporary folders, so a Focus Quest you have running is left alone.
"""
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
TEMP = Path(tempfile.mkdtemp(prefix="fq test "))  # the space is deliberate

from server import __version__, launcher  # noqa: E402

passed = failed = 0


def test(name, fn):
    global passed, failed
    try:
        fn()
        passed += 1
        print("  ✓ " + name)
    except (AssertionError, launcher.LaunchError) as e:
        failed += 1
        print("  ✗ " + name + "\n    " + str(e))


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return str(s.getsockname()[1])


def cli(*args):
    # Output goes to a file: a pipe would stay open as long as the background server runs.
    with open(TEMP / "out.txt", "w+b") as out:
        code = subprocess.run([sys.executable, "-m", "server", *args], cwd=ROOT, stdout=out, stderr=out, timeout=300).returncode
    return code, (TEMP / "out.txt").read_text(encoding="utf-8", errors="replace")


def start_save_stop():
    code, text = cli("stop")
    assert code == 0 and "No Focus Quest server" in text, text
    try:
        code, text = cli("start", "--no-browser")
        assert code == 0, text
        report = launcher.health()
        assert report and report["version"] == __version__, report
        request = urllib.request.Request(
            launcher.base_url() + "api/state", method="PUT", data=b'{"version": 2, "days": {}}',
            headers={"Content-Type": "application/json"})
        assert json.load(urllib.request.urlopen(request, timeout=5)) == {"ok": True}
        assert (TEMP / "data" / "state.json").exists()
        code, text = cli("start", "--no-browser")
        assert code == 0 and launcher.health()["pid"] == report["pid"], "a second start must reuse the server"
        assert cli("status")[0] == 0
    finally:
        code, text = cli("stop")
    assert code == 0 and "stopped" in text, text
    assert launcher.health() is None
    assert cli("status")[0] == 1


def busy_port_is_explained():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        s.listen()
        old, os.environ["FQ_PORT"] = os.environ["FQ_PORT"], str(s.getsockname()[1])
        try:
            code, text = cli("start", "--no-browser")
        finally:
            os.environ["FQ_PORT"] = old
    assert code == 1 and "used by another program" in text, text


def bad_port_is_explained():
    old = os.environ["FQ_PORT"]
    try:
        for bad in ("abc", "0", "70000"):
            os.environ["FQ_PORT"] = bad
            code, text = cli("status")
            assert code == 1 and "FQ_PORT" in text and "Traceback" not in text, text
    finally:
        os.environ["FQ_PORT"] = old


def shortcut_comes_and_goes():
    launcher.set_gnome_favorite = lambda present: None  # never touch the real dock
    shortcut = (launcher.windows_shortcut if launcher.WINDOWS else launcher.mac_shortcut if launcher.MACOS
                else launcher.linux_shortcut)()
    assert TEMP in shortcut.parents, shortcut
    launcher.install_shortcut()
    assert shortcut.exists()
    launcher.install_shortcut()  # installing twice is fine
    launcher.uninstall_shortcut()
    assert not shortcut.exists()
    launcher.uninstall_shortcut()


def release_is_consistent():
    index = (ROOT / "index.html").read_text(encoding="utf-8")
    worker = (ROOT / "sw.js").read_text(encoding="utf-8")
    scripts = {f"js/{f.name}" for f in (ROOT / "js").glob("*.js")}
    assert set(re.findall(r'<script src="([^"?]+)', index)) == scripts, "index.html must load every script"
    assert set(re.findall(r"'(js/[^']+)'", worker)) == scripts, "sw.js must cache every script"
    assert set(re.findall(r"\?v=(\d+)", index)) == {__version__.split(".")[0]}, "?v= in index.html must match the major version"
    assert f"## [{__version__}]" in (ROOT / "CHANGELOG.md").read_text(encoding="utf-8"), "CHANGELOG.md must describe this version"
    project = (ROOT / "pyproject.toml").read_text(encoding="utf-8")
    for requirement in (ROOT / "server" / "requirements.txt").read_text(encoding="utf-8").split():
        assert f'"{requirement}"' in project, f"pyproject.toml must also list {requirement}"


os.environ.update(FQ_PORT=free_port(), FQ_DATA_DIR=str(TEMP / "data"), XDG_STATE_HOME=str(TEMP / "state"),
                  HOME=str(TEMP), APPDATA=str(TEMP), PYTHONUTF8="1")
test("start, save, reuse and stop", start_save_stop)
test("a port in use is explained", busy_port_is_explained)
test("a bad FQ_PORT is explained", bad_port_is_explained)
test("the app icon can be installed and removed", shortcut_comes_and_goes)
test("files and versions of this release match", release_is_consistent)
print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
