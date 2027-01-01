"""Server tests. Run with: .venv/bin/python tests/test_server.py"""
import os
import sys
import tempfile
import warnings
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ["FQ_DATA_DIR"] = tempfile.mkdtemp(prefix="fq-test-")

# Starlette nudges towards an alternative client package; httpx works fine for these tests.
warnings.filterwarnings("ignore", message="Using `httpx`")
from fastapi.testclient import TestClient  # noqa: E402

from server import __version__  # noqa: E402
from server.main import KEEP_BACKUPS, app, data_dir  # noqa: E402

client = TestClient(app, base_url="http://127.0.0.1:8080")
passed = failed = 0


def test(name, fn):
    global passed, failed
    try:
        fn()
        passed += 1
        print("  ✓ " + name)
    except AssertionError as e:
        failed += 1
        print("  ✗ " + name + "\n    " + str(e))


def health():
    report = client.get("/api/health").json()
    assert report == {"ok": True, "app": "focus-quest", "version": __version__, "pid": os.getpid()}


def empty_then_roundtrip():
    assert client.get("/api/state").json() is None
    state = {"version": 1, "profile": {"xp": 42}, "days": {"2026-10-29": {"tasks": [{"title": "Ünïcode 🍅"}]}}}
    assert client.put("/api/state", json=state).status_code == 200
    assert client.get("/api/state").json() == state
    # sendBeacon uses POST
    state["profile"]["xp"] = 43
    assert client.post("/api/state", json=state).status_code == 200
    assert client.get("/api/state").json()["profile"]["xp"] == 43


def rejects_junk():
    for body in ([1, 2], {"hello": 1}, {"version": "1"}, {"version": True}):
        r = client.put("/api/state", json=body)
        assert r.status_code == 422, (body, r.status_code)
    r = client.put("/api/state", content=b"not json", headers={"content-type": "application/json"})
    assert r.status_code == 422
    assert client.get("/api/state").json()["profile"]["xp"] == 43, "junk must not overwrite the state"


def atomic_write():
    d = data_dir()
    assert (d / "state.json").exists()
    assert not list(d.glob("*.tmp")), "temp file left behind"


def one_backup_per_day():
    backups = data_dir() / "backups"
    for i in range(3):
        client.put("/api/state", json={"version": 1, "n": i})
    assert len(list(backups.glob("*.json"))) == 1
    for i in range(KEEP_BACKUPS + 5):
        (backups / f"2020-01-{i + 1:02d}.json").write_text("{}")
    client.put("/api/state", json={"version": 1})
    assert len(list(backups.glob("*.json"))) == KEEP_BACKUPS


def serves_app_only():
    assert "Focus Quest" in client.get("/").text
    assert client.get("/js/app.js").status_code == 200
    assert client.get("/css/styles.css").status_code == 200
    assert client.get("/sw.js").status_code == 200
    assert client.get("/manifest.json").status_code == 200
    assert client.get("/server/main.py").status_code == 404
    assert client.get("/start.sh").status_code == 404


def refuses_other_sites():
    before = client.get("/api/state").json()
    evil = {"version": 99, "days": {}}
    for origin in ("https://evil.example", "http://127.0.0.1:9999", "null"):
        assert client.post("/api/state", json=evil, headers={"origin": origin}).status_code == 403, origin
        assert client.delete("/api/history", headers={"origin": origin}).status_code == 403, origin
    for host in ("evil.example", "127.0.0.1.evil.example", "evil.example:8080", ""):
        assert client.get("/api/state", headers={"host": host}).status_code == 403, host
    assert client.get("/api/state").json() == before


def accepts_its_own_window():
    for host in ("127.0.0.1:8080", "localhost:8080", "[::1]:8080"):
        headers = {"host": host, "origin": f"http://{host}"}
        assert client.put("/api/state", json={"version": 1}, headers=headers).status_code == 200, host


def scripts_have_a_script_type():
    for file in ("/sw.js", "/js/app.js"):
        assert client.get(file).headers["content-type"].startswith("text/javascript"), file


test("health endpoint", health)
test("empty state is null; PUT/POST round-trip", empty_then_roundtrip)
test("invalid bodies get 422 and change nothing", rejects_junk)
test("writes are atomic (no temp file left)", atomic_write)
test("one backup per day, last 14 kept", one_backup_per_day)
test("serves the app files and nothing else", serves_app_only)
test("other websites can't read or change anything", refuses_other_sites)
test("the app's own window is accepted", accepts_its_own_window)
test("scripts are served as JavaScript on every platform", scripts_have_a_script_type)

print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
