# Contributing

Thanks for helping! Bug reports, ideas, and pull requests are all welcome. For a
large change, please open an issue first so nobody does work that won't be merged.

## Set up

You need Python 3.10+ and Node.js 20+ (Node only runs the tests).

```bash
git clone https://github.com/amr-hussain/focus-quest.git
cd focus-quest
python3 -m venv .venv
. .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
```

Run a development copy beside the one you use every day, with its own port and data:

```bash
FQ_PORT=8090 FQ_DATA_DIR=/tmp/fq-dev ./start.sh
```

On Windows, in PowerShell:

```powershell
$env:FQ_PORT = "8090"; $env:FQ_DATA_DIR = "$env:TEMP\fq-dev"; .\start.cmd
```

There is no build step: edit a file and reload the window. Changes in `server/`
need a `stop` and a start.

## Check your change

```bash
python tests/run_all.py
ruff check .
```

- **Settings → Dev speed** makes one minute last one second.
- In DevTools, `FQ.app.state()` returns the live state. After editing it, call
  `FQ.app.commit()` to save and redraw.

## Code layout

```
index.html            app shell
css/styles.css        theme tokens (dark and light), layout, animations
js/dates.js           day keys and date arithmetic            ┐
js/store.js           load/save, migration, 7-day pruning     │
js/game.js            XP, combo, levels, streaks, badges      │ pure logic,
js/tasks.js           quests, cap, Later, repeats, parking    │ tested in Node
js/timer.js           timestamp-based pomodoro state machine  │
js/projects.js        bosses                                  │
js/review.js          weekly review text                      ┘
js/insights.js        statistics and the Insights view
js/urge.js            Ride the wave
js/fx.js              sounds, confetti, toasts, modals, notifications
js/history.js         week chart, history list, badge grid
js/timer-view.js      mini pill and full-screen focus view
js/app.js             controller: rewards, check-in, rendering, settings, hotkeys
sw.js, manifest.json  offline cache and browser install
server/main.py        FastAPI: serves the app and saves state to disk
server/launcher.py    start, stop, and app icons on each platform
server/paths.py       where data and logs are kept
```

[docs/PLAN.md](docs/PLAN.md) is the original design, kept for background.

## Guidelines

- **Keep it dependency-free.** The app is plain HTML, CSS, and JavaScript. The
  launcher uses only Python's standard library.
- **Never lose someone's progress.** Changes to the saved format need a
  migration in `js/store.js` and a test.
- **Reward focus, not busywork.** XP comes from work that was actually done.
- **New script files** go in both `index.html` and `sw.js`. A test checks this.

## Pull requests

Branch from `main`, keep each pull request to one change, and fill in the
template. CI runs the tests on Linux, macOS, and Windows.

## Releasing (maintainers)

1. Set the version in `server/__init__.py`, and date its section in `CHANGELOG.md`.
   For a new major version, also change `?v=` in `index.html`.
2. Merge to `main`, then tag it: `git tag v2.1.0 && git push origin v2.1.0`.

The tag runs CI again and publishes a GitHub release with the package attached.
To put that release on PyPI, open **Actions → PyPI → Run workflow** and enter the
version. A version on PyPI can never be replaced, only followed by a new one.
