/* Service worker : appli disponible hors ligne. Version régénérée à chaque mise à jour. */
const VERSION = 'fiches-orl-1d494a1a61';
const FILES = [
 "./",
 "assets/app.js",
 "assets/fiche.css",
 "assets/search.json",
 "chapitres/ch01.html",
 "chapitres/ch02.html",
 "chapitres/ch03.html",
 "chapitres/ch04.html",
 "chapitres/ch05.html",
 "chapitres/ch06.html",
 "chapitres/ch07.html",
 "chapitres/ch08.html",
 "chapitres/ch09.html",
 "chapitres/ch10.html",
 "chapitres/ch11.html",
 "chapitres/ch12.html",
 "chapitres/ch13.html",
 "chapitres/ch14.html",
 "chapitres/ch15.html",
 "chapitres/ch16.html",
 "chapitres/ch17.html",
 "chapitres/ch18.html",
 "chapitres/ch19.html",
 "chapitres/ch20.html",
 "chapitres/ch21.html",
 "chapitres/ch22.html",
 "chapitres/ch23.html",
 "chapitres/ch24.html",
 "chapitres/ch25.html",
 "icons/icon-180.png",
 "icons/icon-192.png",
 "icons/icon-32.png",
 "icons/icon-512.png",
 "icons/maskable-192.png",
 "icons/maskable-512.png",
 "index.html",
 "manifest.webmanifest"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Réseau d'abord pour les pages (mises à jour visibles), cache en secours ; cache d'abord pour le reste.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const isPage = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isPage) {
    e.respondWith(
      fetch(req).then((r) => {
        const copy = r.clone();
        caches.open(VERSION).then((c) => c.put(req, copy));
        return r;
      }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
    );
  } else {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((r) => r || fetch(req)));
  }
});
