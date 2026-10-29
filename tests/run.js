// Logic tests for the pure modules. Run with: node tests/run.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = vm.createContext({ console, Date, Math, JSON, Object, Array, String, Number });
['dates', 'store', 'game', 'tasks', 'timer'].forEach(function (name) {
  const file = path.join(__dirname, '..', 'js', name + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
});
const FQ = ctx.FQ;

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ✓ ' + name);
  } catch (e) {
    failed++;
    console.log('  ✗ ' + name + '\n    ' + e.message);
  }
}
// vm objects come from another realm, so compare through JSON.
function eq(actual, expected, msg) {
  const norm = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  assert.deepStrictEqual(norm(actual), norm(expected), msg);
}

console.log('dates');
test('dayKey / addDays / diffDays across month and year', function () {
  eq(FQ.dates.addDays('2026-12-31', 1), '2027-01-01');
  eq(FQ.dates.addDays('2026-03-01', -1), '2026-02-28');
  eq(FQ.dates.diffDays('2026-10-25', '2026-10-29'), 4);
  eq(FQ.dates.diffDays('2026-03-28', '2026-03-30'), 2); // DST week in many zones
  eq(FQ.dates.dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});
test('lastDays is oldest first and ends today', function () {
  eq(FQ.dates.lastDays('2026-10-29', 3), ['2026-10-27', '2026-10-28', '2026-10-29']);
});

console.log('store');
test('prune keeps 7 days of detail and all daily totals', function () {
  const s = FQ.store.defaultState();
  for (let i = 0; i < 10; i++) {
    const k = FQ.dates.addDays('2026-10-29', -i);
    FQ.store.ensureDay(s, k);
    s.dailyTotals[k] = i;
  }
  s.parking.push({ id: 'old', text: 'x', createdAt: new Date(2026, 9, 20).getTime() });
  s.parking.push({ id: 'new', text: 'y', createdAt: new Date(2026, 9, 28).getTime() });
  FQ.store.prune(s, '2026-10-29');
  eq(Object.keys(s.days).sort(), FQ.dates.lastDays('2026-10-29', 7));
  eq(Object.keys(s.dailyTotals).length, 10);
  eq(s.parking.map((p) => p.id), ['new']);
});
test('migrate fills missing fields and import rejects junk', function () {
  const s = FQ.store.migrate({ settings: { dailyGoal: 4 }, profile: { xp: 50 } });
  eq(s.settings.dailyGoal, 4);
  eq(s.settings.taskCap, 3);
  eq(s.profile.xp, 50);
  eq(s.profile.badges, []);
  assert.throws(() => FQ.store.importJson('{"hello":1}'));
  assert.throws(() => FQ.store.importJson('not json'));
  eq(FQ.store.importJson(FQ.store.exportJson(s)).profile.xp, 50);
});

console.log('game');
test('combo multipliers and pomodoro XP', function () {
  eq([1, 2, 3, 4, 9].map(FQ.game.pomodoroXp), [10, 12, 15, 20, 20]);
});
test('level curve', function () {
  eq(FQ.game.levelInfo(0).level, 1);
  eq(FQ.game.levelInfo(99).level, 1);
  eq(FQ.game.levelInfo(100).level, 2);
  eq(FQ.game.levelInfo(250).level, 3);
  eq(FQ.game.levelInfo(250).title, 'Apprentice');
  eq(FQ.game.levelInfo(260).into, 10);
});
test('streak grows, earns a freeze at 7, and resets after a gap', function () {
  const p = FQ.store.defaultState().profile;
  for (let i = 0; i < 7; i++) FQ.game.recordStreakDay(p, FQ.dates.addDays('2026-10-01', i));
  eq(p.streak, 7);
  eq(p.freezes, 1);
  FQ.game.recordStreakDay(p, '2026-10-07'); // same day twice
  eq(p.streak, 7);
  // Miss Oct 8 and 9 with one freeze: streak lost.
  const ev = FQ.game.checkStreak(p, '2026-10-10');
  eq(ev[0].type, 'streakLost');
  eq(p.streak, 0);
});
test('a freeze covers a missed day', function () {
  const p = Object.assign(FQ.store.defaultState().profile, { streak: 5, streakDate: '2026-10-27', freezes: 1 });
  const ev = FQ.game.checkStreak(p, '2026-10-29');
  eq(ev, [{ type: 'freezeUsed', count: 1 }]);
  eq(p.freezes, 0);
  eq(FQ.game.streakStatus(p, '2026-10-29'), 'atRisk');
  FQ.game.recordStreakDay(p, '2026-10-29');
  eq(p.streak, 6);
});
test('freezes cap at 2', function () {
  const p = FQ.store.defaultState().profile;
  for (let i = 0; i < 28; i++) FQ.game.recordStreakDay(p, FQ.dates.addDays('2026-01-01', i));
  eq(p.freezes, 2);
});
test('badges are awarded once', function () {
  const p = FQ.store.defaultState().profile;
  const first = FQ.game.evaluateBadges(p, { totalPomos: 1, todayCount: 1, goal: 6, hour: 12, combo: 1, level: 1, streak: 1 });
  eq(first.map((b) => b.id), ['first_tomato']);
  eq(FQ.game.evaluateBadges(p, { totalPomos: 2, todayCount: 2, goal: 6, hour: 12, combo: 1, level: 1, streak: 1 }).length, 0);
});
test('daily chest is in range', function () {
  eq(FQ.game.dailyChest(() => 0), 5);
  eq(FQ.game.dailyChest(() => 0.999), 30);
});

console.log('tasks');
test('cap limits open quests; finishing frees a slot', function () {
  const s = FQ.store.defaultState();
  s.settings.taskCap = 2;
  const a = FQ.tasks.addTask(s, '2026-10-29', { title: 'A', estimate: 2 });
  FQ.tasks.addTask(s, '2026-10-29', { title: 'B' });
  const c = FQ.tasks.addTask(s, '2026-10-29', { title: 'C' });
  eq(c.ok, false);
  FQ.tasks.setDone(s, a.task.id, true);
  eq(FQ.tasks.addTask(s, '2026-10-29', { title: 'C' }).ok, true);
  eq(FQ.tasks.addTask(s, '2026-10-29', { title: '   ' }).ok, false);
});
test('credit, drop and carry-over', function () {
  const s = FQ.store.defaultState();
  const a = FQ.tasks.addTask(s, '2026-10-28', { title: 'Worked', estimate: 3 }).task;
  const b = FQ.tasks.addTask(s, '2026-10-28', { title: 'Untouched' }).task;
  const end = new Date(2026, 9, 28, 10).getTime();
  const r = FQ.tasks.creditPomodoro(s, a.id, end - 1500000, end);
  eq(r.count, 1);
  eq(a.pomos, 1);
  const cand = FQ.tasks.carryCandidates(s, '2026-10-29');
  eq(cand.tasks.length, 2);
  eq(FQ.tasks.carryOver(s, '2026-10-29', true), 2);
  const today = s.days['2026-10-29'].tasks;
  eq(today.find((t) => t.title === 'Worked').estimate, 2); // remaining estimate
  eq(FQ.tasks.carryCandidates(s, '2026-10-29'), null);
  FQ.tasks.dropTask(s, b.id);
  FQ.tasks.dropTask(s, a.id);
  eq(s.days['2026-10-28'].tasks.length, 1); // worked-on quest kept as dropped
  eq(s.days['2026-10-28'].tasks[0].dropped, true);
});
test('parking lot promote respects the cap', function () {
  const s = FQ.store.defaultState();
  s.settings.taskCap = 1;
  const p1 = FQ.tasks.parkThought(s, 'call mom');
  const p2 = FQ.tasks.parkThought(s, 'buy milk');
  eq(s.profile.parkedTotal, 2);
  eq(FQ.tasks.promoteThought(s, '2026-10-29', p1.id).ok, true);
  eq(FQ.tasks.promoteThought(s, '2026-10-29', p2.id).ok, false);
  eq(s.parking.length, 1);
});

test('extendEstimate always adds a visible tomato and respects bounds', function () {
  const s = FQ.store.defaultState();
  const t = FQ.tasks.addTask(s, '2026-10-29', { title: 'One', estimate: 1 }).task;
  t.pomos = 2; // ran over the estimate
  eq(FQ.tasks.extendEstimate(s, t.id, 1).estimate, 3);
  eq(FQ.tasks.extendEstimate(s, t.id, -1).estimate, 2);
  t.estimate = 1;
  eq(FQ.tasks.extendEstimate(s, t.id, -1).estimate, 1); // floor
  t.estimate = 16; t.pomos = 16;
  eq(FQ.tasks.extendEstimate(s, t.id, 1).estimate, 16); // cap
  FQ.tasks.setDone(s, t.id, true);
  eq(FQ.tasks.extendEstimate(s, t.id, 1), null); // done quests are frozen
  eq(FQ.tasks.addTask(s, '2026-10-29', { title: 'Big', estimate: 12 }).task.estimate, 12);
  eq(FQ.tasks.addTask(s, '2026-10-29', { title: 'Huge', estimate: 40 }).task.estimate, 16);
});

console.log('timer');
const settings = FQ.store.defaultSettings();
test('focus completes into an auto-started break, then idles on focus', function () {
  const t = FQ.timer.create(settings);
  t.taskId = 'x';
  FQ.timer.start(t, settings, 0);
  eq(FQ.timer.advance(t, settings, 25 * 60000 - 1).length, 0);
  const done = FQ.timer.advance(t, settings, 25 * 60000);
  eq(done.map((d) => d.mode), ['focus']);
  eq(t.mode, 'short');
  eq(t.status, 'running');
  eq(t.endsAt, 30 * 60000);
  FQ.timer.advance(t, settings, 31 * 60000);
  eq([t.mode, t.status], ['focus', 'idle']);
});
test('timer survives a reload: state round-trips through JSON', function () {
  const t = FQ.timer.create(settings);
  FQ.timer.start(t, settings, 1000);
  const restored = FQ.timer.normalize(JSON.parse(JSON.stringify(t)), settings);
  eq(FQ.timer.remainingMs(restored, 1000 + 60000), 24 * 60000);
  // Closed for an hour: the focus and its break both finished meanwhile.
  const done = FQ.timer.advance(restored, settings, 1000 + 3600000);
  eq(done.map((d) => d.mode), ['focus', 'short']);
  eq(done[0].endedAt, 1000 + 25 * 60000);
});
test('pause/resume keeps the remaining time', function () {
  const t = FQ.timer.create(settings);
  FQ.timer.start(t, settings, 0);
  FQ.timer.pause(t, 10 * 60000);
  eq(FQ.timer.remainingMs(t, 999999999), 15 * 60000);
  FQ.timer.start(t, settings, 100 * 60000);
  eq(t.endsAt, 115 * 60000);
});
test('combo chains within the grace window and breaks on abort or long gaps', function () {
  const t = FQ.timer.create(settings);
  let now = 0;
  for (let i = 1; i <= 4; i++) {
    FQ.timer.start(t, settings, now);
    now = t.endsAt;
    const done = FQ.timer.advance(t, settings, now);
    eq(done[0].combo, i);
    now = t.endsAt; // break ends
    FQ.timer.advance(t, settings, now);
  }
  eq(t.cycle, 4);
  FQ.timer.start(t, settings, now + 3 * 3600000); // much later
  eq(t.combo, 0);
  FQ.timer.abort(t, settings);
  eq([t.mode, t.status, t.combo], ['focus', 'idle', 0]);
});
test('every 4th focus leads to a long break', function () {
  const t = FQ.timer.create(settings);
  t.cycle = 3;
  FQ.timer.start(t, settings, 0);
  FQ.timer.advance(t, settings, t.endsAt);
  eq(t.mode, 'long');
});
test('dev speed turns minutes into seconds', function () {
  eq(FQ.timer.modeMs(Object.assign({}, settings, { devSpeed: true }), 'focus'), 25000);
  eq(FQ.timer.format(25 * 60000), '25:00');
  eq(FQ.timer.format(61001), '01:02');
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
