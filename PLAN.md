# Focus Quest: Development Plan

A local, colorful, gamified daily-focus app: pick 2–3 tasks, measure them in
pomodoros, earn rewards for doing it every day.

> Status: built. Run `./start.sh` (see README.md). Decisions taken: configurable
> quest cap (1–5, default 3), keep a tiny per-day 🍅 count beyond 7 days,
> desktop-app (PWA) launch, daily goal 6 🍅.

---

## 1. The daily loop (what the app is designed around)

```
 Open app ──► Daily check-in ──► Pick ≤3 quests ──► Focus (🍅 timer) ──► Rewards ──► come back tomorrow
   ▲          (streak +1,        (estimate in 🍅)    (task attached)      (XP, level,        │
   │           daily bonus)                                               badges, confetti)  │
   └─────────────────────────────── streak at risk reminder ◄───────────────────────────────┘
```

Every design choice serves one of two goals: **reduce distraction** (cap the
list, capture stray thoughts elsewhere) and **make coming back rewarding**
(streaks, XP, visible progress).

---

## 2. Features

### 2.1 Today's Quests (focus list)
- **Cap on open quests (configurable 1–5, default 3).** Adding one more is
  refused with a friendly nudge ("Finish or drop one first"). This is the core
  anti-distraction rule. Finished quests free their slot.
- Each task: title, color (from a vivid palette), **estimated 🍅** (1–8).
- Shows **actual vs. estimated 🍅** as a row of tomato icons that fill in, so
  over time you learn how long things really take.
- Mark done → celebration + bonus XP. Unfinished tasks can be carried over to
  tomorrow with one click.

### 2.2 Thought Parking Lot (for a busy mind)
- A quick-capture box (hotkey `N`) to dump any thought that pops up mid-focus
  without breaking the session. It does **not** count as a task.
- At the next day's check-in you can promote a parked thought to a quest or
  discard it. Parked thoughts older than 7 days are cleared automatically.

### 2.3 Pomodoro timer (minimize / maximize)
- Defaults: 25 min focus, 5 min short break, 15 min long break after every 4.
  All configurable.
- Always attached to one of today's quests, so every 🍅 is credited to a task.
- **Maximized "Focus mode":** full-screen, big ring countdown, current task
  name, animated gradient background, nothing else on screen.
- **Minimized "mini-timer":** small floating pill in a corner (draggable),
  showing time left + task color; click to maximize. Hotkey `F` toggles.
- Countdown also shown in the browser tab title (`12:41 🍅 Write report`).
- Timer is timestamp-based, so it stays correct if the tab sleeps or the page
  reloads mid-session.
- Sound + desktop notification when a session ends; start/pause/skip/abort.
  An aborted pomodoro earns nothing (honest tracking).

### 2.4 Gamification
| Mechanic | How it works |
|---|---|
| **XP** | +10 per completed 🍅, +25 per completed quest, +15 for hitting the daily goal |
| **Daily chest** | Opening the app on a new day gives a random 5–30 XP (variable reward) |
| **Combo** | Consecutive 🍅 without a long gap give ×1.2, ×1.5, ×2 XP multipliers |
| **Levels** | Rising XP curve with titles: Sprout → Apprentice → Focused → Deep Worker → Flow Master → Legend |
| **Daily goal ring** | Target 🍅 per day (default 6). Ring fills with color; glows when complete |
| **Streak 🔥** | Days in a row with at least 1 🍅. Flame grows in size/color with the streak |
| **Streak freeze 🧊** | Earn 1 per 7-day streak (max 2). Automatically saves a missed day |
| **Badges** | e.g. First Tomato, 5-day streak, 10 🍅 in one day, Estimator (actual = estimate), Early Bird (🍅 before 9am), Night Owl, Perfect Week |
| **Celebrations** | Confetti on quest done, level-up modal, badge toast, satisfying sounds (can be muted) |

Rewards are tied to **pomodoros actually completed**, not to adding tasks, so
the game can't be gamed by busywork.

