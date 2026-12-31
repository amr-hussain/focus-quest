// The weekly review: a summary you can keep or send. Pure, no DOM.
// It is written to be shared, so it never mentions waves, parked thoughts,
// streaks or anything else that is only yours.
(function (FQ) {
  'use strict';

  function week(days, state, start) {
    var keys = [], perDay = [], total = 0, projects = {}, done = [], open = [], notes = [];
    var tasks = {};
    Object.keys(days).forEach(function (k) { days[k].tasks.forEach(function (t) { tasks[t.id] = t; }); });
    for (var i = 0; i < 7; i++) keys.push(FQ.dates.addDays(start, i));
    keys.forEach(function (k) {
      var n = state.dailyTotals[k] || 0;
      total += n;
      perDay.push({ key: k, n: n });
      var day = days[k];
      if (!day) return;
      day.pomodoros.forEach(function (p) {
        var t = tasks[p.taskId];
        var project = FQ.projects.find(state, t && t.projectId);
        var name = project ? project.name : 'Other';
        projects[name] = (projects[name] || 0) + 1;
        if (p.note) notes.push({ key: k, quest: t ? t.title : '', text: p.note });
      });
      day.tasks.forEach(function (t) {
        var project = FQ.projects.find(state, t.projectId);
        var row = { title: t.title, pomos: t.pomos, project: project ? project.name : '' };
        if (t.done) done.push(row);
        else if (!t.dropped && !t.carried) open.push(row);
      });
    });
    var before = 0;
    for (var j = 1; j <= 7; j++) before += state.dailyTotals[FQ.dates.addDays(start, -j)] || 0;
    var beaten = state.projects.filter(function (p) {
      return p.defeatedAt && keys.indexOf(FQ.dates.dayKey(p.defeatedAt)) !== -1;
    }).map(function (p) { return p.name; });
    return {
      start: start, end: keys[6], total: total, before: before, hours: total * state.settings.focusMin / 60,
      activeDays: perDay.filter(function (d) { return d.n; }).length, perDay: perDay,
      projects: Object.keys(projects).map(function (n) { return { name: n, n: projects[n] }; }).sort(function (a, b) { return b.n - a.n; }),
      done: done, open: open, notes: notes, beaten: beaten
    };
  }

  // Quest text is typed by hand, so keep it from turning into Markdown.
  function plain(s) { return String(s).replace(/\s+/g, ' ').replace(/([\\`*_\[\]<>#|])/g, '\\$1'); }

  function markdown(w, focusMin) {
    var h = function (n) { return (Math.round(n * focusMin / 6) / 10) + ' h'; };
    var out = ['# Week of ' + w.start + ' to ' + w.end, ''];
    var diff = w.total - w.before;
    out.push('**' + h(w.total) + ' of focused work** (' + w.total + ' sessions) over ' + w.activeDays + ' day' + (w.activeDays === 1 ? '' : 's') +
      (w.before ? ', ' + (diff === 0 ? 'the same as' : Math.abs(diff) + ' session' + (Math.abs(diff) === 1 ? '' : 's') + (diff > 0 ? ' more than' : ' fewer than')) + ' the week before' : '') + '.', '');
    if (w.beaten.length) out.push('**Projects finished:** ' + w.beaten.map(plain).join(', '), '');
    if (w.projects.length && !(w.projects.length === 1 && w.projects[0].name === 'Other')) {
      out.push('## Time per project', '');
      w.projects.forEach(function (p) { out.push('- ' + plain(p.name) + ': ' + h(p.n)); });
      out.push('');
    }
    if (w.done.length) {
      out.push('## Done', '');
      w.done.forEach(function (t) { out.push('- [x] ' + plain(t.title) + (t.project ? ' (' + plain(t.project) + ')' : '')); });
      out.push('');
    }
    if (w.notes.length) {
      out.push('## Notes', '');
      w.notes.forEach(function (n) { out.push('- ' + n.key + (n.quest ? ', ' + plain(n.quest) : '') + ': ' + plain(n.text)); });
      out.push('');
    }
    if (w.open.length) {
      out.push('## Still open', '');
      w.open.forEach(function (t) { out.push('- [ ] ' + plain(t.title) + (t.project ? ' (' + plain(t.project) + ')' : '')); });
      out.push('');
    }
    return out.join('\n');
  }

  FQ.review = { week: week, markdown: markdown };
})(globalThis.FQ = globalThis.FQ || {});
