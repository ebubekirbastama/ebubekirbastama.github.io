// Önce ağ, olmazsa önbellek: telefonlarda eski app.js'de takılı kalmayı önler.
const CACHE = 'ebs-prompter-v4';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('ebs-prompter') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/models/')) return;   // büyük model dosyasını SW önbelleğine kopyalama
  e.respondWith(
    fetch(r, { cache: 'no-cache' })
      .then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(r, c)); } return res; })
      .catch(() => caches.match(r).then(m => m || caches.match('./')))
  );
});
