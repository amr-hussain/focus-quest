// The two faces of the pomodoro timer: a draggable mini pill and a full-screen focus view.
// Markup is rebuilt only when the timer's shape changes; the countdown updates every tick.
(function (FQ) {
  'use strict';

  var esc = FQ.fx.esc;
  var R = 140;
  var CIRC = 2 * Math.PI * R;
  var pillSig = '';
  var focusSig = '';
  var tipIndex = 0;

  var TIPS = [
    'Stand up and stretch. Your back will thank you.',
    'Drink a glass of water.',
    'Look at something far away for 20 seconds.',
    'Take 5 slow, deep breaths.',
    'Walk around the room. Leave the phone where it is.',
    'Roll your shoulders and unclench your jaw.',
    'Open a window and get some fresh air.'
  ];

  function taskOf(state, id) {
    var f = id ? FQ.tasks.findTask(state, id) : null;
    return f && !f.task.dropped ? f.task : null;
  }

  function modeName(mode) {
    return mode === 'focus' ? 'Focus' : mode === 'short' ? 'Short break' : 'Long break';
  }

  function render(state, today, now, force) {
    var t = state.timer;
    var task = taskOf(state, t.taskId);
    var color = t.mode === 'focus' ? (task ? task.color : '#ff5d73') : '#4ade80';
    var rem = FQ.timer.remainingMs(t, now);
    var total = FQ.timer.modeMs(state.settings, t.mode);
    var progress = Math.min(1, Math.max(0, 1 - rem / total));
    var time = FQ.timer.format(rem);
    if (force) { pillSig = ''; focusSig = ''; }

    renderPill(state, t, task, color, time, progress);
    renderFocus(state, today, now, t, task, color, time, progress);

    if (t.status === 'idle') document.title = 'Focus Quest';
    else document.title = time + (t.mode === 'focus' ? ' 🍅 ' + (task ? task.title : 'Focus') : ' ☕ ' + modeName(t.mode)) + (t.status === 'paused' ? ' (paused)' : '');
  }

  // ---- Mini pill -----------------------------------------------------------
  function renderPill(state, t, task, color, time, progress) {
    var pill = document.getElementById('pill');
    pill.hidden = t.view === 'max';
    var sig = [t.mode, t.status, task ? task.id + task.title : '', color].join('|');
    if (sig !== pillSig) {
      pillSig = sig;
      var isFocus = t.mode === 'focus';
      var label = isFocus
        ? (t.status === 'idle' ? 'Start focus' : task ? task.title : 'Focus')
        : (t.status === 'idle' ? 'Start ' + modeName(t.mode).toLowerCase() : '☕ ' + modeName(t.mode));
      var main = t.status === 'running' ? '❚❚' : '▶';
      pill.className = 'pill mode-' + t.mode + ' ' + t.status;
      pill.style.setProperty('--c', color);
      pill.innerHTML =
        '<span class="dot"></span><span class="time"></span><span class="lbl">' + esc(label) + '</span>' +
        '<button class="pbtn main" data-t="toggle" title="Start / pause (Space)" aria-label="Start or pause">' + main + '</button>' +
        (!isFocus ? '<button class="pbtn" data-t="skip" title="Skip break" aria-label="Skip break">⏭</button>' : '') +
        '<button class="pbtn" data-t="max" title="Maximize (F)" aria-label="Maximize timer">⤢</button>' +
        '<span class="pill-progress"></span>';
      placePill(state);
    }
    pill.querySelector('.time').textContent = time;
    pill.querySelector('.pill-progress').style.width = (progress * 100) + '%';
  }

  function placePill(state) {
    var pill = document.getElementById('pill');
    var pos = state.ui.pill;
    if (!pos) { pill.style.left = pill.style.top = ''; pill.style.right = pill.style.bottom = ''; return; }
    var w = pill.offsetWidth || 260, h = pill.offsetHeight || 54;
    pill.style.right = pill.style.bottom = 'auto';
    pill.style.left = Math.max(8, Math.min(innerWidth - w - 8, pos.x)) + 'px';
    pill.style.top = Math.max(8, Math.min(innerHeight - h - 8, pos.y)) + 'px';
  }

  function bindPill(onAction, onMove) {
    var pill = document.getElementById('pill');
    var drag = null;
    pill.addEventListener('click', function (e) {
      var b = e.target.closest('[data-t]');
      if (b) onAction(b.dataset.t);
    });
    pill.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      var r = pill.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
      pill.setPointerCapture(e.pointerId);
    });
    pill.addEventListener('pointermove', function (e) {
      if (!drag) return;
      drag.moved = true;
      pill.classList.add('dragging');
      pill.style.right = pill.style.bottom = 'auto';
      pill.style.left = (e.clientX - drag.dx) + 'px';
      pill.style.top = (e.clientY - drag.dy) + 'px';
    });
    pill.addEventListener('pointerup', function () {
      if (!drag) return;
      pill.classList.remove('dragging');
      if (drag.moved) {
        var r = pill.getBoundingClientRect();
        onMove({ x: Math.round(r.left), y: Math.round(r.top) });
      } else {
        onAction('max');
      }
      drag = null;
    });
    pill.addEventListener('dblclick', function (e) { if (!e.target.closest('button')) onMove(null); });
  }

  // ---- Full-screen focus view ----------------------------------------------
  function renderFocus(state, today, now, t, task, color, time, progress) {
    var el = document.getElementById('focus');
    var show = t.view === 'max';
    el.hidden = !show;
    document.body.classList.toggle('focus-open', show);
    if (!show) { focusSig = ''; return; }
    var open = (state.days[today] ? FQ.tasks.openTasks(state.days[today]) : []);
    var count = state.dailyTotals[today] || 0;
    var sig = [t.mode, t.status, task ? [task.id, task.title, task.pomos, task.estimate, task.done].join(':') : '',
      open.map(function (x) { return [x.id, x.title, x.pomos, x.estimate].join(':'); }).join(','), count, t.combo].join('|');
    if (sig !== focusSig) {
      if (t.mode !== 'focus' && focusSig.split('|')[0] === 'focus') tipIndex = (tipIndex + 1) % TIPS.length;
      focusSig = sig;
      el.className = 'focus mode-' + t.mode + ' ' + t.status;
      el.style.setProperty('--c', color);
      el.innerHTML = focusMarkup(state, now, t, task, open, count);
    }
    el.querySelector('.time').textContent = time;
    el.querySelector('.prog').style.strokeDashoffset = String(CIRC * (1 - progress));
  }

  // A big button whose text label hides on narrow windows, leaving the icon
  // (or the short label, when given).
  function bigBtn(action, icon, label, cls, opts) {
    opts = opts || {};
    return '<button class="btn big ' + (cls || '') + '" data-t="' + action + '"' + (opts.id ? ' data-id="' + opts.id + '"' : '') +
      ' title="' + esc(label) + '" aria-label="' + esc(label) + '"' + (opts.disabled ? ' disabled' : '') + '>' + icon +
      '<span class="lbl"> ' + esc(label) + '</span>' + (opts.short ? '<span class="lbl-s"> ' + esc(opts.short) + '</span>' : '') + '</button>';
  }

  // One colored button per open quest: pick what the next 🍅 (or the rest of this one) is for.
  function questChips(open, selected, running) {
    if (!open.length) return '';
    return '<div class="quest-chips" role="group" aria-label="Choose a quest"><span class="chips-lbl">' + (running ? 'Switch to:' : 'Next quest:') + '</span>' +
      open.map(function (x) {
        var on = selected && x.id === selected.id;
        return '<button class="chip' + (on ? ' on' : '') + '" style="--qc:' + esc(x.color) + '" data-t="task" data-id="' + x.id + '" aria-pressed="' + on + '">' +
          '<span class="dot"></span><span class="t">' + esc(x.title) + '</span></button>';
      }).join('') + '</div>';
  }

  // The selected quest's tomatoes with a way to plan one more.
  function questRow(task) {
    if (!task) return '';
    var n = Math.max(task.estimate, task.pomos);
    var tms = '';
    for (var i = 0; i < n; i++) {
      tms += '<svg class="tm ' + (i < task.pomos ? (i >= task.estimate ? 'over' : '') : 'off') + '"><use href="#i-tomato"/></svg>';
    }
    var row = '<div class="focus-quest-row"><div class="tomatoes">' + tms + '</div><span class="q-count">' + task.pomos + ' / ' + task.estimate + ' 🍅</span>';
    if (task.done) return row + '</div>';
    if (task.pomos >= task.estimate) {
      return row + '</div><div class="focus-hint">All planned 🍅 used. ' +
        '<button class="btn small" data-t="extend" data-id="' + task.id + '">+1 🍅</button>' +
        '<button class="btn small cool" data-t="finish" data-id="' + task.id + '">✓ Quest done</button></div>';
    }
    return row + '<button class="btn small" data-t="extend" data-id="' + task.id + '" title="Plan one more 🍅 for this quest">+1 🍅</button></div>';
  }

  function focusMarkup(state, now, t, task, open, count) {
    var isFocus = t.mode === 'focus';
    var head = isFocus ? 'Focus · 🍅 #' + (count + 1) + ' today' : modeName(t.mode) + (t.mode === 'long' ? ' · you earned it' : '');

    var chained = t.status !== 'idle' ? t.combo >= 1
      : t.lastFocusEnd && now - t.lastFocusEnd <= FQ.timer.minutesMs(state.settings, state.settings.longMin + 10) && t.combo >= 1;
    var mult = FQ.game.comboMultiplier(t.combo + 1);
    var combo = isFocus && chained && mult > 1 ? '🔗 Combo ×' + mult : '';

    var who;
    if (!isFocus) {
      who = '<div class="focus-tip">☕ ' + esc(TIPS[tipIndex]) + '</div>';
    } else if (t.status === 'idle') {
      // startFocus() uses the remembered quest if it is still open, else the first open one.
      var next = task && open.indexOf(task) !== -1 ? task : open[0];
      who = open.length
        ? '<div class="focus-task"><span class="dot"></span>' + esc(next.title) + '</div>' + questRow(next) + (open.length > 1 ? questChips(open, next, false) : '')
        : '<div class="focus-tip">Add a quest first, then come back here.</div>';
    } else {
      var others = open.filter(function (x) { return !task || x.id !== task.id; });
      who = '<div class="focus-task"><span class="dot"></span>' + esc(task ? task.title : 'Free focus') + (task && task.done ? ' ✓' : '') + '</div>' +
        questRow(task) + (others.length ? questChips(open, task, true) : '');
    }

    var buttons;
    if (t.status === 'running') buttons = bigBtn('toggle', '❚❚', 'Pause');
    else if (t.status === 'paused') buttons = bigBtn('toggle', '▶', 'Resume', 'primary');
    else buttons = bigBtn('toggle', '▶', isFocus ? 'Start focus' : 'Start break', 'primary', { disabled: isFocus && !open.length });
    if (isFocus && t.status !== 'idle') {
      if (task && !task.done) buttons += bigBtn('finish', '✓', 'Quest done', 'cool', { id: task.id, short: 'Done' });
      buttons += bigBtn('abort', '✕', 'Give up', 'ghost danger');
    }
    if (!isFocus) buttons += bigBtn('skip', '⏭', 'Skip break', 'ghost', { short: 'Skip' });

    var goal = state.settings.dailyGoal;
    var tomatoes = '';
    for (var i = 0; i < Math.max(goal, count); i++) {
      tomatoes += '<svg class="tm ' + (i < count ? (i >= goal ? 'over' : '') : 'off') + '"><use href="#i-tomato"/></svg>';
    }

    return '<div class="focus-bg"></div>' +
      '<div class="focus-top"><button class="btn" data-t="min" title="Minimize (F or Esc)" aria-label="Minimize">⤡<span class="lbl"> Minimize</span></button></div>' +
      '<div class="focus-inner">' +
      '<div class="focus-mode">' + esc(head) + '</div>' +
      '<div class="big-ring"><svg viewBox="0 0 300 300"><circle class="track" cx="150" cy="150" r="' + R + '" fill="none" stroke-width="14"/>' +
      '<circle class="prog" cx="150" cy="150" r="' + R + '" fill="none" stroke-width="14" stroke-linecap="round" stroke-dasharray="' + CIRC + '" stroke-dashoffset="' + CIRC + '"/></svg>' +
      '<div class="center"><div class="time"></div><div class="combo">' + combo + '</div></div></div>' +
      who +
      '<div class="focus-controls">' + buttons + '</div>' +
      '<div class="focus-today" title="Today: ' + count + ' of ' + goal + '">' + tomatoes + '</div>' +
      '<form class="focus-park" data-t="park" autocomplete="off"><input maxlength="200" placeholder="🅿️ Distracting thought? Park it ↵" aria-label="Park a thought"></form>' +
      '</div>';
  }

  function bindFocus(onAction) {
    var el = document.getElementById('focus');
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-t]');
      if (b && !b.disabled) onAction(b.dataset.t, b.dataset.id);
    });
    el.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = e.target.querySelector('input');
      if (input.value.trim()) { onAction('park', input.value); input.value = ''; }
    });
  }

  FQ.timerView = { render: render, bindPill: bindPill, bindFocus: bindFocus, placePill: placePill };
})(globalThis.FQ = globalThis.FQ || {});
