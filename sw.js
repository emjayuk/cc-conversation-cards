const CACHE = "talk-deeper-v3";
const ASSETS = [
  "./",
  "./index.html",
  "./instructions.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./js/app.js",
  "./js/questions.js",
  "./fonts/fonts.css",
  "./fonts/dm-sans-latin.woff2",
  "./fonts/dm-sans-latin-ext.woff2",
  "./fonts/dm-sans-italic-latin.woff2",
  "./fonts/dm-sans-italic-latin-ext.woff2",
  "./fonts/playfair-latin.woff2",
  "./fonts/playfair-latin-ext.woff2",
  "./fonts/playfair-italic-latin.woff2",
  "./fonts/playfair-italic-latin-ext.woff2",
  "./icons/favicon-32.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
  "./og.jpg"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(ASSETS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) { return key !== CACHE; }).map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then(function (cached) {
      if (cached) return cached;
      return fetch(event.request).then(function (response) {
        if (response && response.ok && event.request.url.indexOf(self.location.origin) === 0) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
        }
        return response;
      }).catch(function () {
        if (event.request.mode === "navigate") return caches.match("./index.html");
        return caches.match(event.request);
      });
    })
  );
});
