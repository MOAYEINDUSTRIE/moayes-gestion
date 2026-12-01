/* ASSOMOAYE — fonctionnement hors ligne.
   Page, manifeste et icônes : réseau d'abord (dernière version publiée), copie locale sans connexion.
   Bibliothèques Firebase et polices : copie locale d'abord, rafraîchie en arrière-plan, pour que l'application
   reste en mode « en ligne » sans connexion et renvoie ensuite les modifications en attente.
   Les données passent par Firebase, jamais par ce cache. */
const CACHE = 'assomoaye-shell-4';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
const LIBS = ['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('assomoaye-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
const garder = (cle, res) => { if (res && (res.ok || res.type === 'opaque')){ const cp = res.clone(); caches.open(CACHE).then(c => c.put(cle, cp)); } return res; };
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === location.origin){
    if (r.mode === 'navigate'){ e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => garder('./index.html', res)).catch(() => caches.match('./index.html'))); return; }
    e.respondWith(fetch(r).then(res => garder(r, res)).catch(() => caches.match(r)));
    return;
  }
  if (LIBS.includes(u.hostname) && !u.pathname.includes('/v0/') ){
    e.respondWith(caches.match(r).then(hit => { const net = fetch(r).then(res => garder(r, res)).catch(() => hit); return hit || net; }));
  }
});
