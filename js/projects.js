// Projects are bosses: health is the number of 🍅 you plan to spend, and every 🍅
// on one of the project's quests is a hit. Pure state operations.
(function (FQ) {
  'use strict';

  var FACES = ['🐉', '👹', '🦑', '🧟', '🦖', '👾', '🗿', '🕷️'];
  var MIN_HP = 3;
  var MAX_HP = 500;

  function clampHp(n) { return Math.max(MIN_HP, Math.min(MAX_HP, Math.round(Number(n) || MIN_HP))); }

  function find(state, id) {
    return (id && state.projects.find(function (p) { return p.id === id; })) || null;
  }

  // Still being fought: not beaten and not retired.
  function active(state) {
    return state.projects.filter(function (p) { return !p.defeatedAt && !p.retired; });
  }

  function health(p) { return Math.max(0, p.hp - p.hits); }

  function create(state, input) {
    var name = String(input.name || '').trim();
    if (!name) return { ok: false, error: 'Give your project a name.' };
    var n = state.projects.length;
    var p = {
      id: FQ.tasks.uid(),
      name: name.slice(0, 60),
      face: FACES[n % FACES.length],
      color: FQ.tasks.COLORS[n % FQ.tasks.COLORS.length],
      hp: clampHp(input.hp),
      hits: 0,
      createdAt: Date.now(),
      defeatedAt: null,
      retired: false
    };
    state.projects.push(p);
    return { ok: true, project: p };
  }

  // Changes hits and reports a win. A boss can only be beaten once.
  function addHits(p, n) {
    p.hits = Math.max(0, p.hits + n);
    var beaten = !p.defeatedAt && p.hits >= p.hp;
    if (beaten) p.defeatedAt = Date.now();
    return beaten;
  }

  // Call after a pomodoro was credited to `task`.
  function hit(state, task) {
    var p = task && find(state, task.projectId);
    return p ? { project: p, beaten: addHits(p, 1) } : null;
  }

  function edit(state, id, patch) {
    var p = find(state, id);
    if (!p) return null;
    if (patch.name !== undefined && String(patch.name).trim()) p.name = String(patch.name).trim().slice(0, 60);
    if (patch.hp !== undefined && !p.defeatedAt) p.hp = clampHp(patch.hp);
    return { project: p, beaten: addHits(p, 0) };
  }

  // Moves a quest, and the 🍅 already spent on it, to another project (or none).
  function assign(state, taskId, projectId) {
    var f = FQ.tasks.findTask(state, taskId);
    if (!f || (f.task.projectId || '') === (projectId || '')) return null;
    var from = find(state, f.task.projectId);
    var to = find(state, projectId);
    if (from) from.hits = Math.max(0, from.hits - f.task.pomos);
    if (to) f.task.projectId = to.id; else delete f.task.projectId;
    return to ? { project: to, beaten: addHits(to, f.task.pomos) } : null;
  }

  // Projects you worked on are kept for the statistics, empty ones disappear.
  function retire(state, id) {
    var p = find(state, id);
    if (!p) return;
    if (p.hits) { p.retired = true; return; }
    state.projects = state.projects.filter(function (x) { return x.id !== id; });
    var clear = function (x) { if (x.projectId === id) delete x.projectId; };
    state.backlog.forEach(clear);
    state.repeats.forEach(clear);
    Object.keys(state.days).forEach(function (k) { state.days[k].tasks.forEach(clear); });
  }

  FQ.projects = {
    MIN_HP: MIN_HP,
    MAX_HP: MAX_HP,
    find: find,
    active: active,
    health: health,
    create: create,
    edit: edit,
    hit: hit,
    assign: assign,
    retire: retire
  };
})(globalThis.FQ = globalThis.FQ || {});
