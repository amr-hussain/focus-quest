// Today's quests, carry-over, the Later list, repeating quests and the thought
// parking lot. Pure state operations.
(function (FQ) {
  'use strict';

  var COLORS = ['#ff5d73', '#38bdf8', '#4ade80', '#ffb347', '#a78bfa', '#f472b6', '#facc15'];
  var MAX_ESTIMATE = 16;
  var PICKER_MAX = 8; // tomatoes shown in the add-quest picker

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function clampEstimate(n) {
    n = Math.round(Number(n) || 1);
    return Math.max(1, Math.min(MAX_ESTIMATE, n));
  }

  function liveTasks(day) {
    return day.tasks.filter(function (t) { return !t.dropped; });
  }

  // Open = not done and not dropped. The daily cap limits open quests, so
  // finishing one frees a slot but piling up unfinished ones does not.
  function openTasks(day) {
    return day.tasks.filter(function (t) { return !t.dropped && !t.done; });
  }

  function nextColor(day) {
    var used = liveTasks(day).map(function (t) { return t.color; });
    for (var i = 0; i < COLORS.length; i++) if (used.indexOf(COLORS[i]) === -1) return COLORS[i];
    return COLORS[day.tasks.length % COLORS.length];
  }

  function addTask(state, today, input) {
    var day = FQ.store.ensureDay(state, today);
    var title = String(input.title || '').trim();
    if (!title) return { ok: false, error: 'Give your quest a name first.' };
    var cap = state.settings.taskCap;
    if (openTasks(day).length >= cap) {
      return { ok: false, error: 'You already have ' + cap + ' open quest' + (cap === 1 ? '' : 's') + '. Finish or drop one first.' };
    }
    var task = {
      id: uid(),
      title: title.slice(0, 120),
      color: input.color || nextColor(day),
      estimate: clampEstimate(input.estimate || 1),
      pomos: 0,
      done: false,
      dropped: false,
      createdAt: Date.now()
    };
    if (input.projectId) task.projectId = input.projectId;
    if (input.repeatId) task.repeatId = input.repeatId;
    day.tasks.push(task);
    return { ok: true, task: task };
  }

  function findTask(state, id) {
    var keys = Object.keys(state.days);
    for (var i = 0; i < keys.length; i++) {
      var t = state.days[keys[i]].tasks.find(function (x) { return x.id === id; });
      if (t) return { task: t, dayKey: keys[i] };
    }
    return null;
  }

  function editTask(state, id, patch) {
    var f = findTask(state, id);
    if (!f) return null;
    if (patch.title !== undefined && String(patch.title).trim()) f.task.title = String(patch.title).trim().slice(0, 120);
    if (patch.estimate !== undefined) f.task.estimate = clampEstimate(patch.estimate);
    if (patch.color !== undefined) f.task.color = patch.color;
    return f.task;
  }

  // Plan one more 🍅 (delta > 0) or one fewer (delta < 0). Adding always
  // shows a new empty tomato, even when the quest already ran over its estimate.
  function extendEstimate(state, id, delta) {
    var f = findTask(state, id);
    if (!f || f.task.done || f.task.dropped) return null;
    var t = f.task;
    t.estimate = clampEstimate(delta > 0 ? Math.max(t.estimate, t.pomos) + 1 : t.estimate - 1);
    return t;
  }

  // Returns the task when it flips to done, so the caller can award XP.
  function setDone(state, id, done) {
    var f = findTask(state, id);
    if (!f || f.task.dropped || f.task.done === done) return null;
    f.task.done = done;
    f.task.doneAt = done ? Date.now() : null;
    return f.task;
  }

  // Quests with no pomodoros vanish; ones you worked on stay in history as dropped.
  function dropTask(state, id) {
    var f = findTask(state, id);
    if (!f) return false;
    var day = state.days[f.dayKey];
    if (f.task.pomos === 0) day.tasks = day.tasks.filter(function (t) { return t.id !== id; });
    else f.task.dropped = true;
    return true;
  }

  // Record one finished pomodoro. The 🍅 counts for the day it ended on.
  function creditPomodoro(state, taskId, start, end) {
    var endDay = FQ.dates.dayKey(end);
    var day = FQ.store.ensureDay(state, endDay);
    var f = taskId ? findTask(state, taskId) : null;
    if (f) f.task.pomos++;
    day.pomodoros.push({ taskId: f ? taskId : null, start: start, end: end });
    state.dailyTotals[endDay] = (state.dailyTotals[endDay] || 0) + 1;
    return { dayKey: endDay, task: f ? f.task : null, count: state.dailyTotals[endDay] };
  }

  // The most recent earlier day that still has open, not-yet-handled quests.
  function carryCandidates(state, today) {
    var keys = Object.keys(state.days).filter(function (k) { return k < today; }).sort().reverse();
    for (var i = 0; i < keys.length; i++) {
      var open = state.days[keys[i]].tasks.filter(function (t) { return !t.done && !t.dropped && !t.carried; });
      if (open.length) return { dayKey: keys[i], tasks: open };
    }
    return null;
  }

  // Bring yesterday's open quests into today (up to the cap). Returns how many came over.
  function carryOver(state, today, bring) {
    var c = carryCandidates(state, today);
    if (!c) return 0;
    var moved = 0;
    c.tasks.forEach(function (t) {
      t.carried = true;
      if (!bring) return;
      var r = addTask(state, today, { title: t.title, color: t.color, estimate: Math.max(1, t.estimate - t.pomos), projectId: t.projectId });
      if (r.ok) moved++;
    });
    return moved;
  }

  // ---- Later list ----------------------------------------------------------
  function addLater(state, input) {
    var title = String(input.title || '').trim();
    if (!title) return { ok: false, error: 'Give your quest a name first.' };
    var item = { id: uid(), title: title.slice(0, 120), estimate: clampEstimate(input.estimate), createdAt: Date.now() };
    if (input.projectId) item.projectId = input.projectId;
    state.backlog.push(item);
    return { ok: true, item: item };
  }

  function removeLater(state, id) {
    state.backlog = state.backlog.filter(function (x) { return x.id !== id; });
  }

  function laterToToday(state, today, id) {
    var item = state.backlog.find(function (x) { return x.id === id; });
    if (!item) return { ok: false, error: 'That quest is gone.' };
    var r = addTask(state, today, item);
    if (r.ok) removeLater(state, id);
    return r;
  }

  // Move an open quest out of today, keeping what is left of its estimate.
  function taskToLater(state, id) {
    var f = findTask(state, id);
    if (!f || f.task.done || f.task.dropped) return false;
    addLater(state, { title: f.task.title, estimate: f.task.estimate - f.task.pomos, projectId: f.task.projectId });
    return dropTask(state, id);
  }

  // ---- Repeating quests ----------------------------------------------------
  // days: weekday numbers, 0 = Sunday. lastAdded: the day it last became a quest.
  function addRepeat(state, input) {
    var title = String(input.title || '').trim();
    var days = (input.days || []).filter(function (d) { return d >= 0 && d <= 6; });
    if (!title) return { ok: false, error: 'Give your quest a name first.' };
    if (!days.length) return { ok: false, error: 'Pick at least one day.' };
    var rep = { id: uid(), title: title.slice(0, 120), estimate: clampEstimate(input.estimate), days: days, lastAdded: null };
    if (input.projectId) rep.projectId = input.projectId;
    state.repeats.push(rep);
    return { ok: true, repeat: rep };
  }

  function removeRepeat(state, id) {
    state.repeats = state.repeats.filter(function (r) { return r.id !== id; });
  }

  function dueRepeats(state, today) {
    var weekday = FQ.dates.parseKey(today).getDay();
    return state.repeats.filter(function (r) { return r.lastAdded !== today && r.days.indexOf(weekday) !== -1; });
  }

  function repeatToToday(state, today, id) {
    var rep = state.repeats.find(function (r) { return r.id === id; });
    if (!rep) return { ok: false, error: 'That quest is gone.' };
    var r = addTask(state, today, { title: rep.title, estimate: rep.estimate, projectId: rep.projectId, repeatId: rep.id });
    if (r.ok) rep.lastAdded = today;
    return r;
  }

  // Adds today's repeating quests while there are free slots. The rest stay due.
  function runRepeats(state, today) {
    return dueRepeats(state, today).filter(function (r) { return repeatToToday(state, today, r.id).ok; }).length;
  }

  // ---- Session notes -------------------------------------------------------
  // One line about the pomodoro that ended at `end`.
  function addNote(state, end, text) {
    text = String(text || '').trim();
    var day = state.days[FQ.dates.dayKey(end)];
    var pomo = day && day.pomodoros.find(function (p) { return p.end === end; });
    if (!text || !pomo) return false;
    if (!pomo.note) state.profile.notesTotal = (state.profile.notesTotal || 0) + 1;
    pomo.note = text.slice(0, 200);
    return true;
  }

  // ---- Parking lot ---------------------------------------------------------
  function parkThought(state, text) {
    text = String(text || '').trim();
    if (!text) return null;
    var p = { id: uid(), text: text.slice(0, 200), createdAt: Date.now() };
    state.parking.unshift(p);
    state.profile.parkedTotal = (state.profile.parkedTotal || 0) + 1;
    return p;
  }

  function removeThought(state, id) {
    state.parking = state.parking.filter(function (p) { return p.id !== id; });
  }

  function promoteThought(state, today, id) {
    var p = state.parking.find(function (x) { return x.id === id; });
    if (!p) return { ok: false, error: 'That thought is gone.' };
    var r = addTask(state, today, { title: p.text });
    if (r.ok) removeThought(state, id);
    return r;
  }

  FQ.tasks = {
    COLORS: COLORS,
    uid: uid,
    MAX_ESTIMATE: MAX_ESTIMATE,
    PICKER_MAX: PICKER_MAX,
    liveTasks: liveTasks,
    openTasks: openTasks,
    addTask: addTask,
    findTask: findTask,
    editTask: editTask,
    extendEstimate: extendEstimate,
    setDone: setDone,
    dropTask: dropTask,
    creditPomodoro: creditPomodoro,
    carryCandidates: carryCandidates,
    carryOver: carryOver,
    addLater: addLater,
    removeLater: removeLater,
    laterToToday: laterToToday,
    taskToLater: taskToLater,
    addRepeat: addRepeat,
    removeRepeat: removeRepeat,
    dueRepeats: dueRepeats,
    repeatToToday: repeatToToday,
    runRepeats: runRepeats,
    addNote: addNote,
    parkThought: parkThought,
    removeThought: removeThought,
    promoteThought: promoteThought
  };
})(globalThis.FQ = globalThis.FQ || {});
