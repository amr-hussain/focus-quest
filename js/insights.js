// The Insights page: what the whole history says about your focus.
// compute() is pure and tested in Node; the rest draws it.
(function (FQ) {
  'use strict';

  // The archive plus the live days, which are newer.
  function merge(archive, live) {
    var days = Object.assign({}, archive);
    Object.keys(live).forEach(function (k) {
      if (!days[k] || live[k].pomodoros.length >= days[k].pomodoros.length) days[k] = live[k];
    });
    return days;
  }

  function compute(days, state, today) {
    var keys = Object.keys(days).sort();
    var tasks = {};   // a 🍅 can end on a later day than its quest was made
    keys.forEach(function (k) { days[k].tasks.forEach(function (t) { tasks[t.id] = t; }); });

    var hours = [];
    for (var h = 0; h < 24; h++) hours.push(0);
    var byProject = {}, logged = 0;
    var weeks = {};
    keys.forEach(function (k) {
      days[k].pomodoros.forEach(function (p) {
        logged++;
        hours[new Date(p.start).getHours()]++;
        var t = tasks[p.taskId];
        var id = (t && t.projectId) || '';
        byProject[id] = (byProject[id] || 0) + 1;
      });
      var w = FQ.dates.weekStart(k, state.settings.weekStart);
      days[k].tasks.forEach(function (t) {
        if (!t.done || !t.pomos) return;
        weeks[w] = weeks[w] || { week: w, planned: 0, used: 0, quests: 0 };
        weeks[w].planned += t.estimate;
        weeks[w].used += t.pomos;
        weeks[w].quests++;
      });
    });

    // Best three hours in a row.
    var best = null;
    for (var i = 0; i <= 21; i++) {
      var n = hours[i] + hours[i + 1] + hours[i + 2];
      if (n && (!best || n > best.n)) best = { from: i, to: i + 3, n: n };
    }

    var totals = state.dailyTotals;
    var all = Object.keys(totals).filter(function (k) { return totals[k] > 0; });
    var bestDay = all.reduce(function (b, k) { return !b || totals[k] > totals[b] ? k : b; }, null);
    var estimates = Object.keys(weeks).sort().map(function (w) { return weeks[w]; });
    var planned = 0, used = 0;
    estimates.slice(-8).forEach(function (w) { planned += w.planned; used += w.used; });

    return {
      total: FQ.game.totalPomos(totals),
      activeDays: all.length,
      bestDay: bestDay ? { key: bestDay, n: totals[bestDay] } : null,
      logged: logged,
      hours: hours,
      bestHours: best,
      projects: Object.keys(byProject).map(function (id) {
        return { project: FQ.projects.find(state, id), n: byProject[id] };
      }).sort(function (a, b) { return b.n - a.n; }),
      estimates: estimates,
      bias: planned ? used / planned : null,
      firstDetail: keys[0] || null,
      today: today
    };
  }

  // Days that mention `text` in a quest, project or note, newest first.
  function search(days, state, text) {
    var q = String(text || '').trim().toLowerCase();
    var has = function (s) { return String(s || '').toLowerCase().indexOf(q) !== -1; };
    return Object.keys(days).sort().reverse().map(function (k) {
      var day = days[k];
      var rows = day.tasks.map(function (t) {
        var p = FQ.projects.find(state, t.projectId);
        var notes = day.pomodoros.filter(function (x) { return x.taskId === t.id && x.note; }).map(function (x) { return x.note; });
        return { task: t, project: p, notes: notes };
      }).filter(function (r) { return !q || has(r.task.title) || has(r.project && r.project.name) || r.notes.some(has); });
      return { key: k, rows: rows };
    }).filter(function (d) { return d.rows.length; });
  }

  FQ.insights = { merge: merge, compute: compute, search: search };
  if (typeof document === 'undefined') return;

  // ==========================================================================
  // Drawing
  // ==========================================================================
  var esc = FQ.fx.esc;
  var NO_PROJECT = '#8b7fd6';
  var LIST_STEP = 14;
  var shown = LIST_STEP;
  var $ = function (id) { return document.getElementById(id); };

  function hourLabel(h) { return String(h % 24).padStart(2, '0') + ':00'; }
  function hoursOf(n, s) { var h = n * s.focusMin / 60; return (h >= 10 ? Math.round(h) : h.toFixed(1)) + 'h'; }
  function level(n) { return !n ? 0 : n <= 2 ? 1 : n <= 4 ? 2 : n <= 7 ? 3 : 4; }

  function heatmap(state, today) {
    var S = 13, G = 3, LEFT = 34, TOP = 18, WEEKS = 53;
    var first = FQ.dates.addDays(FQ.dates.weekStart(today, state.settings.weekStart), -7 * (WEEKS - 1));
    var W = LEFT + WEEKS * (S + G), H = TOP + 7 * (S + G);
    var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Pomodoros per day over the last year">';
    var month = '';
    for (var w = 0; w < WEEKS; w++) {
      var x = LEFT + w * (S + G);
      var start = FQ.dates.addDays(first, w * 7);
      var m = FQ.dates.parseKey(start).toLocaleDateString(undefined, { month: 'short' });
      // No label for a month that only has a sliver before the next one starts.
      var soon = FQ.dates.parseKey(FQ.dates.addDays(start, 14)).toLocaleDateString(undefined, { month: 'short' });
      if (m !== month && m === soon && w < WEEKS - 2) out += '<text class="ax" x="' + x + '" y="11">' + esc(m) + '</text>';
      if (m === soon) month = m;
      for (var d = 0; d < 7; d++) {
        var k = FQ.dates.addDays(start, d);
        if (k > today) break;
        var n = state.dailyTotals[k] || 0;
        out += '<rect class="heat h' + level(n) + (k === today ? ' now' : '') + '" x="' + x + '" y="' + (TOP + d * (S + G)) + '" width="' + S + '" height="' + S +
          '" rx="3" data-tip="' + esc(FQ.dates.prettyDate(k)) + ': ' + n + ' 🍅"/>';
      }
    }
    for (var r = 0; r < 7; r += 2) {
      out += '<text class="ax" x="0" y="' + (TOP + r * (S + G) + S - 2) + '">' + esc(FQ.dates.weekdayShort(FQ.dates.addDays(first, r))) + '</text>';
    }
    return out + '</svg><div class="heat-key">Less' + [0, 1, 2, 3, 4].map(function (l) { return '<i class="heat h' + l + '"></i>'; }).join('') + 'More</div>';
  }

  function hoursChart(c) {
    var W = 480, H = 170, TOP = 16, BOTTOM = 22, col = W / 24, bar = 14;
    var max = Math.max(1, Math.max.apply(null, c.hours));
    var plot = H - TOP - BOTTOM;
    var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Pomodoros by hour of the day">' +
      '<line class="base" x1="0" x2="' + W + '" y1="' + (TOP + plot) + '" y2="' + (TOP + plot) + '"/>';
    c.hours.forEach(function (n, h) {
      var x = h * col, y = plot * n / max;
      var best = c.bestHours && h >= c.bestHours.from && h < c.bestHours.to;
      if (n) out += '<path class="mark' + (best ? ' best' : '') + '" d="' + roundedBar(x + (col - bar) / 2, TOP + plot - y, bar, y) + '"/>';
      if (n === max) out += '<text class="val" x="' + (x + col / 2) + '" y="' + (TOP + plot - y - 5) + '" text-anchor="middle">' + n + '</text>';
      if (h % 6 === 0) out += '<text class="ax" x="' + x + '" y="' + (H - 6) + '">' + hourLabel(h) + '</text>';
      out += '<rect class="hit" x="' + x + '" y="0" width="' + col + '" height="' + (TOP + plot) + '" data-tip="' + hourLabel(h) + '–' + hourLabel(h + 1) + ': ' + n + ' 🍅"/>';
    });
    return out + '</svg>';
  }

  // Rounded at the data end, flat on the baseline.
  function roundedBar(x, y, w, h) {
    var r = Math.min(4, h, w / 2);
    return 'M' + x + ' ' + (y + h) + 'V' + (y + r) + 'Q' + x + ' ' + y + ' ' + (x + r) + ' ' + y + 'H' + (x + w - r) +
      'Q' + (x + w) + ' ' + y + ' ' + (x + w) + ' ' + (y + r) + 'V' + (y + h) + 'Z';
  }

  function projectBars(c, s) {
    if (!c.projects.length) return '<div class="park-empty">Finish a 🍅 to see where your time goes.</div>';
    var max = c.projects[0].n;
    return c.projects.slice(0, 8).map(function (row) {
      var p = row.project;
      return '<div class="pbar"><span class="nm">' + (p ? p.face + ' ' + esc(p.name) : 'No project') + '</span>' +
        '<span class="track"><i style="width:' + (100 * row.n / max) + '%;background:' + esc(p ? p.color : NO_PROJECT) + '"></i></span>' +
        '<span class="n">' + row.n + ' 🍅 · ' + hoursOf(row.n, s) + '</span></div>';
    }).join('');
  }

  function estimateChart(c) {
    var weeks = c.estimates.slice(-10);
    if (!weeks.length) return '<div class="park-empty">Finish a quest to see how good your estimates are.</div>';
    var W = 480, H = 170, L = 34, R = 34, TOP = 18, BOTTOM = 22, plot = H - TOP - BOTTOM;
    var ratios = weeks.map(function (w) { return w.used / w.planned; });
    var max = Math.max(1.5, Math.max.apply(null, ratios) * 1.15);
    var x = function (i) { return weeks.length === 1 ? W / 2 : L + i * (W - L - R) / (weeks.length - 1); };
    var y = function (v) { return TOP + plot * (1 - v / max); };
    var name = function (w) { return FQ.dates.parseKey(w.week).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
    var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Pomodoros used compared with planned, per week">' +
      '<line class="goal-line" x1="' + L + '" x2="' + W + '" y1="' + y(1) + '" y2="' + y(1) + '"/>' +
      '<text class="ax" x="0" y="' + (y(1) + 4) + '">plan</text>' +
      '<polyline class="trend" points="' + ratios.map(function (r, i) { return x(i) + ',' + y(r); }).join(' ') + '"/>';
    ratios.forEach(function (r, i) {
      var last = i === ratios.length - 1;
      out += '<circle class="dot" cx="' + x(i) + '" cy="' + y(r) + '" r="4.5"/>';
      if (last) out += '<text class="val" x="' + x(i) + '" y="' + (r < 1 ? y(r) + 20 : y(r) - 10) + '" text-anchor="middle">×' + r.toFixed(1) + '</text>';
      if (last || i === 0) out += '<text class="ax" x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(name(weeks[i])) + '</text>';
      out += '<circle class="hit" cx="' + x(i) + '" cy="' + y(r) + '" r="16" data-tip="Week of ' + esc(name(weeks[i])) + ': planned ' + weeks[i].planned + ' 🍅, used ' + weeks[i].used + '"/>';
    });
    return out + '</svg>';
  }

  function biasText(b) {
    if (b === null) return '';
    if (b > 1.15) return 'Your quests take about <b>×' + b.toFixed(1) + '</b> what you plan. Try estimating higher.';
    if (b < .85) return 'You need only about <b>×' + b.toFixed(1) + '</b> of what you plan. You can estimate lower.';
    return 'Your estimates are <b>on target</b>.';
  }

  function table(head, rows) {
    return '<details class="as-table"><summary>Show as table</summary><table><tr>' + head.map(function (h) { return '<th>' + h + '</th>'; }).join('') + '</tr>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></details>';
  }

  function list(days, state, text) {
    var found = search(days, state, text);
    if (!found.length) return '<div class="park-empty">' + (text ? 'Nothing matches “' + esc(text) + '”.' : 'Your history will appear here.') + '</div>';
    return found.slice(0, shown).map(function (d) {
      return '<details' + (text ? ' open' : '') + '><summary>' + esc(FQ.dates.parseKey(d.key).toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })) +
        '<span class="meta">' + (state.dailyTotals[d.key] || 0) + ' 🍅 · ' + d.rows.length + ' quest' + (d.rows.length === 1 ? '' : 's') + '</span></summary>' +
        d.rows.map(function (r) {
          var t = r.task;
          return '<div class="hist-task"><span class="dot" style="background:' + esc(t.color) + '"></span><span class="t">' + esc(t.title) +
            (r.project ? ' <small class="ptag">' + r.project.face + ' ' + esc(r.project.name) + '</small>' : '') +
            r.notes.map(function (n) { return '<small class="note">📝 ' + esc(n) + '</small>'; }).join('') + '</span>' +
            '<span class="n">' + t.pomos + ' / ' + t.estimate + ' 🍅</span>' +
            '<span class="st ' + (t.done ? 'ok">✓ done' : t.dropped ? 'drop">dropped' : 'open">open') + '</span></div>';
        }).join('') + '</details>';
    }).join('') + (found.length > shown ? '<button class="btn ghost" data-more="1">Show older days (' + (found.length - shown) + ' more)</button>' : '');
  }

  function render(archive, state, today) {
    var days = merge(archive, state.days);
    var c = compute(days, state, today);
    var s = state.settings;
    $('in-tiles').innerHTML = [
      [c.total + ' 🍅', 'all time'],
      [hoursOf(c.total, s), 'deep focus'],
      [c.activeDays, 'active days'],
      [state.profile.bestStreak, 'best streak (days)'],
      [c.bestDay ? c.bestDay.n + ' 🍅' : '–', 'best day' + (c.bestDay ? ', ' + FQ.dates.parseKey(c.bestDay.key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '')],
      [state.profile.bossesBeaten || 0, 'bosses beaten']
    ].map(function (t) { return '<div class="stat"><b>' + t[0] + '</b><span>' + esc(t[1]) + '</span></div>'; }).join('');
    $('in-heat').innerHTML = heatmap(state, today);
    $('in-hours-sub').innerHTML = c.bestHours
      ? 'You focus most between <b>' + hourLabel(c.bestHours.from) + ' and ' + hourLabel(c.bestHours.to) + '</b>. Put your hardest quest there.'
      : 'Finish a few 🍅 to find your best hours.';
    $('in-hours').innerHTML = hoursChart(c) + table(['Hour', '🍅'], c.hours.map(function (n, h) { return [hourLabel(h), n]; }).filter(function (r) { return r[1]; }));
    $('in-projects').innerHTML = projectBars(c, s);
    $('in-est-sub').innerHTML = biasText(c.bias);
    $('in-est').innerHTML = estimateChart(c) + (c.estimates.length ? table(['Week of', 'Planned', 'Used', 'Quests done'], c.estimates.map(function (w) { return [w.week, w.planned, w.used, w.quests]; })) : '');
    $('in-since').textContent = c.firstDetail ? 'Quest details since ' + FQ.dates.parseKey(c.firstDetail).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) + '. Earlier days only have their 🍅 count.' : '';
    renderList(archive, state);
  }

  function renderList(archive, state) {
    $('in-list').innerHTML = list(merge(archive, state.days), state, $('in-search').value.trim());
  }

  // One small tooltip for every element with data-tip.
  function bindTips() {
    var tip = document.createElement('div');
    tip.className = 'tip';
    tip.hidden = true;
    document.body.appendChild(tip);
    document.addEventListener('pointermove', function (e) {
      var el = e.target.closest && e.target.closest('[data-tip]');
      tip.hidden = !el;
      if (!el) return;
      tip.textContent = el.getAttribute('data-tip');
      tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX - tip.offsetWidth / 2)) + 'px';
      tip.style.top = (e.clientY - tip.offsetHeight - 14 < 8 ? e.clientY + 18 : e.clientY - tip.offsetHeight - 14) + 'px';
    });
  }

  FQ.insights.render = render;
  FQ.insights.renderList = renderList;
  FQ.insights.showMore = function () { shown += LIST_STEP * 4; };
  FQ.insights.resetList = function () { shown = LIST_STEP; };
  FQ.insights.bindTips = bindTips;
})(globalThis.FQ = globalThis.FQ || {});
