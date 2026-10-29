// The "This Week" card (7-day chart, stats, per-day quests) and the badge grid.
(function (FQ) {
  'use strict';

  var esc = FQ.fx.esc;
  var FALLBACK = '#8b7fd6';

  // Group a day's pomodoros by quest color so each bar is stacked by quest.
  function segments(state, key) {
    var day = state.days[key];
    var total = state.dailyTotals[key] || 0;
    if (!day) return total ? [{ color: FALLBACK, n: total }] : [];
    var colorOf = {};
    day.tasks.forEach(function (t) { colorOf[t.id] = t.color; });
    var order = [];
    var counts = {};
    day.pomodoros.forEach(function (p) {
      var c = colorOf[p.taskId] || FALLBACK;
      if (!counts[c]) { counts[c] = 0; order.push(c); }
      counts[c]++;
    });
    var segs = order.map(function (c) { return { color: c, n: counts[c] }; });
    var counted = day.pomodoros.length;
    if (total > counted) segs.push({ color: FALLBACK, n: total - counted });
    return segs;
  }

  function chart(state, today) {
    var keys = FQ.dates.lastDays(today, 7);
    var goal = state.settings.dailyGoal;
    var max = Math.max(goal + 1, Math.max.apply(null, keys.map(function (k) { return state.dailyTotals[k] || 0; })));
    var W = 700, H = 230, top = 24, bottom = 30, colW = W / 7, barW = 46;
    var plotH = H - top - bottom;
    var y = function (n) { return top + plotH - (n / max) * plotH; };
    var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Pomodoros per day, last 7 days">';
    keys.forEach(function (k, i) {
      var x = i * colW + (colW - barW) / 2;
      var total = state.dailyTotals[k] || 0;
      out += '<rect class="bar-bg" x="' + x + '" y="' + top + '" width="' + barW + '" height="' + plotH + '" rx="12"/>';
      var acc = 0;
      var segs = segments(state, k);
      segs.forEach(function (s, j) {
        var y1 = y(acc + s.n);
        var h = y(acc) - y1;
        var isTop = j === segs.length - 1;
        out += '<rect class="seg" style="animation-delay:' + (i * 50) + 'ms" x="' + x + '" y="' + y1 + '" width="' + barW + '" height="' + h +
          '" rx="' + (isTop ? 12 : 3) + '" fill="' + esc(s.color) + '"><title>' + s.n + ' 🍅</title></rect>';
        acc += s.n;
      });
      if (total) out += '<text class="val" x="' + (x + barW / 2) + '" y="' + (y(total) - 7) + '" text-anchor="middle">' + total + '</text>';
      out += '<text class="lbl' + (k === today ? ' today' : '') + '" x="' + (x + barW / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' +
        (k === today ? 'Today' : esc(FQ.dates.weekdayShort(k))) + '</text>';
    });
    var gy = y(goal);
    out += '<line class="goal-line" x1="0" x2="' + W + '" y1="' + gy + '" y2="' + gy + '"/>';
    out += '<text class="goal-txt" x="' + (W - 4) + '" y="' + (gy - 5) + '" text-anchor="end">goal ' + goal + '</text>';
    return out + '</svg>';
  }

  function stats(state, today) {
    var keys = FQ.dates.lastDays(today, 7);
    var goal = state.settings.dailyGoal;
    var total = 0, hit = 0, ratios = [];
    keys.forEach(function (k) {
      var n = state.dailyTotals[k] || 0;
      total += n;
      if (n >= goal) hit++;
      var day = state.days[k];
      if (day) day.tasks.forEach(function (t) {
        if (t.done && t.pomos > 0) ratios.push(Math.min(t.estimate, t.pomos) / Math.max(t.estimate, t.pomos));
      });
    });
    var acc = ratios.length ? Math.round(100 * ratios.reduce(function (a, b) { return a + b; }, 0) / ratios.length) + '%' : '–';
    var hours = (total * state.settings.focusMin / 60);
    return [
      ['🍅 ' + total, 'pomodoros'],
      [(hours >= 10 ? Math.round(hours) : hours.toFixed(1)) + 'h', 'deep focus'],
      [hit + '/7', 'goal days'],
      [acc, 'estimate accuracy']
    ].map(function (s) { return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>'; }).join('');
  }

  function list(state, today) {
    var goal = state.settings.dailyGoal;
    var keys = FQ.dates.lastDays(today, 7).reverse().filter(function (k) {
      return (state.days[k] && state.days[k].tasks.length) || state.dailyTotals[k];
    });
    if (!keys.length) return '<div class="park-empty">Your week will appear here once you finish a pomodoro.</div>';
    return keys.map(function (k, i) {
      var day = state.days[k] || { tasks: [] };
      var n = state.dailyTotals[k] || 0;
      var live = day.tasks.filter(function (t) { return !t.dropped; });
      var done = live.filter(function (t) { return t.done; }).length;
      var rows = day.tasks.map(function (t) {
        var st = t.done ? '<span class="st ok">✓ done</span>' : t.dropped ? '<span class="st drop">dropped</span>' :
          t.carried ? '<span class="st open">carried →</span>' : '<span class="st open">open</span>';
        return '<div class="hist-task"><span class="dot" style="background:' + esc(t.color) + '"></span>' +
          '<span class="t">' + esc(t.title) + '</span>' +
          '<span class="n">' + t.pomos + ' / ' + t.estimate + ' 🍅</span>' + st + '</div>';
      }).join('') || '<div class="hist-task"><span class="t" style="color:var(--faint)">No quest details kept.</span></div>';
      return '<details' + (i === 0 ? ' open' : '') + '><summary>' +
        (k === today ? 'Today' : esc(FQ.dates.prettyDate(k))) +
        (n >= goal ? ' <span class="goal-star" title="Goal hit">★</span>' : '') +
        '<span class="meta">' + n + ' 🍅' + (live.length ? ' · ' + done + '/' + live.length + ' quests' : '') + '</span></summary>' + rows + '</details>';
    }).join('');
  }

  function renderWeek(state, today) {
    document.getElementById('week-stats').innerHTML = stats(state, today);
    document.getElementById('week-chart').innerHTML = chart(state, today);
    document.getElementById('week-list').innerHTML = list(state, today);
  }

  function renderBadges(state) {
    var have = state.profile.badges;
    document.getElementById('badge-count').textContent = have.length + ' / ' + FQ.game.BADGES.length;
    document.getElementById('badge-grid').innerHTML = FQ.game.BADGES.map(function (b) {
      var earned = have.indexOf(b.id) !== -1;
      return '<div class="badge ' + (earned ? 'earned' : 'locked') + '" title="' + esc(b.desc) + '">' +
        '<span class="ic">' + b.icon + '</span><span class="nm">' + esc(b.name) + '</span></div>';
    }).join('');
  }

  FQ.history = { renderWeek: renderWeek, renderBadges: renderBadges };
})(globalThis.FQ = globalThis.FQ || {});