### 2.5 Progress & history
- **Today panel:** 🍅 done / goal, XP earned today, streak, current level bar.
- **Week view (last 7 days only):** bar chart of 🍅 per day + list of each
  day's quests with estimated vs. actual 🍅 and done/not-done.
- Task details older than 7 days are pruned automatically, as requested.
  Only a tiny per-day summary (date + 🍅 count) is kept beyond that, because
  streaks, levels and badges need it. *(Flag in §6 if you want even that removed.)*

### 2.6 Look & feel
- Vivid, high-contrast palette: deep indigo/violet background, neon accents
  (tomato red, mint, amber, cyan, pink), soft gradients and glowing cards.
- Each quest gets its own color that carries through to the timer and history.
- Smooth micro-animations (tomato pops when filled, XP counter rolls up).
- Light/dark toggle, readable fonts, keyboard shortcuts for everything.

---

## 3. Technical approach (100% local)

- **Plain HTML + CSS + JavaScript, no dependencies, no build step, no internet.**
  Works by double-clicking `index.html`.
- Optional `start.sh` that serves it on `http://localhost:8080` so it can be
  **installed as a desktop app (PWA)**: own window and a dock/taskbar icon,
  which makes opening it daily a one-click habit.
- **Storage:** browser `localStorage` (one JSON blob, versioned for future
  migrations) + **Export / Import backup** button that saves a `.json` file,
  since clearing browser data would otherwise wipe progress.
- Sounds generated with the Web Audio API (no audio files needed); confetti
  drawn on a `<canvas>`.

### File structure
```
index.html          app shell
css/styles.css      theme tokens, layout, animations
js/store.js         load/save, schema version, 7-day pruning, export/import
js/game.js          XP, combo, levels, streaks, freezes, badges
js/timer.js         pomodoro state machine, mini/max views, notifications
js/tasks.js         today's quests, 3-task cap, carry-over, parking lot
js/history.js       7-day chart and list
js/fx.js            confetti, sounds, toasts
js/app.js           wiring, hotkeys, daily check-in
manifest.json, sw.js, icons/   PWA install (optional phase)
start.sh            local server launcher
```

### Data model (sketch)
```js
{
  version: 1,
  settings: { focusMin: 25, shortMin: 5, longMin: 15, dailyGoal: 6, sound: true, theme: "dark" },
  profile:  { xp: 0, streak: 0, bestStreak: 0, freezes: 0, lastActiveDate: "2026-10-29", badges: [] },
  days: {               // full detail kept for 7 days only
    "2026-10-29": {
      tasks: [{ id, title, color, estimate: 3, pomos: 2, done: false }],
      pomodoros: [{ taskId, start, end }]
    }
  },
  dailyTotals: { "2026-10-29": 2 },   // tiny summary for streaks/badges
  parking: [{ id, text, createdAt }],
  timer: { mode: "focus", taskId, endsAt, pausedRemaining, cycle: 1 }
}
```

---

## 4. Build phases

| Phase | Deliverable | You can use it for… |
|---|---|---|
| **1. Core** | Quests (3-cap), pomodoro with mini/max views, local storage, today's 🍅 count | Daily work immediately |
| **2. Game layer** | XP, levels, streaks, daily goal ring, confetti, sounds | The "come back tomorrow" pull |
| **3. History** | 7-day chart + task list, auto-pruning, estimate vs. actual | Seeing your week |
| **4. Extras** | Parking lot, badges, streak freezes, combo, export/import | Depth and safety |
| **5. Polish** | PWA install + `start.sh`, keyboard shortcuts, settings panel, light theme | Desktop-app feel |

Each phase ends with a working app, so you can start using it after Phase 1.

---

## 5. Testing
- Manual run-through of a full day in the browser (with a "dev speed" setting
  that makes a pomodoro last 10 seconds).
- Small logic checks for streak/date rollover, 7-day pruning, XP math, and the
  timer surviving a page reload.

---

## 6. Decisions (answered)
1. **Daily goal**: 6 🍅 (changeable in Settings).
2. **Task cap**: configurable 1–5, default 3.
3. **History**: tiny per-day 🍅 count kept beyond 7 days; everything else pruned.
4. **Launch**: desktop app (PWA) via `start.sh`.
