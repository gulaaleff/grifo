/* Service worker do Grifo: funciona offline e recebe imagens do Compartilhar do Android. */
const VERSAO = 'grifo-v1.1.0';
const ARQUIVOS = [
  './', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest',
  'icons/favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSAO && k !== 'grifo-share' && k !== 'grifo-fontes').map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  /* Imagem vinda do Compartilhar (Web Share Target) */
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const dados = await req.formData();
        const arq = dados.getAll('image').find((f) => f && f.type && f.type.startsWith('image/'));
        if (arq) {
          const cache = await caches.open('grifo-share');
          await cache.put('shared-image', new Response(arq, { headers: { 'content-type': arq.type } }));
        }
      } catch (_) { /* segue para o app, que avisa o usuário */ }
      return Response.redirect(new URL('./?acao=compartilhado', self.registration.scope).href, 303);
    })());
    return;
  }

  if (req.method !== 'GET') return;

  /* Fontes do Google: guarda depois do primeiro uso */
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open('grifo-fontes').then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      try { const r = await fetch(req); c.put(req, r.clone()); return r; } catch (_) { return hit || Response.error(); }
    }));
    return;
  }

  if (url.origin !== self.location.origin) return;

  /* Páginas: rede primeiro, cache se estiver offline */
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => {
      const copia = r.clone();
      caches.open(VERSAO).then((c) => c.put('index.html', copia));
      return r;
    }).catch(() => caches.match('index.html')));
    return;
  }

  /* Demais arquivos: cache primeiro, atualiza em segundo plano */
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const rede = fetch(req).then((r) => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(req, copia)); }
      return r;
    }).catch(() => hit);
    return hit || rede;
  }));
});
