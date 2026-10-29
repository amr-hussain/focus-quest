// Persistent state: one versioned JSON blob, saved to disk through the local
// server (server/main.py) and mirrored in localStorage so the app still works
// when the server is not running.
// Task detail is kept for 7 days; dailyTotals (date -> 🍅 count) is kept forever
// because streaks, levels and badges depend on it.
(function (FQ) {
  'use strict';

  var KEY = 'focusQuest.v1';
  var VERSION = 1;
  var KEEP_DAYS = 7;

  function defaultSettings() {
    return {
      focusMin: 25,
      shortMin: 5,
      longMin: 15,
      longEvery: 4,
      dailyGoal: 6,
      taskCap: 3,
      autoBreak: true,
      focusOpensMax: true,
      sound: true,
      notify: true,
      theme: 'dark',
      devSpeed: false
    };
  }

  function defaultState() {
    return {
      version: VERSION,
      settings: defaultSettings(),
      profile: {
        xp: 0,
        streak: 0,
        bestStreak: 0,
        streakDate: null,
        freezes: 0,
        lastActiveDate: null,
        badges: [],
        bestCombo: 0,
        parkedTotal: 0
      },
      days: {},
      dailyTotals: {},
      parking: [],
      timer: null,
      ui: { pill: null }
    };
  }

  // Fill in anything missing so older or hand-edited saves keep working.
  function migrate(raw) {
    var base = defaultState();
    if (!raw || typeof raw !== 'object') return base;
    var s = {
      version: VERSION,
      settings: Object.assign(base.settings, raw.settings || {}),
      profile: Object.assign(base.profile, raw.profile || {}),
      days: raw.days && typeof raw.days === 'object' ? raw.days : {},
      dailyTotals: raw.dailyTotals && typeof raw.dailyTotals === 'object' ? raw.dailyTotals : {},
      parking: Array.isArray(raw.parking) ? raw.parking : [],
      timer: raw.timer || null,
      ui: Object.assign(base.ui, raw.ui || {}),
      savedAt: raw.savedAt || 0
    };
    if (!Array.isArray(s.profile.badges)) s.profile.badges = [];
    Object.keys(s.days).forEach(function (k) { normalizeDay(s.days[k]); });
    return s;
  }

  function normalizeDay(day) {
    if (!Array.isArray(day.tasks)) day.tasks = [];
    if (!Array.isArray(day.pomodoros)) day.pomodoros = [];
    if (typeof day.goalHit !== 'boolean') day.goalHit = false;
    return day;
  }

  function ensureDay(state, key) {
    if (!state.days[key]) state.days[key] = normalizeDay({});
    return state.days[key];
  }

  // Drop task detail and parked thoughts older than KEEP_DAYS.
  function prune(state, today) {
    Object.keys(state.days).forEach(function (k) {
      if (FQ.dates.diffDays(k, today) >= KEEP_DAYS) delete state.days[k];
    });
    var cutoff = FQ.dates.parseKey(FQ.dates.addDays(today, -(KEEP_DAYS - 1))).getTime();
    state.parking = state.parking.filter(function (p) { return p.createdAt >= cutoff; });
    return state;
  }

  function storage() {
    try { return globalThis.localStorage || null; } catch (e) { return null; }
  }

  // ---- Browser copy ----------------------------------------------------------
  function readLocal() {
    var ls = storage();
    if (!ls) return null;
    try {
      var text = ls.getItem(KEY);
      return text ? migrate(JSON.parse(text)) : null;
    } catch (e) {
      console.warn('Focus Quest: could not read saved data', e);
      return null;
    }
  }

  function load() {
    return readLocal() || defaultState();
  }

  function saveLocal(state) {
    var ls = storage();
    if (!ls) return false;
    try {
      ls.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.warn('Focus Quest: could not save', e);
      return false;
    }
  }

  // ---- Server copy -------------------------------------------------------------
  var API = 'api/state';
  var sync = { status: 'offline', timer: null, latest: null, dirty: false, listeners: [] };

  function serverReachable() {
    return typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && typeof fetch === 'function';
  }

  function setStatus(status) {
    if (sync.status === status) return;
    sync.status = status;
    sync.listeners.forEach(function (fn) { fn(status); });
  }

  function push(state) {
    var body = JSON.stringify(state);
    return fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: body })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        if (sync.latest === state) sync.dirty = false;
        setStatus('saved');
      })
      .catch(function () { setStatus('offline'); });
  }

  // Prefers whichever copy was saved last, so edits made while the server was
  // down are not lost, and moves browser-only progress to disk on first run.
  function loadAsync() {
    var local = readLocal();
    if (!serverReachable()) return Promise.resolve(local || defaultState());
    return fetch(API, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (remote) {
        setStatus('saved');
        var server = remote ? migrate(remote) : null;
        if (server && (!local || server.savedAt >= local.savedAt)) return server;
        var chosen = local || defaultState();
        if (local) push(chosen);
        return chosen;
      })
      .catch(function () {
        setStatus('offline');
        return local || defaultState();
      });
  }

  // Writes the browser copy now and the disk copy shortly after (debounced).
  // The whole state is sent each time, so one good save repairs any failed ones.
  function save(state) {
    state.savedAt = Date.now();
    var ok = saveLocal(state);
    if (!serverReachable()) return ok;
    sync.latest = state;
    sync.dirty = true;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(function () { push(state); }, 400);
    return ok;
  }

  // Called when the window hides or closes: send anything not yet on disk.
  function flush() {
    if (!sync.dirty || !sync.latest || !serverReachable()) return;
    clearTimeout(sync.timer);
    var body = JSON.stringify(sync.latest);
    if (typeof navigator !== 'undefined' && navigator.sendBeacon && navigator.sendBeacon(API, new Blob([body], { type: 'application/json' }))) {
      sync.dirty = false;
    } else {
      push(sync.latest);
    }
  }

  // While the server is unreachable, keep retrying in the background.
  function retryIfOffline() {
    if (sync.dirty && sync.latest && sync.status === 'offline') push(sync.latest);
  }

  function onStatus(fn) { sync.listeners.push(fn); }
  function syncStatus() { return sync.status; }

  function exportJson(state) {
    return JSON.stringify(state, null, 2);
  }

  // Returns a migrated state, or throws with a readable message.
  function importJson(text) {
    var raw;
    try { raw = JSON.parse(text); } catch (e) { throw new Error('That file is not valid JSON.'); }
    if (!raw || typeof raw !== 'object' || typeof raw.version !== 'number' || !raw.profile || !raw.settings) {
      throw new Error('That file is not a Focus Quest backup.');
    }
    return migrate(raw);
  }

  FQ.store = {
    KEY: KEY,
    KEEP_DAYS: KEEP_DAYS,
    defaultState: defaultState,
    defaultSettings: defaultSettings,
    migrate: migrate,
    ensureDay: ensureDay,
    prune: prune,
    load: load,
    loadAsync: loadAsync,
    save: save,
    flush: flush,
    retryIfOffline: retryIfOffline,
    onStatus: onStatus,
    syncStatus: syncStatus,
    exportJson: exportJson,
    importJson: importJson
  };
})(globalThis.FQ = globalThis.FQ || {});
