"""Tests for the history archive and the version guard. Run with: .venv/bin/python tests/test_history.py"""
import json
import os
import sys
import tempfile
import warnings
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
warnings.filterwarnings("ignore", message="Using `httpx`")
from fastapi.testclient import TestClient  # noqa: E402

from server.main import app  # noqa: E402

client = TestClient(app, base_url="http://127.0.0.1:8080")
passed = failed = 0


def test(name, fn):
    global passed, failed
    os.environ["FQ_DATA_DIR"] = tempfile.mkdtemp(prefix="fq-test-")
    try:
        fn(Path(os.environ["FQ_DATA_DIR"]))
        passed += 1
        print("  ✓ " + name)
    except AssertionError as e:
        failed += 1
        print("  ✗ " + name + "\n    " + str(e))


def day(n, title="q"):
    return {"tasks": [{"id": "t", "title": title}], "pomodoros": [{"end": i} for i in range(n)]}


def put(version=2, **days):
    return client.put("/api/state", json={"version": version, "days": {k[1:].replace("_", "-"): v for k, v in days.items()}}).status_code


def history():
    return client.get("/api/history").json()["days"]


def first_run_imports_backups(d):
    (d / "backups").mkdir()
    (d / "backups" / "2026-12-17.json").write_text(json.dumps({"version": 1, "days": {"2026-12-11": day(1), "2026-12-12": day(2)}}))
    (d / "backups" / "2026-12-18.json").write_text(json.dumps({"version": 1, "days": {"2026-12-12": day(3)}}))
    (d / "backups" / "2026-12-19.json").write_text("broken{")
    (d / "state.json").write_text(json.dumps({"version": 1, "days": {"2026-12-30": day(4)}}))
    assert put(d2026_12_31=day(1)) == 200   # even when the first thing that happens is a save
    assert {k: len(v["pomodoros"]) for k, v in history().items()} == {"2026-12-11": 1, "2026-12-12": 3, "2026-12-30": 4, "2026-12-31": 1}


def days_survive_leaving_the_state(d):
    put(d2026_12_01=day(2))
    put(d2026_12_20=day(1))
    assert set(history()) == {"2026-12-01", "2026-12-20"}


def poorer_copy_never_wins(d):
    put(d2026_12_01=day(3))
    put(d2026_12_01=day(1))
    assert len(history()["2026-12-01"]["pomodoros"]) == 3
    put(d2026_12_01=day(3, "renamed"))
    assert history()["2026-12-01"]["tasks"][0]["title"] == "renamed"


def junk_days_are_ignored(d):
    assert client.put("/api/state", json={"version": 2, "days": {"../x": day(1), "2026-12-01": "no", "2026-12-02": {"tasks": 1}}}).status_code == 200
    assert client.put("/api/state", json={"version": 2, "days": [1]}).status_code == 200
    assert history() == {}


def old_window_is_refused(d):
    assert put(2, d2026_12_01=day(1)) == 200
    assert put(1, d2026_12_01=day(5)) == 409
    assert client.get("/api/state").json()["version"] == 2
    assert len(history()["2026-12-01"]["pomodoros"]) == 1


def damaged_history_is_set_aside(d):
    put(d2026_12_01=day(2))
    (d / "history.json").write_text("{oops")
    assert put(d2026_12_02=day(1)) == 200
    assert set(history()) == {"2026-12-01", "2026-12-02"}
    assert len(list(d.glob("history-damaged-*.json"))) == 1


def reset_clears_but_keeps_a_copy(d):
    put(d2026_12_01=day(2))
    assert client.delete("/api/history").status_code == 200
    assert history() == {}
    kept = list(d.glob("history-before-reset-*.json"))
    assert len(kept) == 1 and "2026-12-01" in kept[0].read_text()


test("first run imports the daily backups", first_run_imports_backups)
test("days stay in the history after leaving the state", days_survive_leaving_the_state)
test("a poorer copy of a day never wins", poorer_copy_never_wins)
test("junk days are ignored", junk_days_are_ignored)
test("a window running version 1 is refused", old_window_is_refused)
test("a damaged history file is set aside and rebuilt", damaged_history_is_set_aside)
test("reset clears the history but keeps a copy", reset_clears_but_keeps_a_copy)
print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
