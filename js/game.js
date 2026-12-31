// Game rules: XP, combo, levels, streaks, freezes, daily chest, badges.
// Everything here is pure (no DOM) so it can be tested in Node.
(function (FQ) {
  'use strict';

  var XP = {
    pomodoro: 10,
    quest: 25,
    goal: 15
  };
  var URGE_XP = 20;
  var URGE_XP_PER_DAY = 3;   // rides beyond this still count, but earn no XP
  var MAX_FREEZES = 2;
  var FREEZE_EVERY = 7;

  // ---- Combo ---------------------------------------------------------------
  // combo = number of pomodoros chained back to back (1 = the first one).
  function comboMultiplier(combo) {
    if (combo >= 4) return 2;
    if (combo === 3) return 1.5;
    if (combo === 2) return 1.2;
    return 1;
  }

  function pomodoroXp(combo) {
    return Math.round(XP.pomodoro * comboMultiplier(combo));
  }

  // Beating a project boss pays by its size.
  function bossXp(hp) { return 25 + 5 * Math.min(hp, 35); }

  // ---- Levels --------------------------------------------------------------
  var TITLES = [
    [1, 'Sprout', '🌱'],
    [3, 'Apprentice', '📘'],
    [5, 'Focused', '🎯'],
    [8, 'Deep Worker', '⛏️'],
    [12, 'Flow Master', '🌊'],
    [18, 'Legend', '👑']
  ];

  // XP needed to go from `level` to `level + 1`.
  function xpToNext(level) { return 50 + 50 * level; }

  function levelInfo(xp) {
    var level = 1;
    var rest = Math.max(0, xp);
    while (rest >= xpToNext(level)) {
      rest -= xpToNext(level);
      level++;
    }
    var t = TITLES[0];
    for (var i = 0; i < TITLES.length; i++) if (level >= TITLES[i][0]) t = TITLES[i];
    return { level: level, into: rest, need: xpToNext(level), title: t[1], icon: t[2] };
  }

  // ---- Streak --------------------------------------------------------------
  // A streak day is a day with at least one finished pomodoro.
  // Run on the first open of a new day, before anything is recorded for it.
  function checkStreak(profile, today) {
    if (!profile.streakDate || !profile.streak) return [];
    var gap = FQ.dates.diffDays(profile.streakDate, today);
    if (gap <= 1) return [];
    var missed = gap - 1;
    if (profile.freezes >= missed) {
      profile.freezes -= missed;
      profile.streakDate = FQ.dates.addDays(today, -1);
      return [{ type: 'freezeUsed', count: missed }];
    }
    var lost = profile.streak;
    profile.streak = 0;
    profile.streakDate = null;
    return [{ type: 'streakLost', lost: lost }];
  }

  // Run when a pomodoro finishes on `day`.
  function recordStreakDay(profile, day) {
    if (profile.streakDate === day) return [];
    var continues = profile.streakDate && FQ.dates.diffDays(profile.streakDate, day) === 1;
    profile.streak = continues ? profile.streak + 1 : 1;
    profile.streakDate = day;
    if (profile.streak > profile.bestStreak) profile.bestStreak = profile.streak;
    var events = [{ type: 'streakUp', streak: profile.streak }];
    if (profile.streak % FREEZE_EVERY === 0 && profile.freezes < MAX_FREEZES) {
      profile.freezes++;
      events.push({ type: 'freezeEarned', freezes: profile.freezes });
    }
    return events;
  }

  // 'done' = today already counts, 'atRisk' = do a 🍅 today to keep it, 'none' = no streak.
  function streakStatus(profile, today) {
    if (!profile.streak || !profile.streakDate) return 'none';
    if (profile.streakDate === today) return 'done';
    if (FQ.dates.diffDays(profile.streakDate, today) === 1) return 'atRisk';
    return 'none';
  }

  // ---- Daily chest (variable reward for showing up) ------------------------
  var CHEST = [5, 5, 5, 5, 10, 10, 10, 15, 20, 30];
  function dailyChest(rng) {
    var r = (rng || Math.random)();
    return CHEST[Math.min(CHEST.length - 1, Math.floor(r * CHEST.length))];
  }

  // ---- Badges --------------------------------------------------------------
  // ctx: { totalPomos, todayCount, goal, hour, combo, level, streak,
  //        finishedTask, todayTasks, dailyTotals, today, parkedTotal }
  var BADGES = [
    { id: 'first_tomato', icon: '🍅', name: 'First Tomato', desc: 'Finish your first pomodoro', test: function (c) { return c.totalPomos >= 1; } },
    { id: 'goal_getter', icon: '🎯', name: 'Goal Getter', desc: 'Hit your daily goal', test: function (c) { return c.todayCount >= c.goal; } },
    { id: 'double_digits', icon: '💥', name: 'Double Digits', desc: '10 pomodoros in one day', test: function (c) { return c.todayCount >= 10; } },
    { id: 'early_bird', icon: '🌅', name: 'Early Bird', desc: 'Finish a pomodoro before 9 am', test: function (c) { return c.hour !== undefined && c.hour < 9; } },
    { id: 'night_owl', icon: '🦉', name: 'Night Owl', desc: 'Finish a pomodoro after 10 pm', test: function (c) { return c.hour !== undefined && c.hour >= 22; } },
    { id: 'flow_state', icon: '🌊', name: 'Flow State', desc: 'Reach a ×2 combo', test: function (c) { return c.combo >= 4; } },
    { id: 'spot_on', icon: '📐', name: 'Spot On', desc: 'Finish a quest in exactly the 🍅 you estimated', test: function (c) { return !!c.finishedTask && c.finishedTask.pomos === c.finishedTask.estimate; } },
    { id: 'clean_sweep', icon: '🧹', name: 'Clean Sweep', desc: 'Finish every quest of the day (2+)', test: function (c) {
      var live = (c.todayTasks || []).filter(function (t) { return !t.dropped; });
      return live.length >= 2 && live.every(function (t) { return t.done; });
    } },
    { id: 'clear_mind', icon: '🧠', name: 'Clear Mind', desc: 'Park 10 distracting thoughts', test: function (c) { return c.parkedTotal >= 10; } },
    { id: 'warming_up', icon: '🔥', name: 'Warming Up', desc: '3-day streak', test: function (c) { return c.streak >= 3; } },
    { id: 'on_fire', icon: '⚡', name: 'On Fire', desc: '7-day streak', test: function (c) { return c.streak >= 7; } },
    { id: 'unstoppable', icon: '🌋', name: 'Unstoppable', desc: '30-day streak', test: function (c) { return c.streak >= 30; } },
    { id: 'perfect_week', icon: '👑', name: 'Perfect Week', desc: 'Hit your goal 7 days in a row', test: function (c) {
      if (!c.dailyTotals || !c.today) return false;
      return FQ.dates.lastDays(c.today, 7).every(function (k) { return (c.dailyTotals[k] || 0) >= c.goal; });
    } },
    { id: 'farmer', icon: '🧺', name: 'Tomato Farmer', desc: '50 pomodoros in total', test: function (c) { return c.totalPomos >= 50; } },
    { id: 'century', icon: '💯', name: 'Century', desc: '100 pomodoros in total', test: function (c) { return c.totalPomos >= 100; } },
    { id: 'harvest', icon: '🏆', name: 'Grand Harvest', desc: '500 pomodoros in total', test: function (c) { return c.totalPomos >= 500; } },
    { id: 'rising_star', icon: '⭐', name: 'Rising Star', desc: 'Reach level 5', test: function (c) { return c.level >= 5; } },
    { id: 'legendary', icon: '🌟', name: 'Legendary Focus', desc: 'Reach level 10', test: function (c) { return c.level >= 10; } },
    { id: 'boss_slayer', icon: '⚔️', name: 'Boss Slayer', desc: 'Beat your first project boss', test: function (c) { return c.bosses >= 1; } },
    { id: 'dragon_lord', icon: '🐲', name: 'Dragon Lord', desc: 'Beat 5 project bosses', test: function (c) { return c.bosses >= 5; } },
    { id: 'storyteller', icon: '📝', name: 'Storyteller', desc: 'Write 25 session notes', test: function (c) { return c.notes >= 25; } },
    { id: 'wave_rider', icon: '🏄', name: 'Wave Rider', desc: 'Ride out your first wave', test: function (c) { return c.waves >= 1; } },
    { id: 'tide_master', icon: '🌙', name: 'Tide Master', desc: 'Ride out 25 waves', test: function (c) { return c.waves >= 25; } }
  ];

  // Adds newly earned badge ids to profile.badges and returns those badges.
  function evaluateBadges(profile, ctx) {
    var earned = [];
    BADGES.forEach(function (b) {
      if (profile.badges.indexOf(b.id) === -1 && b.test(ctx)) {
        profile.badges.push(b.id);
        earned.push(b);
      }
    });
    return earned;
  }

  function totalPomos(dailyTotals) {
    return Object.keys(dailyTotals).reduce(function (sum, k) { return sum + (dailyTotals[k] || 0); }, 0);
  }

  FQ.game = {
    XP: XP,
    URGE_XP: URGE_XP,
    URGE_XP_PER_DAY: URGE_XP_PER_DAY,
    MAX_FREEZES: MAX_FREEZES,
    comboMultiplier: comboMultiplier,
    pomodoroXp: pomodoroXp,
    bossXp: bossXp,
    xpToNext: xpToNext,
    levelInfo: levelInfo,
    checkStreak: checkStreak,
    recordStreakDay: recordStreakDay,
    streakStatus: streakStatus,
    dailyChest: dailyChest,
    BADGES: BADGES,
    evaluateBadges: evaluateBadges,
    totalPomos: totalPomos
  };
})(globalThis.FQ = globalThis.FQ || {});
