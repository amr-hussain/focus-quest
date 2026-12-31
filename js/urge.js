// "Ride the wave": ten minutes with your breath until a craving passes.
// Private: it only lives in the saved state, never in the weekly review.
(function (FQ) {
  'use strict';

  var MINUTES = 10;
  var COUNTS_AFTER = 3;   // leaving earlier than this doesn't count as a ride

  function start(state, now) {
    var min = state.settings.devSpeed ? 1000 : 60000;
    state.urge = { startedAt: now, endsAt: now + MINUTES * min, countsAt: now + COUNTS_AFTER * min };
    return state.urge;
  }

  // Ends the ride. Returns what it earned, or null when it was too short.
  function finish(state, today, now) {
    var u = state.urge;
    state.urge = null;
    if (!u || now < u.countsAt) return null;
    var day = FQ.store.ensureDay(state, today);
    day.urges = (day.urges || 0) + 1;
    state.profile.urgesRidden = (state.profile.urgesRidden || 0) + 1;
    return { xp: day.urges <= FQ.game.URGE_XP_PER_DAY ? FQ.game.URGE_XP : 0, total: state.profile.urgesRidden };
  }

  FQ.urge = { MINUTES: MINUTES, start: start, finish: finish };
  if (typeof document === 'undefined') return;

  var LINES = [
    'You don’t have to fight it. Just watch it, like a wave.',
    'Most cravings peak and fade within minutes. This one will too.',
    'Where do you feel it in your body? Just notice it.',
    'Put both feet on the floor. Relax your shoulders.',
    'Nothing has to be decided right now.',
    'Think of the last thing you were proud of finishing.',
    'A glass of water, a walk, or a message to a friend all help.',
    'You have done hard things before. This is one of them.'
  ];

  function render(state, now) {
    var el = document.getElementById('urge');
    var u = state.urge;
    el.hidden = !u;
    if (!u) { el.innerHTML = ''; return; }
    if (!el.firstChild) {
      el.innerHTML = '<div class="urge-in"><div class="breath"></div><div class="sub">Breathe in as it grows, out as it shrinks</div>' +
        '<div class="urge-time"></div><p class="urge-line"></p>' +
        '<div class="focus-controls"><button class="btn primary big" data-u="done"></button></div></div>';
    }
    el.querySelector('.urge-time').textContent = FQ.timer.format(Math.max(0, u.endsAt - now));
    var step = Math.floor(LINES.length * (now - u.startedAt) / (u.endsAt - u.startedAt));
    el.querySelector('.urge-line').textContent = LINES[Math.max(0, Math.min(LINES.length - 1, step))];
    el.querySelector('[data-u]').textContent = now >= u.countsAt ? 'It passed 🏄' : 'Leave';
  }

  FQ.urge.render = render;
})(globalThis.FQ = globalThis.FQ || {});
