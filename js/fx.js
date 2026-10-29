// Feedback effects: sounds, confetti, toasts, XP floaters, modals, notifications.
(function (FQ) {
  'use strict';

  var fx = { soundOn: true, notifyOn: true };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  fx.esc = esc;

  // ---- Sounds (synthesized, no audio files) --------------------------------
  var audio = null;
  var TUNES = {
    start: [[440, .08], [660, .12]],
    pop: [[880, .06]],
    complete: [[523.25, .12], [659.25, .12], [783.99, .12], [1046.5, .3]],
    done: [[659.25, .09], [880, .09], [1174.66, .25]],
    break: [[783.99, .14], [659.25, .14], [523.25, .3]],
    level: [[523.25, .08], [659.25, .08], [783.99, .08], [1046.5, .08], [1318.5, .08], [1568, .4]],
    badge: [[987.77, .1], [1318.5, .35]],
    sad: [[392, .15], [349.23, .3]]
  };

  fx.sound = function (name) {
    if (!fx.soundOn || !TUNES[name]) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      var t = audio.currentTime + .02;
      TUNES[name].forEach(function (note) {
        var osc = audio.createOscillator();
        var gain = audio.createGain();
        osc.type = 'triangle';
        osc.frequency.value = note[0];
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(.18, t + .015);
        gain.gain.exponentialRampToValueAtTime(.001, t + note[1] + .25);
        osc.connect(gain).connect(audio.destination);
        osc.start(t);
        osc.stop(t + note[1] + .3);
        t += note[1];
      });
    } catch (e) { /* audio is optional */ }
  };

  // ---- Confetti --------------------------------------------------------------
  var COLORS = ['#ff5d73', '#ffb347', '#4ade80', '#38bdf8', '#a78bfa', '#f472b6', '#facc15'];
  var parts = [];
  var running = false;
  var canvas, cx;

  function resize() {
    var dpr = window.devicePixelRatio || 1;
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // power: 'small' | 'big' | 'huge'
  fx.confetti = function (power, origin) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    canvas = canvas || document.getElementById('confetti');
    if (!canvas) return;
    if (!cx) { cx = canvas.getContext('2d'); addEventListener('resize', resize); }
    resize();
    var n = power === 'huge' ? 260 : power === 'big' ? 160 : 70;
    var ox = origin ? origin.x : innerWidth / 2;
    var oy = origin ? origin.y : innerHeight * .45;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var v = (power === 'small' ? 4 : 7) + Math.random() * (power === 'huge' ? 12 : 8);
      parts.push({
        x: ox, y: oy,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6,
        w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
        r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3,
        c: COLORS[i % COLORS.length], life: 0,
        shape: Math.random() < .3 ? 'circle' : 'rect'
      });
    }
    if (!running) { running = true; requestAnimationFrame(step); }
  };

  function step() {
    cx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter(function (p) { return p.life < 220 && p.y < innerHeight + 40; });
    parts.forEach(function (p) {
      p.life++;
      p.vy += .25;
      p.vx *= .985;
      p.vy *= .985;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      cx.save();
      cx.globalAlpha = Math.max(0, 1 - p.life / 220);
      cx.translate(p.x, p.y);
      cx.rotate(p.r);
      cx.fillStyle = p.c;
      if (p.shape === 'circle') { cx.beginPath(); cx.arc(0, 0, p.w / 2, 0, Math.PI * 2); cx.fill(); }
      else cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.life / 8)));
      cx.restore();
    });
    if (parts.length) requestAnimationFrame(step);
    else { running = false; cx.clearRect(0, 0, innerWidth, innerHeight); }
  }

  // ---- Toasts & XP floaters ------------------------------------------------
  fx.toast = function (html, kind) {
    var box = document.getElementById('toasts');
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.innerHTML = html;
    box.appendChild(el);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { el.remove(); }, 300);
    }, 3800);
  };

  fx.xpFloat = function (text, label) {
    var anchor = document.querySelector('.level-badge');
    var r = anchor ? anchor.getBoundingClientRect() : { left: innerWidth / 2, top: 80, width: 0 };
    var el = document.createElement('div');
    el.className = 'xp-float';
    el.innerHTML = esc(text) + (label ? '<small>' + esc(label) + '</small>' : '');
    el.style.left = (r.left + r.width + 8) + 'px';
    el.style.top = (r.top + 6) + 'px';
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1500);
    var lvl = document.getElementById('level');
    if (lvl) {
      lvl.classList.remove('pulse');
      void lvl.offsetWidth;
      lvl.classList.add('pulse');
    }
  };

  // ---- Modals (queued so they never stack) --------------------------------
  var queue = [];
  var open = null;

  // opts: { icon, title, body (html), actions: [{ label, value, kind }], wide, onOpen(el) }
  fx.modal = function (opts) {
    return new Promise(function (resolve) {
      queue.push({ opts: opts, resolve: resolve });
      if (!open) next();
    });
  };

  fx.isModalOpen = function () { return !!open; };

  fx.closeModal = function (value) {
    if (!open) return;
    var cur = open;
    open = null;
    cur.el.remove();
    cur.resolve(value === undefined ? null : value);
    next();
  };

  function next() {
    var item = queue.shift();
    if (!item) return;
    var o = item.opts;
    var wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    var actions = (o.actions || [{ label: 'Nice!', value: true, kind: 'primary' }]).map(function (a, i) {
      return '<button class="btn ' + (a.kind || '') + '" data-i="' + i + '">' + esc(a.label) + '</button>';
    }).join('');
    wrap.innerHTML =
      '<div class="modal' + (o.wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' +
      (o.icon ? '<div class="m-icon">' + o.icon + '</div>' : '') +
      (o.title ? '<h3>' + esc(o.title) + '</h3>' : '') +
      '<div class="m-body">' + (o.body || '') + '</div>' +
      '<div class="m-actions">' + actions + '</div></div>';
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap && !o.sticky) return fx.closeModal(null);
      var b = e.target.closest('[data-i]');
      if (!b) return;
      var a = o.actions ? o.actions[+b.dataset.i] : { value: true };
      if (a.handler) { if (a.handler(wrap) === false) return; }
      fx.closeModal(a.value);
    });
    document.getElementById('modal-root').appendChild(wrap);
    open = { el: wrap, resolve: item.resolve, opts: o };
    if (o.onOpen) o.onOpen(wrap);
    var primary = wrap.querySelector('.btn.primary') || wrap.querySelector('.btn');
    if (primary && !o.noAutofocus) primary.focus();
  }

  fx.confirm = function (title, body, yes, kind) {
    return fx.modal({
      icon: '🤔', title: title, body: body,
      actions: [{ label: 'Cancel', value: false, kind: 'ghost' }, { label: yes || 'Yes', value: true, kind: kind || 'primary' }]
    });
  };

  fx.levelUp = function (info) {
    fx.sound('level');
    fx.confetti('huge');
    return fx.modal({
      icon: info.icon,
      title: 'Level ' + info.level + '!',
      body: 'You are now a <b>' + esc(info.title) + '</b>.<br>Keep the tomatoes coming.',
      actions: [{ label: 'Let’s go! 🚀', value: true, kind: 'primary' }]
    });
  };

  fx.badge = function (b) {
    fx.sound('badge');
    fx.confetti('big');
    fx.toast('<span style="font-size:1.4rem">' + b.icon + '</span> Badge unlocked: <b>' + esc(b.name) + '</b><br><small>' + esc(b.desc) + '</small>', 'gold');
  };

  // ---- Desktop notifications -----------------------------------------------
  fx.askNotify = function () {
    try {
      if (fx.notifyOn && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    } catch (e) { /* ignore */ }
  };

  fx.notify = function (title, body) {
    try {
      if (!fx.notifyOn || !('Notification' in window) || Notification.permission !== 'granted') return;
      if (!document.hidden) return;
      var n = new Notification(title, { body: body, icon: 'icons/icon-192.png', tag: 'focus-quest' });
      n.onclick = function () { window.focus(); n.close(); };
    } catch (e) { /* ignore */ }
  };

  FQ.fx = fx;
})(globalThis.FQ = globalThis.FQ || {});
