// App controller: owns the state, turns user actions and timer events into
// rewards, and renders the dashboard.
(function (FQ) {
  'use strict';

  var esc = FQ.fx.esc;
  var $ = function (id) { return document.getElementById(id); };
  var state;
  var today;
  var addEstimate = 2;
  var freshTask = null; // quest whose newest 🍅 should pop on next render
  var view = 'today';   // 'today' | 'bosses' | 'insights'
  var archive = {};     // every recorded day, from the server
  var noteFor = null;   // end time of the 🍅 the note bar asks about
  var NOTE_WITHIN = 10 * 60000;

  function tomato(cls) { return '<svg class="tm ' + (cls || '') + '"><use href="#i-tomato"/></svg>'; }

  function save() { FQ.store.save(state); }
  function commit() { save(); renderAll(); }

  // ==========================================================================
  // Rewards
  // ==========================================================================
  function award(xp, label, quiet) {
    if (!xp) return;
    var before = FQ.game.levelInfo(state.profile.xp).level;
    state.profile.xp = Math.max(0, state.profile.xp + xp);
    var day = FQ.store.ensureDay(state, today);
    day.xp = (day.xp || 0) + xp;
    var after = FQ.game.levelInfo(state.profile.xp);
    if (xp > 0 && !quiet) FQ.fx.xpFloat('+' + xp + ' XP', label);
    if (after.level > before) FQ.fx.levelUp(after);
  }

  function checkBadges(extra) {
    var day = state.days[today] || { tasks: [] };
    var ctx = Object.assign({
      totalPomos: FQ.game.totalPomos(state.dailyTotals),
      todayCount: state.dailyTotals[today] || 0,
      goal: state.settings.dailyGoal,
      combo: state.timer.combo,
      level: FQ.game.levelInfo(state.profile.xp).level,
      streak: state.profile.streak,
      todayTasks: day.tasks,
      dailyTotals: state.dailyTotals,
      today: today,
      parkedTotal: state.profile.parkedTotal || 0,
      bosses: state.profile.bossesBeaten || 0,
      notes: state.profile.notesTotal || 0,
      waves: state.profile.urgesRidden || 0
    }, extra || {});
    FQ.game.evaluateBadges(state.profile, ctx).forEach(FQ.fx.badge);
  }

  function handleFinished(list) {
    list.forEach(function (rec) {
      if (rec.mode === 'focus') focusDone(rec);
      else breakDone();
    });
  }

  function focusDone(rec) {
    var r = FQ.tasks.creditPomodoro(state, rec.taskId, rec.startedAt, rec.endedAt);
    freshTask = rec.taskId;
    var xp = FQ.game.pomodoroXp(rec.combo);
    var mult = FQ.game.comboMultiplier(rec.combo);
    state.profile.bestCombo = Math.max(state.profile.bestCombo || 0, rec.combo);
    award(xp, mult > 1 ? 'Combo ×' + mult : 'Pomodoro');
    FQ.fx.sound('complete');
    FQ.fx.confetti('small');

    FQ.game.recordStreakDay(state.profile, r.dayKey).forEach(function (ev) {
      if (ev.type === 'streakUp') {
        FQ.fx.toast(ev.streak > 1 ? '🔥 <b>' + ev.streak + '-day streak!</b> Keep it burning.' : '🔥 Streak started! Come back tomorrow to grow it.', 'fire');
      }
      if (ev.type === 'freezeEarned') FQ.fx.toast('🧊 You earned a <b>streak freeze</b>. It saves your streak if you miss a day.', 'good');
    });

    var day = state.days[r.dayKey];
    var goal = state.settings.dailyGoal;
    if (!day.goalHit && r.count >= goal) {
      day.goalHit = true;
      award(FQ.game.XP.goal, 'Daily goal!');
      FQ.fx.confetti('huge');
      FQ.fx.toast('🎯 <b>Daily goal crushed!</b> ' + goal + ' pomodoros today.', 'gold');
    } else if (r.count < goal) {
      FQ.fx.toast('🍅 <b>+' + xp + ' XP</b> · ' + (goal - r.count) + ' more to your daily goal.', 'good');
    }

    bossResult(FQ.projects.hit(state, r.task), true);
    askNote(rec, r.task);

    FQ.fx.notify('🍅 Pomodoro done! +' + xp + ' XP', (r.task ? r.task.title + ' · ' : '') + (state.settings.autoBreak ? 'Break time.' : 'Start your break.'));
    checkBadges({ hour: new Date(rec.endedAt).getHours(), combo: rec.combo });
  }

  // ==========================================================================
  // Project bosses
  // ==========================================================================
  function bossResult(res, tell) {
    if (!res) return;
    var p = res.project;
    if (!res.beaten) {
      if (tell && !p.defeatedAt) FQ.fx.toast('⚔️ Hit! <b>' + p.face + ' ' + esc(p.name) + '</b> has ' + FQ.projects.health(p) + ' HP left.', 'good');
      return;
    }
    var xp = FQ.game.bossXp(p.hp);
    state.profile.bossesBeaten = (state.profile.bossesBeaten || 0) + 1;
    award(xp, 'Boss defeated!');
    FQ.fx.sound('level');
    FQ.fx.confetti('huge');
    FQ.fx.modal({
      icon: '🏆',
      title: p.name + ' defeated!',
      body: p.face + ' took <b>' + p.hits + ' 🍅</b> to beat. You earned <b>+' + xp + ' XP</b> and a trophy.',
      actions: [{ label: 'On to the next one ⚔️', value: true, kind: 'primary' }]
    });
    checkBadges();
  }

  function createBoss(e) {
    e.preventDefault();
    var r = FQ.projects.create(state, { name: $('boss-name').value, hp: $('boss-hp').value });
    if (!r.ok) return FQ.fx.toast(r.error, 'warn');
    $('boss-name').value = '';
    FQ.fx.sound('pop');
    FQ.fx.toast(r.project.face + ' <b>' + esc(r.project.name) + '</b> appears! Pick it on a quest to start hitting.', 'fire');
    commit();
  }

  function editBoss(id) {
    var p = FQ.projects.find(state, id);
    FQ.fx.modal({
      icon: p.face,
      title: 'Edit project',
      body: '<form class="settings"><label>Name<input name="name" maxlength="60" value="' + esc(p.name) + '"></label>' +
        (p.defeatedAt ? '' : '<label>Total 🍅 it needs<input type="number" name="hp" min="' + FQ.projects.MIN_HP + '" max="' + FQ.projects.MAX_HP + '" value="' + p.hp + '"></label>') + '</form>',
      noAutofocus: true,
      actions: [
        { label: 'Cancel', value: null, kind: 'ghost' },
        { label: 'Save', value: true, kind: 'primary', handler: function (wrap) {
          var f = wrap.querySelector('form');
          bossResult(FQ.projects.edit(state, id, { name: f.elements.name.value, hp: f.elements.hp ? f.elements.hp.value : undefined }));
          commit();
        } }
      ],
      onOpen: function (wrap) { wrap.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); wrap.querySelector('.btn.primary').click(); }); }
    });
  }

  function retireBoss(id) {
    var p = FQ.projects.find(state, id);
    FQ.fx.confirm('Retire this project?', '<b>' + esc(p.name) + '</b> leaves your list.' + (p.hits ? ' Its 🍅 stay in your insights.' : ''), 'Retire', 'danger').then(function (yes) {
      if (!yes) return;
      FQ.projects.retire(state, id);
      commit();
    });
  }

  // ==========================================================================
  // Session notes
  // ==========================================================================
  function askNote(rec, task) {
    // Not for sessions that ended while the app was closed.
    if (!state.settings.askNote || Date.now() - rec.endedAt > NOTE_WITHIN) return;
    noteFor = rec.endedAt;
    $('note-label').textContent = '📝 ' + (task ? task.title + ': what' : 'What') + ' did you get done?';
    $('note-bar').hidden = false;
    $('note-input').value = '';
    if (!FQ.fx.isModalOpen() && !state.urge && document.activeElement === document.body) $('note-input').focus();
  }

  function closeNote(save) {
    if (save && FQ.tasks.addNote(state, noteFor, $('note-input').value)) {
      FQ.fx.toast('📝 Noted.', 'good');
      checkBadges();
      commit();
    }
    noteFor = null;
    $('note-bar').hidden = true;
    $('note-input').blur();
  }

  // ==========================================================================
  // Ride the wave
  // ==========================================================================
  function startUrge() {
    if (state.urge) return;
    FQ.urge.start(state, Date.now());
    save();
    FQ.urge.render(state, Date.now());
  }

  function endUrge() {
    var r = FQ.urge.finish(state, today, Date.now());
    FQ.urge.render(state, Date.now());
    if (r) {
      award(r.xp, 'Wave ridden');
      FQ.fx.sound('done');
      FQ.fx.toast('🏄 <b>You rode it out.</b> That’s ' + r.total + ' so far. Each one makes the next easier.', 'gold');
      checkBadges();
    }
    commit();
  }

  function breakDone() {
    FQ.fx.sound('break');
    FQ.fx.notify('☕ Break over', 'Ready for the next 🍅?');
    FQ.fx.toast('☕ Break over. Ready for the next 🍅?');
  }

  // ==========================================================================
  // Daily check-in
  // ==========================================================================
  function dailyCheck() {
    var now = FQ.dates.dayKey();
    if (state.profile.lastActiveDate === now) { today = now; return; }
    var first = !state.profile.lastActiveDate;
    var newWeek = !first && FQ.dates.weekStart(state.profile.lastActiveDate, state.settings.weekStart) !== FQ.dates.weekStart(now, state.settings.weekStart);
    today = now;
    if (FQ.store.canPrune()) FQ.store.prune(state, today);
    var events = FQ.game.checkStreak(state.profile, today);
    state.profile.lastActiveDate = today;
    FQ.store.ensureDay(state, today);
    var chest = FQ.game.dailyChest();
    showCheckIn(first, chest, events, { repeats: FQ.tasks.runRepeats(state, today), newWeek: newWeek });
    award(chest, 'Daily chest', true);
    save();
  }

  function showCheckIn(first, chest, events, extra) {
    var p = state.profile;
    var goal = state.settings.dailyGoal;
    var cap = state.settings.taskCap;
    var done = function () { if (!openToday().length) $('add-title').focus(); };

    if (first) {
      FQ.fx.modal({
        icon: '🍅',
        title: 'Welcome to Focus Quest',
        body: '<ol class="steps">' +
          '<li>Pick up to <b>' + cap + ' quests</b> for today and guess how many 🍅 each one takes.</li>' +
          '<li>Hit <b>▶</b> to focus for ' + state.settings.focusMin + ' minutes. Stray thought? Press <b>N</b> and park it.</li>' +
          '<li>Earn <b>XP</b>, level up, unlock badges, and keep your <b>🔥 streak</b> alive with at least one 🍅 a day.</li>' +
          '</ol><div class="checkin-lines"><div>🎁 Your first daily chest: <b>+' + chest + ' XP</b></div></div>',
        actions: [{ label: 'Let’s plan my day 🚀', value: true, kind: 'primary' }]
      }).then(done);
      return;
    }

    var h = new Date().getHours();
    var hello = h < 12 ? 'Good morning!' : h < 18 ? 'Good afternoon!' : 'Good evening!';
    var lines = [];
    events.forEach(function (ev) {
      if (ev.type === 'freezeUsed') lines.push('🧊 A streak freeze saved your <b>' + p.streak + '-day</b> streak.');
      if (ev.type === 'streakLost') lines.push('💔 Your <b>' + ev.lost + '-day</b> streak ended. Today is day 1 of the next one.');
    });
    if (p.streak && !events.some(function (ev) { return ev.type === 'streakLost'; })) {
      lines.push('🔥 <b>' + p.streak + '-day</b> streak. One 🍅 today keeps it alive.');
    }
    var y = FQ.dates.addDays(today, -1);
    var yDay = state.days[y];
    var yCount = state.dailyTotals[y] || 0;
    if (yDay || yCount) {
      var live = yDay ? yDay.tasks.filter(function (t) { return !t.dropped; }) : [];
      var fin = live.filter(function (t) { return t.done; }).length;
      lines.push('📅 Yesterday: <b>' + yCount + ' 🍅</b>' + (live.length ? ', ' + fin + '/' + live.length + ' quests done.' : '.'));
    }
    var carry = FQ.tasks.carryCandidates(state, today);
    if (carry) lines.push('🧳 ' + carry.tasks.length + ' open quest' + (carry.tasks.length > 1 ? 's' : '') + ' from ' + esc(FQ.dates.weekdayShort(carry.dayKey)) + ' waiting below.');
    if (extra.repeats) lines.push('🔁 ' + extra.repeats + ' repeating quest' + (extra.repeats > 1 ? 's' : '') + ' added for today.');
    if (extra.newWeek) lines.push('📝 Last week’s review is ready under Insights.');
    if (state.parking.length) lines.push('🅿️ ' + state.parking.length + ' parked thought' + (state.parking.length > 1 ? 's' : '') + ' to review.');
    lines.push('🎯 Today’s goal: <b>' + goal + ' 🍅</b>.');

    FQ.fx.modal({
      icon: '🎁',
      title: hello,
      body: '<div class="chest-xp">+' + chest + ' XP</div>' + (chest >= 20 ? '<b>Jackpot!</b> ' : '') + 'Daily chest opened.' +
        '<div class="checkin-lines">' + lines.map(function (l) { return '<div>' + l + '</div>'; }).join('') + '</div>',
      actions: [{ label: 'Let’s go! 🚀', value: true, kind: 'primary' }]
    }).then(done);
    if (chest >= 20) setTimeout(function () { FQ.fx.confetti('big'); }, 300);
  }

  // ==========================================================================
  // Timer actions
  // ==========================================================================
  function openToday() {
    return state.days[today] ? FQ.tasks.openTasks(state.days[today]) : [];
  }

  function startFocus(taskId) {
    var t = state.timer;
    var open = openToday();
    var id = taskId || (open.some(function (x) { return x.id === t.taskId; }) ? t.taskId : open[0] && open[0].id);
    if (!id) {
      FQ.fx.toast('Add a quest first. Every 🍅 needs a target.', 'warn');
      t.view = 'mini';
      commit();
      $('add-title').focus();
      return;
    }
    if (t.mode !== 'focus') FQ.timer.skipBreak(t, state.settings);
    if (t.status !== 'idle' && t.taskId !== id) switchToast(id);
    t.taskId = id;
    if (t.status !== 'running') {
      FQ.timer.start(t, state.settings, Date.now());
      FQ.fx.sound('start');
    }
    if (state.settings.focusOpensMax) t.view = 'max';
    FQ.fx.askNotify();
    commit();
  }

  function focusActive() {
    var t = state.timer;
    return t.mode === 'focus' && t.status !== 'idle';
  }

  function switchToast(id) {
    var f = FQ.tasks.findTask(state, id);
    if (f) FQ.fx.toast('⏩ The rest of this 🍅 now counts for <b>' + esc(f.task.title) + '</b>.', 'good');
  }

  // When the quest under a running pomodoro is finished or dropped, the
  // remaining time moves to the next open quest (the focus view lets you pick another).
  function moveTimerOff(id) {
    var t = state.timer;
    if (t.taskId !== id) return;
    if (!focusActive()) { t.taskId = null; return; }
    var next = openToday()[0];
    if (next) {
      t.taskId = next.id;
      FQ.fx.toast('⏩ The rest of this 🍅 now counts for <b>' + esc(next.title) + '</b>. Tap another quest to switch.', 'good');
    } else {
      FQ.fx.toast('All quests done! This 🍅 still counts.', 'gold');
    }
  }

  function giveUp() {
    FQ.fx.confirm('Give up this pomodoro?', 'It won’t count and your combo resets.<br>Tip: park the distraction (N) and keep going instead.', 'Give up', 'danger')
      .then(function (yes) {
        if (!yes) return;
        FQ.timer.abort(state.timer, state.settings);
        FQ.fx.sound('sad');
        commit();
      });
  }

  function timerAction(action, arg) {
    var t = state.timer;
    var now = Date.now();
    switch (action) {
      case 'toggle':
        if (t.status === 'running') FQ.timer.pause(t, now);
        else if (t.mode === 'focus') return startFocus();
        else { FQ.timer.start(t, state.settings, now); FQ.fx.sound('start'); }
        break;
      case 'max': t.view = 'max'; break;
      case 'min': t.view = 'mini'; break;
      case 'skip': FQ.timer.skipBreak(t, state.settings); break;
      case 'task':
        if (focusActive() && t.taskId !== arg) switchToast(arg);
        t.taskId = arg;
        break;
      case 'extend':
        if (FQ.tasks.extendEstimate(state, arg || t.taskId, 1)) FQ.fx.sound('pop');
        break;
      case 'abort': return giveUp();
      case 'finish': return (arg || t.taskId) && toggleDone(arg || t.taskId, true);
      case 'park': return park(arg);
    }
    commit();
  }

  // ==========================================================================
  // Quest actions
  // ==========================================================================
  function toggleDone(id, done) {
    var task = FQ.tasks.setDone(state, id, done);
    if (!task) return;
    if (done) {
      var li = document.querySelector('.quest[data-id="' + id + '"] .check');
      var r = li ? li.getBoundingClientRect() : null;
      award(FQ.game.XP.quest, 'Quest complete!');
      FQ.fx.sound('done');
      FQ.fx.confetti('big', r ? { x: r.left + r.width / 2, y: r.top } : null);
      FQ.fx.toast('🏁 <b>' + esc(task.title) + '</b> conquered!', 'good');
      checkBadges({ finishedTask: task });
      moveTimerOff(id);
    } else {
      award(-FQ.game.XP.quest, null, true);
    }
    commit();
  }

  function dropQuest(id) {
    var f = FQ.tasks.findTask(state, id);
    if (!f) return;
    FQ.fx.confirm('Drop this quest?', '<b>' + esc(f.task.title) + '</b> leaves today’s list.' + (f.task.pomos ? ' Its 🍅 still count.' : ''), 'Drop it', 'danger')
      .then(function (yes) {
        if (!yes) return;
        FQ.tasks.dropTask(state, id);
        moveTimerOff(id);
        commit();
      });
  }

  function addQuest(e) {
    e.preventDefault();
    var input = $('add-title');
    var later = e.submitter && e.submitter.id === 'add-later';
    var wanted = { title: input.value, estimate: addEstimate, projectId: $('add-project').value };
    var r = later ? FQ.tasks.addLater(state, wanted) : FQ.tasks.addTask(state, today, wanted);
    if (!r.ok) {
      FQ.fx.toast(r.error, 'warn');
      input.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 250 });
      return;
    }
    input.value = '';
    FQ.fx.sound('pop');
    commit();
  }

  function startEdit(titleEl, id) {
    var original = titleEl.textContent;
    titleEl.contentEditable = 'true';
    titleEl.focus();
    document.getSelection().selectAllChildren(titleEl);
    function finish(keep) {
      titleEl.removeEventListener('blur', onBlur);
      titleEl.removeEventListener('keydown', onKey);
      titleEl.contentEditable = 'false';
      if (keep && titleEl.textContent.trim() && titleEl.textContent !== original) {
        FQ.tasks.editTask(state, id, { title: titleEl.textContent });
      }
      commit();
    }
    function onBlur() { finish(true); }
    function onKey(e) {
      if (e.key === 'Enter') { e.preventDefault(); titleEl.blur(); }
      if (e.key === 'Escape') { e.stopPropagation(); titleEl.textContent = original; finish(false); }
    }
    titleEl.addEventListener('blur', onBlur);
    titleEl.addEventListener('keydown', onKey);
  }

  function park(text) {
    if (!FQ.tasks.parkThought(state, text)) return;
    FQ.fx.sound('pop');
    FQ.fx.toast('🅿️ Parked. Back to your quest!');
    checkBadges();
    commit();
  }

  // ==========================================================================
  // Rendering
  // ==========================================================================
  function renderAll() {
    renderHeader();
    renderToday();
    renderQuests();
    renderParking();
    renderLater();
    renderBosses();
    if (view === 'insights') FQ.insights.render(archive, state, today);
    FQ.history.renderWeek(state, today);
    FQ.history.renderBadges(state);
    FQ.timerView.render(state, today, Date.now());
  }

  function renderHeader() {
    var info = FQ.game.levelInfo(state.profile.xp);
    var lvl = $('level');
    if (!lvl.firstChild) {
      lvl.innerHTML = '<div class="level-badge" title="Level"></div><div class="level-info">' +
        '<div class="level-title"><span class="ttl"></span><span class="muted"></span></div>' +
        '<div class="bar"><i></i></div></div>';
    }
    lvl.querySelector('.level-badge').textContent = info.level;
    lvl.querySelector('.ttl').textContent = info.icon + ' ' + info.title;
    lvl.querySelector('.muted').textContent = info.into + ' / ' + info.need + ' XP';
    lvl.querySelector('.bar i').style.width = (100 * info.into / info.need) + '%';

    var p = state.profile;
    var status = FQ.game.streakStatus(p, today);
    var n = status === 'none' ? 0 : p.streak;
    var cls = status === 'atRisk' ? 'risk' : n >= 3 ? 'hot' : '';
    var size = 1 + Math.min(n, 30) / 30 * .8;
    var hint = status === 'atRisk' ? 'do 1 🍅 to keep it' : status === 'none' ? 'no streak yet' : 'day streak';
    $('streak').innerHTML =
      '<div class="flame ' + cls + '" title="Best streak: ' + p.bestStreak + ' days">' +
      '<span class="fire" style="font-size:' + size.toFixed(2) + 'em">🔥</span>' + n + ' <small>' + hint + '</small></div>' +
      (p.freezes ? '<span class="freezes" title="Streak freezes: each one saves your streak on a missed day">' + '🧊'.repeat(p.freezes) + '</span>' : '');
  }

  function renderToday() {
    var count = state.dailyTotals[today] || 0;
    var goal = state.settings.dailyGoal;
    var day = state.days[today] || { tasks: [] };
    var live = FQ.tasks.liveTasks(day);
    var R = 62, C = 2 * Math.PI * R;
    var body = $('today-body');
    if (!body.firstChild) {
      body.innerHTML =
        '<div class="ring"><svg viewBox="0 0 150 150"><defs>' +
        '<linearGradient id="ringHot" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5d73"/><stop offset="1" stop-color="#ffb347"/></linearGradient>' +
        '<linearGradient id="ringWin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4ade80"/><stop offset="1" stop-color="#facc15"/></linearGradient></defs>' +
        '<circle class="track" cx="75" cy="75" r="' + R + '" fill="none" stroke-width="13"/>' +
        '<circle class="prog" cx="75" cy="75" r="' + R + '" fill="none" stroke-width="13" stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '"/></svg>' +
        '<div class="ring-center"><div><b></b><span></span></div></div></div>' +
        '<div class="stats"></div><div class="goal-msg"></div>';
    }
    var win = count >= goal;
    var ring = body.querySelector('.ring');
    ring.classList.toggle('complete', win);
    var prog = ring.querySelector('.prog');
    prog.setAttribute('stroke', win ? 'url(#ringWin)' : 'url(#ringHot)');
    prog.style.strokeDashoffset = String(C * (1 - Math.min(1, count / goal)));
    ring.querySelector('b').textContent = count;
    ring.querySelector('span').textContent = 'of ' + goal + ' 🍅';

    var mins = count * state.settings.focusMin;
    var t = state.timer;
    var stats = [
      [mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' : mins + 'm', '⏱ focus time'],
      [(day.xp || 0) + '', '⚡ XP today'],
      [live.filter(function (x) { return x.done; }).length + ' / ' + live.length, '🏁 quests done'],
      [t.combo > 1 ? '×' + FQ.game.comboMultiplier(t.combo) : '–', '🔗 combo now']
    ];
    body.querySelector('.stats').innerHTML = stats.map(function (s) {
      return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>';
    }).join('');
    var msg = body.querySelector('.goal-msg');
    msg.className = 'goal-msg ' + (win ? 'win' : 'go');
    msg.textContent = win
      ? '🏆 Goal crushed! Every extra 🍅 is a bonus.'
      : (goal - count) + ' 🍅 to your daily goal' + (FQ.game.streakStatus(state.profile, today) === 'atRisk' ? ' · 1 keeps your 🔥 alive' : '');
  }

  // <option>s for every project still being fought, plus the current one.
  function projectOptions(current) {
    var list = FQ.projects.active(state);
    var cur = FQ.projects.find(state, current);
    if (cur && list.indexOf(cur) === -1) list = list.concat(cur);
    return '<option value="">No project</option>' + list.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === current ? ' selected' : '') + '>' + p.face + ' ' + esc(p.name) + '</option>';
    }).join('');
  }

  function projectTag(id) {
    var p = FQ.projects.find(state, id);
    return p ? '<small class="ptag">' + p.face + ' ' + esc(p.name) + '</small>' : '';
  }

  function questItem(task) {
    var t = state.timer;
    var active = t.taskId === task.id && t.mode === 'focus' && t.status !== 'idle';
    var running = active && t.status === 'running';
    var n = Math.max(task.estimate, task.pomos);
    var tms = '';
    for (var i = 0; i < n; i++) {
      var cls = i < task.pomos ? (i >= task.estimate ? 'over' : '') : 'off';
      if (task.id === freshTask && i === task.pomos - 1) cls += ' fresh';
      tms += '<button type="button" data-act="est" data-n="' + (i + 1) + '" title="Set estimate to ' + (i + 1) + ' 🍅">' + tomato(cls) + '</button>';
    }
    var over = task.pomos > task.estimate;
    return '<li class="quest' + (task.done ? ' done' : '') + (active ? ' active' : '') + '" style="--c:' + esc(task.color) + '" data-id="' + task.id + '">' +
      '<button class="check" data-act="done" aria-label="' + (task.done ? 'Mark not done' : 'Mark done') + '" title="' + (task.done ? 'Undo' : 'Mark done (+' + FQ.game.XP.quest + ' XP)') + '">' + (task.done ? '✓' : '') + '</button>' +
      '<div class="q-main"><div class="q-title" title="Double-click to rename">' + esc(task.title) + '</div>' +
      '<div class="q-meta"><div class="tomatoes">' + tms + '</div>' +
      '<span class="stepper">' +
      (task.done ? '' : '<button type="button" class="step" data-act="est-dec" title="One 🍅 fewer" aria-label="One pomodoro fewer"' + (task.estimate <= 1 ? ' disabled' : '') + '>−</button>') +
      '<span class="q-count' + (over ? ' over' : '') + '">' + task.pomos + ' / ' + task.estimate + ' 🍅' + (over ? ' · over' : '') + '</span>' +
      (task.done ? '' : '<button type="button" class="step add" data-act="est-inc" title="Plan one more 🍅" aria-label="Plan one more pomodoro"' + (task.estimate >= FQ.tasks.MAX_ESTIMATE ? ' disabled' : '') + '>+1 🍅</button>') +
      '</span>' +
      (state.projects.length && !task.done ? '<select class="q-project" data-project="1" title="Project" aria-label="Project">' + projectOptions(task.projectId) + '</select>' : projectTag(task.projectId)) +
      '</div></div>' +
      '<div class="q-actions">' +
      (task.done ? '' : '<button class="play" data-act="focus" title="' + (running ? 'Pause' : 'Focus on this quest') + '" aria-label="' + (running ? 'Pause' : 'Focus on this quest') + '">' + (running ? '❚❚' : '▶') + '</button>') +
      (task.done || active ? '' : '<button class="icon-btn" data-act="later" title="Move to Later" aria-label="Move to Later">🕓</button>') +
      '<button class="icon-btn" data-act="drop" title="Drop quest" aria-label="Drop quest">✕</button></div></li>';
  }

  function renderQuests() {
    var day = state.days[today] || { tasks: [] };
    var cap = state.settings.taskCap;
    var open = FQ.tasks.openTasks(day);
    $('today-label').textContent = FQ.dates.prettyDate(today);

    var slots = '';
    for (var i = 0; i < cap; i++) {
      slots += '<span class="slot' + (open[i] ? ' used' : '') + '"' + (open[i] ? ' style="--c:' + esc(open[i].color) + '"' : '') + '></span>';
    }
    var free = Math.max(0, cap - open.length);
    $('slots').innerHTML = slots + '<span>' + (free ? free + ' slot' + (free > 1 ? 's' : '') + ' open' : 'all slots full') + '</span>';

    var carry = FQ.tasks.carryCandidates(state, today);
    $('carry').innerHTML = carry
      ? '<div class="carry"><p>🧳 You left ' + carry.tasks.length + ' quest' + (carry.tasks.length > 1 ? 's' : '') + ' open on ' + esc(FQ.dates.weekdayShort(carry.dayKey)) + ': ' +
        carry.tasks.map(function (t) { return esc(t.title); }).join(', ') + '</p>' +
        '<button class="btn cool" data-carry="bring">Bring them over</button><button class="btn ghost" data-carry="drop">Let them go</button></div>'
      : '';

    var live = FQ.tasks.liveTasks(day).slice().sort(function (a, b) { return (a.done - b.done) || (a.createdAt - b.createdAt); });
    $('quest-list').innerHTML = live.length
      ? live.map(questItem).join('')
      : '<li class="empty"><span class="big-emoji">✨</span><b>A fresh day.</b><br>Pick up to ' + cap + ' quests. Fewer quests, deeper focus.</li>';
    freshTask = null;

    var full = open.length >= cap;
    $('add-form').classList.toggle('full', full);
    $('add-title').placeholder = full ? 'All slots full. Finish or drop a quest first.' : 'What will you conquer today?  (A)';
    renderEstimatePicker();
    var sel = $('add-project');
    var chosen = sel.value;
    sel.hidden = !FQ.projects.active(state).length;
    sel.innerHTML = projectOptions(null);
    if (FQ.projects.active(state).some(function (p) { return p.id === chosen; })) sel.value = chosen;
  }

  function dayNames(days) {
    if (days.length === 7) return 'every day';
    return days.map(function (d) { return FQ.dates.weekdayShort(FQ.dates.addDays('2026-01-04', d)); }).join(', '); // a Sunday
  }

  function renderLater() {
    var due = FQ.tasks.dueRepeats(state, today);
    var row = function (kind, x, sub, canAdd) {
      return '<li data-id="' + x.id + '" data-kind="' + kind + '"><span class="txt">' + esc(x.title) + ' ' + projectTag(x.projectId) + '</span>' +
        '<span class="age">' + sub + '</span>' +
        (canAdd ? '<button class="icon-btn" data-later="today" title="Do it today" aria-label="Do it today">⬆</button>' : '') +
        '<button class="icon-btn" data-later="remove" title="Delete" aria-label="Delete">✕</button></li>';
    };
    $('later-count').textContent = state.backlog.length + state.repeats.length;
    $('later-list').innerHTML =
      state.repeats.map(function (r) {
        var isDue = due.indexOf(r) !== -1;
        return row('repeat', r, '🔁 ' + dayNames(r.days) + (isDue ? ' · <b>due today</b>' : ''), isDue);
      }).join('') +
      state.backlog.map(function (x) { return row('later', x, x.estimate + ' 🍅', true); }).join('') ||
      '<li class="park-empty" style="background:none;border:0">Nothing waiting. Ideas for another day go here.</li>';
  }

  function openRepeat() {
    var order = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return (state.settings.weekStart + i) % 7; });
    FQ.fx.modal({
      icon: '🔁',
      title: 'New repeating quest',
      body: '<form class="settings"><label>Quest<input name="title" maxlength="120" placeholder="Read one paper"></label>' +
        '<label>🍅 each time<input type="number" name="estimate" min="1" max="' + FQ.tasks.MAX_ESTIMATE + '" value="1"></label>' +
        (FQ.projects.active(state).length ? '<label>Project<select name="project">' + projectOptions(null) + '</select></label>' : '') +
        '<fieldset><legend>On</legend>' + order.map(function (d) {
          return '<label class="tog"><input type="checkbox" name="day" value="' + d + '">' + dayNames([d]) + '</label>';
        }).join('') + '</fieldset></form>',
      noAutofocus: true,
      actions: [
        { label: 'Cancel', value: null, kind: 'ghost' },
        { label: 'Add', value: true, kind: 'primary', handler: function (wrap) {
          var f = wrap.querySelector('form').elements;
          var days = Array.prototype.filter.call(wrap.querySelectorAll('[name=day]'), function (b) { return b.checked; }).map(function (b) { return +b.value; });
          var r = FQ.tasks.addRepeat(state, { title: f.title.value, estimate: f.estimate.value, projectId: f.project && f.project.value, days: days });
          if (!r.ok) { FQ.fx.toast(r.error, 'warn'); return false; }
          FQ.tasks.runRepeats(state, today);
          FQ.fx.sound('pop');
          commit();
        } }
      ],
      onOpen: function (wrap) {
        wrap.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); wrap.querySelector('.btn.primary').click(); });
        wrap.querySelector('[name=title]').focus();
      }
    });
  }

  function renderBosses() {
    var fighting = FQ.projects.active(state);
    var beaten = state.projects.filter(function (p) { return p.defeatedAt && !p.retired; });
    $('boss-list').innerHTML = fighting.map(function (p) {
      var hp = FQ.projects.health(p);
      return '<li class="boss" style="--c:' + esc(p.color) + '" data-id="' + p.id + '"><span class="face">' + p.face + '</span><div class="q-main">' +
        '<div class="q-title">' + esc(p.name) + '</div><div class="hp"><i style="width:' + (100 * hp / p.hp) + '%"></i></div>' +
        '<div class="sub"><b>' + hp + '</b> of ' + p.hp + ' HP left · ' + p.hits + ' 🍅 landed</div></div>' +
        '<button class="icon-btn" data-boss="edit" title="Edit" aria-label="Edit project">✎</button>' +
        '<button class="icon-btn" data-boss="retire" title="Retire" aria-label="Retire project">✕</button></li>';
    }).join('') || '<li class="empty"><span class="big-emoji">🐉</span><b>No bosses yet.</b><br>Turn a paper or a course into one. Every 🍅 on its quests is a hit.</li>';
    $('trophies').hidden = !beaten.length;
    $('trophy-list').innerHTML = beaten.map(function (p) {
      return '<div class="badge earned" title="' + p.hits + ' 🍅"><span class="ic">🏆</span><span class="nm">' + p.face + ' ' + esc(p.name) + '</span></div>';
    }).join('');
  }

  // ==========================================================================
  // Views and the weekly review
  // ==========================================================================
  function setView(next) {
    view = next;
    ['today', 'bosses', 'insights'].forEach(function (v) {
      $('view-' + v).hidden = v !== view;
      document.querySelector('[data-view="' + v + '"]').setAttribute('aria-pressed', v === view);
    });
    if (state.timer.view === 'max') timerAction('min');
    scrollTo(0, 0);
    if (view === 'insights') {
      FQ.insights.render(archive, state, today);
      refreshArchive();
    }
  }

  function refreshArchive() {
    return FQ.store.loadHistory().then(function (days) {
      archive = days;
      if (view === 'insights') FQ.insights.render(archive, state, today);
    });
  }

  function openReview(start) {
    var thisWeek = FQ.dates.weekStart(today, state.settings.weekStart);
    var w = FQ.review.week(FQ.insights.merge(archive, state.days), state, start);
    var text = FQ.review.markdown(w, state.settings.focusMin);
    FQ.fx.modal({
      title: '📝 Weekly review',
      wide: true,
      body: '<p class="data-note">Ready for Obsidian or your supervisor. Parked thoughts, streaks and waves are never included.</p>' +
        '<div class="review-nav"><button class="btn small" data-week="-7">← Earlier</button><button class="btn small" data-week="7"' + (start >= thisWeek ? ' disabled' : '') + '>Later →</button></div>' +
        '<pre class="review-text" tabindex="0">' + esc(text) + '</pre>',
      noAutofocus: true,
      actions: [
        { label: 'Close', value: null, kind: 'ghost' },
        { label: 'Copy', value: true, kind: '', handler: function () {
          navigator.clipboard.writeText(text).then(function () { FQ.fx.toast('📋 Copied.', 'good'); }, function () { FQ.fx.toast('Could not copy. Use Download instead.', 'warn'); });
          return false;
        } },
        { label: 'Download .md', value: true, kind: 'primary', handler: function () { download(text, 'text/markdown', 'week-' + start + '.md'); } }
      ],
      onOpen: function (wrap) {
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-week]');
          if (!b) return;
          FQ.fx.closeModal(null);
          openReview(FQ.dates.addDays(start, +b.dataset.week));
        });
      }
    });
  }

  function renderEstimatePicker() {
    var html = '';
    for (var i = 1; i <= FQ.tasks.PICKER_MAX; i++) {
      html += '<button type="button" data-n="' + i + '" title="' + i + ' 🍅" aria-pressed="' + (i === addEstimate) + '">' + tomato(i <= addEstimate ? '' : 'off') + '</button>';
    }
    $('add-estimate').innerHTML = html;
    var mins = addEstimate * state.settings.focusMin;
    $('add-estimate-label').textContent = '≈ ' + addEstimate + ' 🍅 · ' + (mins >= 60 ? (mins / 60).toFixed(mins % 60 ? 1 : 0) + ' h' : mins + ' min');
  }

  function ago(ts) {
    var m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + 'm ago';
    var h = Math.floor(m / 60);
    return h < 24 ? h + 'h ago' : Math.floor(h / 24) + 'd ago';
  }

  function renderParking() {
    $('park-count').textContent = state.parking.length;
    $('park-list').innerHTML = state.parking.length
      ? state.parking.map(function (p) {
        return '<li data-id="' + p.id + '"><span class="txt">' + esc(p.text) + '</span><span class="age">' + ago(p.createdAt) + '</span>' +
          '<button class="icon-btn" data-park="later" title="Keep it for later" aria-label="Move to Later">🕓</button>' +
          '<button class="icon-btn" data-park="promote" title="Make it one of today’s quests" aria-label="Make it a quest">⬆</button>' +
          '<button class="icon-btn" data-park="remove" title="Discard" aria-label="Discard">✕</button></li>';
      }).join('')
      : '<li class="park-empty" style="background:none;border:0">Mind clear. Nothing parked.</li>';
  }

  // ==========================================================================
  // Settings & data
  // ==========================================================================
  function applySettings() {
    var s = state.settings;
    document.documentElement.dataset.theme = s.theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = s.theme === 'light' ? '#f4f0ff' : '#140f2e';
    FQ.fx.soundOn = s.sound;
    FQ.fx.notifyOn = s.notify;
  }

  var NUMBERS = {
    focusMin: [1, 120], shortMin: [1, 60], longMin: [1, 90], longEvery: [2, 10], dailyGoal: [1, 30], taskCap: [1, 5]
  };
  var TOGGLES = ['autoBreak', 'focusOpensMax', 'askNote', 'sound', 'notify', 'devSpeed'];

  function openSettings() {
    var s = state.settings;
    var num = function (name, label) {
      var r = NUMBERS[name];
      return '<label>' + label + '<input type="number" name="' + name + '" min="' + r[0] + '" max="' + r[1] + '" value="' + s[name] + '"></label>';
    };
    var tog = function (name, label) {
      return '<label class="tog"><input type="checkbox" name="' + name + '"' + (s[name] ? ' checked' : '') + '>' + label + '</label>';
    };
    var body = '<form class="settings">' +
      '<fieldset><legend>⏱ Timer (minutes)</legend>' + num('focusMin', 'Focus') + num('shortMin', 'Short break') + num('longMin', 'Long break') + num('longEvery', 'Long break every … 🍅') + '</fieldset>' +
      '<fieldset><legend>🎯 Daily</legend>' + num('dailyGoal', 'Daily goal (🍅)') + num('taskCap', 'Max open quests (1–5)') + '</fieldset>' +
      '<fieldset><legend>✨ Experience</legend>' + tog('autoBreak', 'Start breaks automatically') + tog('focusOpensMax', 'Go full-screen when focusing') +
      tog('askNote', 'Ask for a note after each 🍅') + tog('sound', 'Sounds') + tog('notify', 'Desktop notifications') + tog('devSpeed', 'Dev speed (1 min = 1 s)') +
      '<label>Theme<select name="theme"><option value="dark">Dark</option><option value="light">Light</option></select></label>' +
      '<label>Week starts on<select name="weekStart"><option value="6">Saturday</option><option value="0">Sunday</option><option value="1">Monday</option></select></label></fieldset>' +
      '<fieldset><legend>💾 Your data</legend><p class="data-note">Saved automatically to your disk (with daily backups) while the local server runs. <code>focus-quest status</code> or <code>./start.sh status</code> shows the folder. Every day is kept in <code>history.json</code> there. Export is optional.</p><div class="data-row">' +
      '<button type="button" class="btn" data-x="export">⬇ Export backup</button>' +
      '<button type="button" class="btn" data-x="import">⬆ Import backup</button>' +
      '<button type="button" class="btn ghost danger" data-x="reset">Reset everything</button></div></fieldset></form>';

    FQ.fx.modal({
      title: '⚙️ Settings',
      body: body,
      wide: true,
      noAutofocus: true,
      actions: [
        { label: 'Cancel', value: false, kind: 'ghost' },
        { label: 'Save', value: true, kind: 'primary', handler: function (wrap) { readSettings(wrap.querySelector('form')); } }
      ],
      onOpen: function (wrap) {
        var form = wrap.querySelector('form');
        form.theme.value = s.theme;
        form.weekStart.value = String(s.weekStart);
        form.addEventListener('submit', function (e) { e.preventDefault(); readSettings(form); FQ.fx.closeModal(true); });
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-x]');
          if (!b) return;
          if (b.dataset.x === 'export') exportData();
          if (b.dataset.x === 'import') { FQ.fx.closeModal(false); $('import-file').click(); }
          if (b.dataset.x === 'reset') { FQ.fx.closeModal(false); resetAll(); }
        });
      }
    });
  }

  function readSettings(form) {
    var s = state.settings;
    Object.keys(NUMBERS).forEach(function (k) {
      var v = parseInt(form[k].value, 10);
      if (!isNaN(v)) s[k] = Math.max(NUMBERS[k][0], Math.min(NUMBERS[k][1], v));
    });
    TOGGLES.forEach(function (k) { s[k] = form[k].checked; });
    s.theme = form.theme.value;
    s.weekStart = +form.weekStart.value;
    FQ.timer.refreshIdle(state.timer, s);
    applySettings();
    commit();
    FQ.timerView.render(state, today, Date.now(), true);
    FQ.fx.toast('⚙️ Settings saved.');
  }

  function exportData() {
    download(FQ.store.exportJson(state), 'application/json', 'focus-quest-backup-' + today + '.json');
    FQ.fx.toast('💾 Backup downloaded.', 'good');
  }

  function download(text, type, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function importData(file) {
    file.text().then(function (text) {
      var next;
      try { next = FQ.store.importJson(text); } catch (e) { FQ.fx.toast(esc(e.message), 'warn'); return; }
      FQ.fx.confirm('Replace your progress?', 'Your current data will be replaced by this backup (level ' +
        FQ.game.levelInfo(next.profile.xp).level + ', ' + FQ.game.totalPomos(next.dailyTotals) + ' 🍅 in total).', 'Replace')
        .then(function (yes) {
          if (!yes) return;
          loadState(next);
          FQ.fx.toast('✅ Backup restored.', 'good');
        });
    });
  }

  function resetAll() {
    FQ.fx.confirm('Reset everything?', 'This deletes all quests, projects, history, XP, streaks and badges. Export a backup first if you might want them back.', 'Delete everything', 'danger')
      .then(function (yes) {
        if (!yes) return;
        FQ.store.clearHistory().then(function () {
          archive = {};
          loadState(FQ.store.defaultState());
        });
      });
  }

  function loadState(next) {
    state = next;
    state.timer = FQ.timer.normalize(state.timer, state.settings);
    if (state.timer.status === 'idle') state.timer.view = 'mini';
    today = FQ.dates.dayKey();
    applySettings();
    dailyCheck();
    commit();
    FQ.timerView.render(state, today, Date.now(), true);
  }

  // ==========================================================================
  // Events
  // ==========================================================================
  function bind() {
    $('add-form').addEventListener('submit', addQuest);
    $('add-estimate').addEventListener('click', function (e) {
      var b = e.target.closest('[data-n]');
      if (!b) return;
      addEstimate = +b.dataset.n;
      renderEstimatePicker();
    });

    $('quest-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      var li = e.target.closest('.quest');
      if (!b || !li) return;
      var id = li.dataset.id;
      var f = FQ.tasks.findTask(state, id);
      if (!f) return;
      var t = state.timer;
      switch (b.dataset.act) {
        case 'done': toggleDone(id, !f.task.done); break;
        case 'drop': dropQuest(id); break;
        case 'later':
          FQ.tasks.taskToLater(state, id);
          moveTimerOff(id);
          FQ.fx.toast('🕓 Moved to Later.');
          commit();
          break;
        case 'est':
          if (f.task.done) return;
          FQ.tasks.editTask(state, id, { estimate: +b.dataset.n });
          commit();
          break;
        case 'est-inc':
        case 'est-dec':
          if (FQ.tasks.extendEstimate(state, id, b.dataset.act === 'est-inc' ? 1 : -1)) FQ.fx.sound('pop');
          commit();
          break;
        case 'focus':
          if (t.taskId === id && t.mode === 'focus' && t.status === 'running') timerAction('toggle');
          else startFocus(id);
          break;
      }
    });
    $('quest-list').addEventListener('change', function (e) {
      if (!e.target.dataset.project) return;
      bossResult(FQ.projects.assign(state, e.target.closest('.quest').dataset.id, e.target.value));
      commit();
    });
    $('quest-list').addEventListener('dblclick', function (e) {
      var title = e.target.closest('.q-title');
      var li = e.target.closest('.quest');
      if (title && li && !li.classList.contains('done')) startEdit(title, li.dataset.id);
    });

    $('carry').addEventListener('click', function (e) {
      var b = e.target.closest('[data-carry]');
      if (!b) return;
      var bring = b.dataset.carry === 'bring';
      var moved = FQ.tasks.carryOver(state, today, bring);
      if (bring) FQ.fx.toast('🧳 ' + moved + ' quest' + (moved === 1 ? '' : 's') + ' carried over.' + (moved ? '' : ' No free slots.'), moved ? 'good' : 'warn');
      commit();
    });

    $('park-form').addEventListener('submit', function (e) {
      e.preventDefault();
      park($('park-input').value);
      $('park-input').value = '';
    });
    $('park-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-park]');
      var li = e.target.closest('li[data-id]');
      if (!b || !li) return;
      if (b.dataset.park === 'remove') FQ.tasks.removeThought(state, li.dataset.id);
      else if (b.dataset.park === 'later') {
        FQ.tasks.addLater(state, { title: li.querySelector('.txt').textContent });
        FQ.tasks.removeThought(state, li.dataset.id);
      }
      else {
        var r = FQ.tasks.promoteThought(state, today, li.dataset.id);
        if (!r.ok) return FQ.fx.toast(r.error, 'warn');
        FQ.fx.sound('pop');
      }
      commit();
    });

    $('later-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-later]');
      var li = e.target.closest('li[data-id]');
      if (!b || !li) return;
      var id = li.dataset.id, repeat = li.dataset.kind === 'repeat';
      if (b.dataset.later === 'remove') (repeat ? FQ.tasks.removeRepeat : FQ.tasks.removeLater)(state, id);
      else {
        var r = (repeat ? FQ.tasks.repeatToToday : FQ.tasks.laterToToday)(state, today, id);
        if (!r.ok) return FQ.fx.toast(r.error, 'warn');
        FQ.fx.sound('pop');
      }
      commit();
    });
    $('btn-repeat').addEventListener('click', openRepeat);

    $('nav').addEventListener('click', function (e) {
      var b = e.target.closest('[data-view]');
      if (b) setView(b.dataset.view);
    });
    $('boss-form').addEventListener('submit', createBoss);
    $('boss-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-boss]');
      if (b) (b.dataset.boss === 'edit' ? editBoss : retireBoss)(b.closest('[data-id]').dataset.id);
    });

    $('in-search').addEventListener('input', function () { FQ.insights.resetList(); FQ.insights.renderList(archive, state); });
    $('in-list').addEventListener('click', function (e) {
      if (!e.target.closest('[data-more]')) return;
      FQ.insights.showMore();
      FQ.insights.renderList(archive, state);
    });
    $('btn-review').addEventListener('click', function () {
      // Early in the week the finished week is the interesting one.
      var start = FQ.dates.weekStart(today, state.settings.weekStart);
      openReview(FQ.dates.diffDays(start, today) < 2 ? FQ.dates.addDays(start, -7) : start);
    });
    FQ.insights.bindTips();

    $('note-bar').addEventListener('submit', function (e) { e.preventDefault(); closeNote(true); });
    $('note-skip').addEventListener('click', function () { closeNote(false); });
    $('note-input').addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); closeNote(false); }
    });

    $('btn-urge').addEventListener('click', startUrge);
    $('urge').addEventListener('click', function (e) { if (e.target.closest('[data-u]')) endUrge(); });

    $('btn-settings').addEventListener('click', openSettings);
    $('import-file').addEventListener('change', function (e) {
      if (e.target.files[0]) importData(e.target.files[0]);
      e.target.value = '';
    });

    FQ.timerView.bindPill(timerAction, function (pos) { state.ui.pill = pos; save(); FQ.timerView.placePill(state); });
    FQ.timerView.bindFocus(timerAction);

    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
      if (e.key === 'Escape') {
        if (FQ.fx.isModalOpen()) return FQ.fx.closeModal(null);
        if (state.urge) return endUrge();
        if (typing) return e.target.blur();
        if (state.timer.view === 'max') timerAction('min');
        return;
      }
      if (typing || FQ.fx.isModalOpen() || state.urge) return;
      switch (e.key.toLowerCase()) {
        case ' ':
          e.preventDefault();
          if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
          timerAction('toggle');
          break;
        case 'f': timerAction(state.timer.view === 'max' ? 'min' : 'max'); break;
        case 'n':
          e.preventDefault();
          if (state.timer.view !== 'max' && view !== 'today') setView('today');
          (state.timer.view === 'max' ? document.querySelector('.focus-park input') : $('park-input')).focus();
          break;
        case 'a':
          e.preventDefault();
          if (state.timer.view === 'max') timerAction('min');
          if (view !== 'today') setView('today');
          $('add-title').focus();
          break;
        case 'u': startUrge(); break;
        case '1': setView('today'); break;
        case '2': setView('bosses'); break;
        case '3': setView('insights'); break;
        case ',': openSettings(); break;
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) FQ.store.flush();
      tick();
    });
    addEventListener('pagehide', FQ.store.flush);
    addEventListener('resize', function () { FQ.timerView.placePill(state); });
  }

  function tick() {
    var now = Date.now();
    if (FQ.dates.dayKey(now) !== today) { dailyCheck(); commit(); }
    var finished = FQ.timer.advance(state.timer, state.settings, now);
    if (finished.length) { handleFinished(finished); commit(); }
    if (state.urge && now >= state.urge.endsAt) endUrge();
    if (noteFor && now - noteFor > NOTE_WITHIN && document.activeElement !== $('note-input')) closeNote(false);
    FQ.urge.render(state, now);
    FQ.timerView.render(state, today, now);
  }

  function renderSync(status) {
    var chip = $('sync');
    chip.hidden = status !== 'offline';
  }

  function init() {
    FQ.store.onStatus(renderSync);
    FQ.store.loadAsync().then(start);
  }

  function start(loaded) {
    state = loaded;
    state.timer = FQ.timer.normalize(state.timer, state.settings);
    if (state.timer.status === 'idle') state.timer.view = 'mini';
    today = FQ.dates.dayKey();
    applySettings();
    bind();
    renderAll();
    // Sessions that ended while the app was closed count first, so yesterday's
    // pomodoro can still save the streak before today's check-in runs.
    var finished = FQ.timer.advance(state.timer, state.settings, Date.now());
    if (finished.length) handleFinished(finished);
    dailyCheck();
    commit();
    refreshArchive();
    setInterval(tick, 500);
    setInterval(FQ.store.retryIfOffline, 15000);
    renderSync(FQ.store.syncStatus());
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').then(function (r) { return r.update(); }).catch(function () { /* offline cache is optional */ });
    }
  }

  // Exposed for debugging from DevTools: FQ.app.state()
  FQ.app = {
    state: function () { return state; },
    commit: commit,
    reload: function () { return FQ.store.loadAsync().then(loadState); }
  };

  document.addEventListener('DOMContentLoaded', init);
})(globalThis.FQ = globalThis.FQ || {});
