// Logic tests for what version 2 added. Run with: node tests/run-v2.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = vm.createContext({ console, Date, Math, JSON, Object, Array, String, Number });
['dates', 'store', 'game', 'tasks', 'timer', 'projects', 'insights', 'review', 'urge'].forEach(function (name) {
  const file = path.join(__dirname, '..', 'js', name + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
});
const FQ = ctx.FQ;
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { failed++; console.log('  ✗ ' + name + '\n    ' + e.message); }
}
function eq(a, b, msg) {
  const norm = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  assert.deepStrictEqual(norm(a), norm(b), msg);
}
const DAY = '2026-12-30'; // a Wednesday
const at = (h, m) => new Date(2026, 11, 30, h, m || 0).getTime();
const pomo = (s, id, h) => FQ.tasks.creditPomodoro(s, id, at(h), at(h, 25));

console.log('upgrade');
test('a version 1 save keeps everything and gains the new fields', function () {
  const v1 = { version: 1, savedAt: 5, settings: { dailyGoal: 8, theme: 'light' }, profile: { xp: 4620, streak: 6, badges: ['farmer'], freezes: 1 },
    days: { [DAY]: { tasks: [{ id: 'a', title: 'T', estimate: 2, pomos: 1 }], pomodoros: [{ taskId: 'a', start: 1, end: 2 }], goalHit: true, xp: 40 } },
    dailyTotals: { [DAY]: 1 }, parking: [{ id: 'p', text: 'x', createdAt: 1 }], timer: { mode: 'focus', cycle: 159 }, ui: { pill: { x: 1, y: 2 } } };
  const s = FQ.store.migrate(JSON.parse(JSON.stringify(v1)));
  eq(s.version, 2);
  ['days', 'dailyTotals', 'parking', 'timer', 'ui', 'savedAt'].forEach((k) => eq(s[k], v1[k], k));
  Object.keys(v1.profile).forEach((k) => eq(s.profile[k], v1.profile[k], k));
  Object.keys(v1.settings).forEach((k) => eq(s.settings[k], v1.settings[k], k));
  eq([s.projects, s.backlog, s.repeats, s.urge], [[], [], [], null]);
  eq(FQ.store.migrate(JSON.parse(JSON.stringify(s))), s); // doing it twice changes nothing
});
test('the newer app version wins over the later save', function () {
  const w = FQ.store.serverWins;
  eq(w({ version: 2, savedAt: 1 }, { version: 1, savedAt: 9 }), true);
  eq(w({ version: 1, savedAt: 9 }, { version: 2, savedAt: 1 }), false);
  eq(w({ version: 2, savedAt: 1 }, { version: 2, savedAt: 9 }), false);
  eq(w({ version: 2, savedAt: 9 }, { version: 2, savedAt: 9 }), true);
  eq(w(null, { version: 1 }), false);
  eq(w({ version: 1 }, null), true);
});
test('old days are not dropped while the server is unreachable', function () { eq(FQ.store.canPrune(), false); });

