<div align="center">

<img src="https://raw.githubusercontent.com/amr-hussain/focus-quest/main/icons/icon-192.png" width="96" alt="">

# Focus Quest

**Three quests a day, one pomodoro at a time.**<br>
A colorful daily-focus game that runs entirely on your machine.

[![CI](https://github.com/amr-hussain/focus-quest/actions/workflows/ci.yml/badge.svg)](https://github.com/amr-hussain/focus-quest/actions/workflows/ci.yml)
[![PyPI](https://img.shields.io/pypi/v/focus-quest?color=ffb347)](https://pypi.org/project/focus-quest/)
[![License: MIT](https://img.shields.io/badge/license-MIT-4ade80)](https://github.com/amr-hussain/focus-quest/blob/main/LICENSE)
![Linux, macOS, Windows](https://img.shields.io/badge/runs%20on-Linux%20%7C%20macOS%20%7C%20Windows-38bdf8)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-a78bfa)

**[Try the live demo](https://amr-hussain.github.io/focus-quest/)** · [Install](#install) · [How a day works](#how-a-day-works) · [Your data](#your-data) · [Contributing](https://github.com/amr-hussain/focus-quest/blob/main/CONTRIBUTING.md)

<img src="https://raw.githubusercontent.com/amr-hussain/focus-quest/main/docs/images/today.webp" width="860" alt="The Today view: three quests with their pomodoro estimates, today's progress, and a 12-day streak">

</div>

Long to-do lists are easy to write and hard to finish. Focus Quest lets you keep
only a few quests open at once, times your work in pomodoros (25-minute focus
sessions, shown as 🍅), and rewards the work you actually do.

- **🎯 A short list on purpose.** Three open quests at most, until you finish or drop one.
- **🐉 Projects are bosses.** Every 🍅 you spend on a project is a hit.
- **🅿️ Stray thoughts have a place.** Press `N`, park it, and keep going.
- **📊 Honest insights.** Your best hours, and how good your estimates are.
- **🔒 Private.** No account, no cloud, no tracking. Your progress is a file on your disk.

| Focus | Bosses | Insights |
|---|---|---|
| <img src="https://raw.githubusercontent.com/amr-hussain/focus-quest/main/docs/images/focus.webp" alt="Full-screen focus timer"> | <img src="https://raw.githubusercontent.com/amr-hussain/focus-quest/main/docs/images/bosses.webp" alt="Projects shown as bosses with health bars"> | <img src="https://raw.githubusercontent.com/amr-hussain/focus-quest/main/docs/images/insights.webp" alt="A year heatmap and focus statistics"> |

## Install

Just looking? The [live demo](https://amr-hussain.github.io/focus-quest/) needs no
install. It keeps your progress in that browser only, so it shows a 💾 offline chip.

You need [Python 3.10 or newer](https://www.python.org/downloads/). With Chrome,
Edge, Brave, or Chromium the app gets its own window; otherwise it opens in your
default browser.

### With uv or pipx (Linux, macOS, Windows)

With [uv](https://docs.astral.sh/uv/getting-started/installation/):

```bash
uv tool install focus-quest
focus-quest            # start the app
focus-quest install    # optional: add an app icon
```

With pipx, use `pipx install focus-quest` instead.

### From source

```bash
git clone https://github.com/amr-hussain/focus-quest.git
cd focus-quest
./start.sh             # Windows: .\start.cmd
./start.sh install     # optional: add an app icon
```

The first start downloads two Python packages and their dependencies into
`.venv/`. After that, it works offline.

### Commands

Use these after `focus-quest`, `./start.sh`, or `.\start.cmd`:

| Command | What it does |
|---|---|
| *(none)* | Starts the server if needed and opens the app |
| `install` | Adds an app icon: GNOME dock and app menu, `~/Applications` on macOS, or the Start menu |
| `uninstall` | Removes that icon. Your progress stays |
| `status` | Shows whether it is running and where your data is |
| `stop` | Stops the background server |

Set `FQ_PORT` to use a port other than 8080.

### Update

- **uv:** `focus-quest stop`, then `uv tool upgrade focus-quest`
- **pipx:** `focus-quest stop`, then `pipx upgrade focus-quest`
- **From source:** `./start.sh stop`, then `git pull`

Then start it again.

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
| 🐉 Bosses | Beat a project: +25 XP plus 5 per 🍅 of its health, and a trophy |
| 🌊 Waves | +20 XP for riding out a craving, up to 3 a day |
| Badges | 23 to unlock: Early Bird, Flow State, Spot On, Perfect Week… |

## More tools

- **Bosses (`2`)**: turn a project into a boss with as much health as the 🍅 you
  think it needs. Pick it on a quest and every 🍅 is a hit.
- **Later**: keep quests for another day, or let them repeat on chosen weekdays.
  Repeating quests never go over your open-quest limit.
- **Session notes**: one line after a 🍅. `Enter` saves, `Esc` skips. Can be
  turned off in Settings.
- **Insights (`3`)**: your year, best hours, time per project, estimates, and a
  searchable history.
- **Weekly review**: a Markdown summary to copy or download. It never includes
  parked thoughts, streaks or waves.
- **Ride the wave (`U`)**: ten minutes with your breath until a craving passes.
  It never affects your streak.

## Shortcuts

| Key | Action |
|---|---|
| `Space` | Start or pause the timer |
| `F` | Toggle full-screen and mini timer |
| `N` | Park a thought |
| `A` | Add a quest |
| `U` | Ride the wave |
| `1` `2` `3` | Today, Bosses, Insights |
| `,` | Settings |
| `Esc` | Close dialog or minimize timer |

## Your data

Everything is saved automatically in one folder, with one backup per day (the
last 14 are kept):

| System | Folder |
|---|---|
| Linux | `~/.local/share/focus-quest` |
| macOS | `~/Library/Application Support/focus-quest` |
| Windows | `%LOCALAPPDATA%\focus-quest` |

- `state.json` is your current progress, `history.json` keeps every day for good,
  and `backups/` has the daily copies. Set `FQ_DATA_DIR` to use another folder.
- The browser keeps a copy too. If the server isn't running, a **💾 offline**
  chip appears, and changes are written to disk once it is back.
- **Settings → Export backup** saves your current progress as one file, for
  example to move to another computer. Copy the whole folder to keep your full history.

The server only listens on your own machine and refuses requests from other
websites. See [SECURITY.md](https://github.com/amr-hussain/focus-quest/blob/main/SECURITY.md).

## Contributing

Bug reports, ideas, and pull requests are welcome. [CONTRIBUTING.md](https://github.com/amr-hussain/focus-quest/blob/main/CONTRIBUTING.md)
covers the setup, tests, and code layout, and [CHANGELOG.md](https://github.com/amr-hussain/focus-quest/blob/main/CHANGELOG.md) lists
what changed in each version.

## License

[MIT](https://github.com/amr-hussain/focus-quest/blob/main/LICENSE)
