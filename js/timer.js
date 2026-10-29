// Pomodoro state machine. Timestamp based: it stores when a session ends rather
// than counting ticks, so it stays correct across sleeping tabs and reloads.
// Modes: 'focus' | 'short' | 'long'. Status: 'idle' | 'running' | 'paused'.
(function (FQ) {
  'use strict';

  // devSpeed turns every minute into a second, for testing.
  function minutesMs(settings, min) {
    return min * (settings.devSpeed ? 1000 : 60000);
  }

  function modeMs(settings, mode) {
    var min = mode === 'focus' ? settings.focusMin : mode === 'short' ? settings.shortMin : settings.longMin;
    return minutesMs(settings, min);
  }

  function create(settings) {
    return {
      mode: 'focus',
      status: 'idle',
      taskId: null,
      startedAt: null,
      endsAt: null,
      remaining: modeMs(settings, 'focus'),
      cycle: 0,
      combo: 0,
      lastFocusEnd: null,
      view: 'mini'
    };
  }

  function normalize(timer, settings) {
    return Object.assign(create(settings), timer || {});
  }

  function toIdle(t, settings, mode) {
    t.mode = mode;
    t.status = 'idle';
    t.startedAt = null;
    t.endsAt = null;
    t.remaining = modeMs(settings, mode);
  }

  // Keeps an idle timer's display in sync after the durations change.
  function refreshIdle(t, settings) {
    if (t.status === 'idle') t.remaining = modeMs(settings, t.mode);
  }

  function start(t, settings, now) {
    if (t.status === 'running') return t;
    if (t.status === 'idle') {
      t.remaining = modeMs(settings, t.mode);
      t.startedAt = now;
      // A focus started soon after the last one keeps the combo going.
      if (t.mode === 'focus') {
        var grace = minutesMs(settings, settings.longMin + 10);
        if (!(t.lastFocusEnd && now - t.lastFocusEnd <= grace)) t.combo = 0;
      }
    }
    t.endsAt = now + t.remaining;
    t.status = 'running';
    return t;
  }

  function pause(t, now) {
    if (t.status !== 'running') return t;
    t.remaining = Math.max(0, t.endsAt - now);
    t.endsAt = null;
    t.status = 'paused';
    return t;
  }

  function remainingMs(t, now) {
    return t.status === 'running' ? Math.max(0, t.endsAt - now) : t.remaining;
  }

  // Giving up on a focus session earns nothing and breaks the combo.
  function abort(t, settings) {
    if (t.mode === 'focus') t.combo = 0;
    toIdle(t, settings, 'focus');
    return t;
  }

  function skipBreak(t, settings) {
    if (t.mode !== 'focus') toIdle(t, settings, 'focus');
    return t;
  }

  // Moves the timer past every session that has ended by `now` and returns
  // what finished: [{ mode, taskId, startedAt, endedAt, combo }].
  function advance(t, settings, now) {
    var finished = [];
    var guard = 0;
    while (t.status === 'running' && now >= t.endsAt && guard++ < 100) {
      var endedAt = t.endsAt;
      var rec = { mode: t.mode, taskId: t.taskId, startedAt: t.startedAt, endedAt: endedAt };
      if (t.mode === 'focus') {
        t.combo += 1;
        t.cycle += 1;
        t.lastFocusEnd = endedAt;
        rec.combo = t.combo;
        var next = t.cycle % settings.longEvery === 0 ? 'long' : 'short';
        toIdle(t, settings, next);
        if (settings.autoBreak) {
          // The break starts when the focus ended, not when we noticed.
          t.startedAt = endedAt;
          t.endsAt = endedAt + t.remaining;
          t.status = 'running';
        }
      } else {
        toIdle(t, settings, 'focus');
      }
      finished.push(rec);
    }
    return finished;
  }

  function format(ms) {
    var s = Math.ceil(ms / 1000);
    var m = Math.floor(s / 60);
    return String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  FQ.timer = {
    minutesMs: minutesMs,
    modeMs: modeMs,
    create: create,
    normalize: normalize,
    refreshIdle: refreshIdle,
    start: start,
    pause: pause,
    remainingMs: remainingMs,
    abort: abort,
    skipBreak: skipBreak,
    advance: advance,
    format: format
  };
})(globalThis.FQ = globalThis.FQ || {});