console.log('projects');
test('hits, defeat once, and moving a quest moves its hits', function () {
  const s = FQ.store.defaultState();
  const p = FQ.projects.create(s, { name: 'Paper', hp: 3 }).project;
  const q = FQ.projects.create(s, { name: 'Course', hp: 10 }).project;
  const t = FQ.tasks.addTask(s, DAY, { title: 'Write', estimate: 4, projectId: p.id }).task;
  pomo(s, t.id, 9); eq(FQ.projects.hit(s, t).beaten, false);
  pomo(s, t.id, 10); eq(FQ.projects.hit(s, t).beaten, false);
  eq(FQ.projects.health(p), 1);
  FQ.projects.assign(s, t.id, q.id);
  eq([p.hits, q.hits], [0, 2]);
  eq(FQ.projects.assign(s, t.id, q.id), null); // same project: nothing happens
  FQ.projects.assign(s, t.id, p.id);
  eq([p.hits, q.hits], [2, 0]);
  pomo(s, t.id, 11); eq(FQ.projects.hit(s, t).beaten, true);
  pomo(s, t.id, 12); eq(FQ.projects.hit(s, t).beaten, false);
  eq(FQ.projects.active(s).map((x) => x.name), ['Course']);
  eq(FQ.projects.hit(s, FQ.tasks.addTask(s, DAY, { title: 'Free' }).task), null);
});
test('names and health are checked; lowering health can win', function () {
  const s = FQ.store.defaultState();
  eq(FQ.projects.create(s, { name: '  ' }).ok, false);
  const p = FQ.projects.create(s, { name: 'X', hp: 0 }).project;
  eq(p.hp, 3);
  p.hits = 5; p.hp = 9;
  eq(FQ.projects.edit(s, p.id, { hp: 5 }).beaten, true);
});
test('retiring keeps worked-on projects for statistics and clears empty ones', function () {
  const s = FQ.store.defaultState();
  const a = FQ.projects.create(s, { name: 'A', hp: 5 }).project, b = FQ.projects.create(s, { name: 'B', hp: 5 }).project;
  a.hits = 1;
  FQ.tasks.addLater(s, { title: 'L', projectId: b.id });
  FQ.projects.retire(s, a.id); FQ.projects.retire(s, b.id);
  eq(s.projects.map((p) => [p.name, p.retired]), [['A', true]]);
  eq(s.backlog[0].projectId, undefined);
});

console.log('later and repeating');
test('Later keeps the rest of the estimate and the project', function () {
  const s = FQ.store.defaultState();
  const p = FQ.projects.create(s, { name: 'P', hp: 9 }).project;
  const t = FQ.tasks.addTask(s, DAY, { title: 'Big', estimate: 5, projectId: p.id }).task;
  pomo(s, t.id, 9);
  eq(FQ.tasks.taskToLater(s, t.id), true);
  eq([s.backlog[0].title, s.backlog[0].estimate, s.backlog[0].projectId], ['Big', 4, p.id]);
  eq(s.days[DAY].tasks[0].dropped, true); // the finished 🍅 stays in history
  eq(FQ.tasks.laterToToday(s, DAY, s.backlog[0].id).task.projectId, p.id);
  eq(s.backlog, []);
});
test('repeats come on their days, once, and respect the limit', function () {
  const s = FQ.store.defaultState();
  s.settings.taskCap = 2;
  eq(FQ.tasks.addRepeat(s, { title: 'No days', days: [] }).ok, false);
  FQ.tasks.addRepeat(s, { title: 'Wed', days: [3] });
  FQ.tasks.addRepeat(s, { title: 'Daily', days: [0, 1, 2, 3, 4, 5, 6] });
  FQ.tasks.addRepeat(s, { title: 'Also Wed', days: [3] });
  FQ.tasks.addRepeat(s, { title: 'Friday', days: [5] });
  eq(FQ.tasks.runRepeats(s, DAY), 2);
  eq(FQ.tasks.runRepeats(s, DAY), 0);
  eq(FQ.tasks.dueRepeats(s, DAY).map((r) => r.title), ['Also Wed']);
  eq(FQ.tasks.runRepeats(s, '2026-12-31'), 1);
  eq(s.days['2026-12-31'].tasks.map((t) => t.title), ['Daily']);
});

