"""Runs every test suite at the same time. Run with: .venv/bin/python tests/run_all.py"""
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
SUITES = [["node", "run.js"], ["node", "run-v2.js"]] + [
    [sys.executable, f.name] for f in sorted(HERE.glob("test_*.py"))]


def run(suite):
    try:
        return subprocess.run([suite[0], str(HERE / suite[1])], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              env={**os.environ, "PYTHONUTF8": "1"}, timeout=400)
    except FileNotFoundError:
        sys.exit(f"{suite[0]} is not installed, and {suite[1]} needs it.")


if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
with ThreadPoolExecutor() as pool:
    results = list(pool.map(run, SUITES))
for suite, result in zip(SUITES, results, strict=True):
    print(f"== {suite[1]}\n{result.stdout.decode('utf-8', 'replace')}")
bad = [suite[1] for suite, result in zip(SUITES, results, strict=True) if result.returncode]
print("FAILED: " + ", ".join(bad) if bad else f"All {len(SUITES)} suites passed.")
sys.exit(1 if bad else 0)
