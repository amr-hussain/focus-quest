// Offline support: network first (so edits show up right away), cache as fallback.
// Once installed, the app keeps working even when start.sh's server is not running
// (saves then stay in the browser until the server is back).
var CACHE = 'focus-quest-v3';
var SHELL = [
  './', 'index.html', 'css/styles.css', 'manifest.json',
  'js/dates.js', 'js/store.js', 'js/game.js', 'js/tasks.js', 'js/timer.js',
  'js/projects.js', 'js/review.js', 'js/insights.js', 'js/urge.js', 'js/fx.js', 'js/history.js', 'js/timer-view.js', 'js/app.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'
];

self.addEventListener('install', function (e) {
  // 'reload' skips the browser's own cache, which may still hold the previous version.
  var fresh = SHELL.map(function (url) { return new Request(url, { cache: 'reload' }); });
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(fresh); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    var old = keys.filter(function (k) { return k !== CACHE; });
    return Promise.all(old.map(function (k) { return caches.delete(k); }))
      .then(function () { return self.clients.claim(); })
      .then(function () {
        // After an upgrade, windows still showing the old version load the new one.
        if (old.length) return self.clients.matchAll({ type: 'window' }).then(function (list) {
          list.forEach(function (c) { c.navigate(c.url); });
        });
      });
  }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).pathname.indexOf('/api/') === 0) return; // saves always go to the server
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true });
    })
  );
});