console.log('notes, insights and review');
function sample() {
  const s = FQ.store.defaultState();
  const p = FQ.projects.create(s, { name: 'Garden *Shed*', hp: 50 }).project;
  const t = FQ.tasks.addTask(s, DAY, { title: 'Train <model>', estimate: 2, projectId: p.id }).task;
  [9, 10, 11].forEach((h) => { pomo(s, t.id, h); FQ.projects.hit(s, t); });
  FQ.tasks.setDone(s, t.id, true);
  FQ.tasks.addTask(s, DAY, { title: 'Open one' });
  return { s, t, p };
}
test('a note lands on its own 🍅 and is counted once', function () {
  const { s } = sample();
  eq(FQ.tasks.addNote(s, at(10, 25), ' loss is down '), true);
  eq(FQ.tasks.addNote(s, at(10, 25), 'edited'), true);
  eq(FQ.tasks.addNote(s, at(15, 25), 'no such 🍅'), false);
  eq(FQ.tasks.addNote(s, at(9, 25), '  '), false);
  eq(s.days[DAY].pomodoros.map((x) => x.note || null), [null, 'edited', null]);
  eq(s.profile.notesTotal, 1);
});
test('insights add up', function () {
  const { s, p } = sample();
  const old = { '2026-12-11': { tasks: [{ id: 'o', title: 'Old', estimate: 4, pomos: 1, done: true }], pomodoros: [{ taskId: 'o', start: at(22), end: at(22, 25) }] } };
  s.dailyTotals['2026-12-11'] = 1; s.dailyTotals['2026-10-29'] = 3;
  const days = FQ.insights.merge(old, s.days);
  const c = FQ.insights.compute(days, s, DAY);
  eq([c.total, c.logged, c.activeDays, c.bestDay.n], [7, 4, 3, 3]);
  eq([c.hours[9], c.hours[22]], [1, 1]);
  eq([c.bestHours.from, c.bestHours.to, c.bestHours.n], [9, 12, 3]);
  eq(c.projects.map((x) => [x.project && x.project.id, x.n]), [[p.id, 3], [null, 1]]);
  eq(c.estimates.map((w) => [w.planned, w.used]), [[4, 1], [2, 3]]);
  eq(FQ.insights.search(days, s, 'shed').length, 1);
  eq(FQ.insights.search(days, s, 'OLD').map((d) => d.key), ['2026-12-11']);
  eq(FQ.insights.search(days, s, 'zzz'), []);
});
test('merge never lets a poorer copy of a day win', function () {
  const rich = { [DAY]: { tasks: [], pomodoros: [1, 2] } }, poor = { [DAY]: { tasks: [], pomodoros: [1] } };
  eq(FQ.insights.merge(rich, poor)[DAY].pomodoros.length, 2);
  eq(FQ.insights.merge(poor, rich)[DAY].pomodoros.length, 2);
});
test('week start follows the setting', function () {
  eq([6, 0, 1].map((f) => FQ.dates.weekStart(DAY, f)), ['2026-12-26', '2026-12-27', '2026-12-28']);
  eq(FQ.dates.weekStart('2026-12-26', 6), '2026-12-26');
});
test('the review is complete, safe Markdown, and private', function () {
  const { s } = sample();
  FQ.tasks.addNote(s, at(10, 25), 'loss is down');
  FQ.tasks.parkThought(s, 'SECRET THOUGHT');
  FQ.urge.start(s, 0); FQ.urge.finish(s, DAY, 1e9);
  const md = FQ.review.markdown(FQ.review.week(s.days, s, '2026-12-26'), 25);
  ['1.3 h', '3 sessions', 'Garden \\*Shed\\*', '[x] Train \\<model\\>', 'loss is down', '[ ] Open one'].forEach((x) => assert(md.includes(x), 'missing: ' + x + '\n' + md));
  assert(!/secret|urge|wave|streak|crav/i.test(md), 'private data leaked');
});

console.log('ride the wave');
test('short rides do not count, XP stops after 3 a day, streak is untouched', function () {
  const s = FQ.store.defaultState();
  FQ.urge.start(s, 0);
  eq(FQ.urge.finish(s, DAY, 2 * 60000), null);
  const xp = [];
  for (let i = 0; i < 4; i++) { FQ.urge.start(s, 0); xp.push(FQ.urge.finish(s, DAY, 3 * 60000).xp); }
  eq(xp, [20, 20, 20, 0]);
  eq([s.profile.urgesRidden, s.profile.streak, s.urge], [4, 0, null]);
  eq(s.dailyTotals, {});
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
