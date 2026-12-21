// Comelança offline: mostra a versão guardada na hora e atualiza em segundo plano
// A versão é carimbada na publicação (pages.yml) com um resumo do conteúdo; "dev" só em testes locais
const CACHE = 'lembranca-dev';
const FILES = ['./', 'index.html', 'css/app.css', 'js/rules.js', 'js/art.js', 'js/tornado.js', 'js/data.js', 'js/allergy.js', 'js/recipes.js', 'js/school.js', 'js/config.js', 'js/sync.js', 'js/remind.js', 'js/governanca.js', 'vendor/firebase.js', 'js/app.js', 'js/pwa.js',
  'fonts/fredoka.woff2', 'fonts/nunito.woff2', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/lembranca.svg', 'icons/apple-touch-icon.png'];
// pdf.js, a planilha e o modelo ficam de fora: são guardados na primeira vez que forem usados
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req).then(r => { if (r && r.ok) cache.put(req, r.clone()); return r; }).catch(() => null);
    if (cached) { e.waitUntil(network); return cached; }
    const r = await network;
    return r || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
  }));
});
// Lembrete diário (Web Push enviado pelo conector)
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Lembrança', { body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'lembrete-diario', data: { url: './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ('focus' in c) { try { c.postMessage('openGov'); } catch (err) { /* ok */ } return c.focus(); } }
    return self.clients.openWindow('./?m=gov');
  }));
});
