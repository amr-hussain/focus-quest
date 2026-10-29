// Offline support: network first (so edits show up right away), cache as fallback.
// Once installed, the app keeps working even when start.sh's server is not running
// (saves then stay in the browser until the server is back).
var CACHE = 'focus-quest-v2';
var SHELL = [
  './', 'index.html', 'css/styles.css', 'manifest.json',
  'js/dates.js', 'js/store.js', 'js/game.js', 'js/tasks.js', 'js/timer.js',
  'js/fx.js', 'js/history.js', 'js/timer-view.js', 'js/app.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).pathname.indexOf('/api/') === 0) return; // saves always go to the server
  e.respondWith(
    fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true });
    })
  );
});
