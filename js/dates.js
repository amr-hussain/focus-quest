// Local-calendar day keys ("YYYY-MM-DD") and simple day arithmetic.
(function (FQ) {
  'use strict';

  var DAY_MS = 86400000;

  function pad(n) { return String(n).padStart(2, '0'); }

  function dayKey(d) {
    d = d === undefined ? new Date() : new Date(d);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseKey(key) {
    var p = key.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  function addDays(key, n) {
    var d = parseKey(key);
    d.setDate(d.getDate() + n);
    return dayKey(d);
  }

  // Whole days from a to b (b - a). Rounding absorbs DST 23/25h days.
  function diffDays(a, b) {
    return Math.round((parseKey(b) - parseKey(a)) / DAY_MS);
  }

  // The n day keys ending at `today`, oldest first.
  function lastDays(today, n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) out.push(addDays(today, -i));
    return out;
  }

  // The first day of the week `key` is in. first: 0 = Sunday, 1 = Monday, 6 = Saturday.
  function weekStart(key, first) {
    return addDays(key, -((parseKey(key).getDay() - first + 7) % 7));
  }

  function weekdayShort(key) {
    return parseKey(key).toLocaleDateString(undefined, { weekday: 'short' });
  }

  function prettyDate(key) {
    return parseKey(key).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  }

  FQ.dates = {
    DAY_MS: DAY_MS,
    dayKey: dayKey,
    parseKey: parseKey,
    addDays: addDays,
    diffDays: diffDays,
    lastDays: lastDays,
    weekStart: weekStart,
    weekdayShort: weekdayShort,
    prettyDate: prettyDate
  };
})(globalThis.FQ = globalThis.FQ || {});
