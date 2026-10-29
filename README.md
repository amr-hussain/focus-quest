# 🍅 Focus Quest

A colorful, gamified daily-focus app. Pick up to 3 quests a day, measure them
in pomodoros, and earn XP, levels, streaks and badges for showing up.
It runs completely on your machine: a tiny local server (FastAPI, bound to
127.0.0.1) serves the app and saves your progress to disk. No accounts, no cloud.

## Start

```bash
./start.sh            # starts the local server if needed and opens the app window
./start.sh install    # adds a Focus Quest icon to the Ubuntu dock (one time)
./start.sh stop       # stops the background server
./start.sh uninstall  # removes the dock icon
```

The first run sets up the server in `.venv/` (one time; needs internet for the
`pip` install of FastAPI and uvicorn). After `./start.sh install`, just click
the 🍅 icon in the dock: it starts the server if needed and opens the app.

## How a day works

1. **Check in.** The first open each day gives you a daily chest of 5–30 XP and
   a recap of yesterday.
2. **Pick your quests** (max 3 open at once, configurable). Click the tomatoes to
   estimate how many 🍅 each one takes.
3. **Focus.** Press ▶ on a quest. The timer opens full screen. It also fits a
   narrow window, so you can keep it beside your work. Press **F** to shrink it
   to a mini pill. Finished a quest mid-pomodoro? The remaining time moves to
   your next quest; tap another quest's chip to switch. Need longer? **+1 🍅**.
4. **Distracted?** Press **N** and park the thought. It waits in the Parking Lot.
5. **Collect rewards** for every finished 🍅 and quest, and for hitting your
   daily goal.

| Reward | How |
|---|---|
| XP | +10 per 🍅 (×1.2 / ×1.5 / ×2 combo for back-to-back 🍅), +25 per quest, +15 for the daily goal |
| Levels | Sprout → Apprentice → Focused → Deep Worker → Flow Master → Legend |
| 🔥 Streak | Days in a row with at least one 🍅 |
| 🧊 Freeze | Earned every 7 streak days (max 2). Saves your streak on a missed day |
| Badges | 18 to unlock: Early Bird, Flow State, Spot On, Perfect Week… |

## Shortcuts

| Key | Action |
|---|---|
| `Space` | Start or pause the timer |
| `F` | Toggle full-screen and mini timer |
| `N` | Park a thought |
| `A` | Add a quest |
| `,` | Settings |
| `Esc` | Close dialog or minimize timer |

## Your data

- Saved automatically to `~/.local/share/focus-quest/state.json`, with one
  backup per day in `backups/` (last 14 kept). Set `FQ_DATA_DIR` to move it.
- The browser keeps a copy too. If the server isn't running, a **💾 offline**
  chip appears and changes are kept in the browser, then written to disk as
  soon as the server is back.
- Task details are kept for **7 days**. Only a per-day 🍅 count is kept longer,
  because streaks and badges need it.
- **Settings → Export backup** still exists, but is optional now.

## Development

```
index.html            app shell
css/styles.css        theme tokens (dark and light), layout, animations
js/dates.js           day keys and date arithmetic           ┐
js/store.js           load/save, migration, 7-day pruning    │ pure logic,
js/game.js            XP, combo, levels, streaks, badges     │ tested in Node
js/tasks.js           quests, cap, carry-over, parking lot   │
js/timer.js           timestamp-based pomodoro state machine ┘
js/fx.js              sounds, confetti, toasts, modals, notifications
js/history.js         week chart, history list, badge grid
js/timer-view.js      mini pill and full-screen focus view
js/app.js             controller: rewards, check-in, rendering, settings, hotkeys
sw.js, manifest.json  offline cache and desktop install
server/main.py        FastAPI: serves the app, GET/PUT /api/state to disk
start.sh              server lifecycle, app window, dock launcher
```

- Run the logic tests: `node tests/run.js`
- Run the server tests: `.venv/bin/python tests/test_server.py`
- To test quickly, turn on **Settings → Dev speed**. One minute then lasts one second.
- In DevTools, `FQ.app.state()` returns the live state. After editing it, call
  `FQ.app.commit()` to save and re-render.
