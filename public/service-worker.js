// Nome da cache
const CACHE_NAME = 'receitas-do-que-ha-v4';

// Ficheiros estáticos principais
const ASSETS = [
  '/',
  '/manifest.json',
  '/offline.html',
  '/favicon.ico',
  '/images/receitas-do-que-ha-logo.png',
  '/icons/receitas-do-que-ha-180.png',
  '/icons/receitas-do-que-ha-192.png',
  '/icons/receitas-do-que-ha-512.png',
  '/splash-1125x2436.png',
  '/splash-1170x2532.png',
  '/splash-1242x2688.png',
  '/splash-1284x2778.png',
  '/splash-828x1792.png'
];

// Instalação: guarda ficheiros base
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(ASSETS);
      // A atualização usa a mesma cache e pode assumir as páginas já abertas.
      if (self.registration.active) await self.skipWaiting();
    })
  );
});

// Ativação: limpa caches antigas
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
});

// Fetch handler
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;

  // Ignora APIs externas (Supabase, Google Fonts, etc.)
  if (url.origin !== self.location.origin) return;

  const network = fetch(request);
  event.waitUntil(network.then((response) => {
    const cacheControl = response.headers.get('Cache-Control') || '';
    if (!response.ok || response.status === 206 || /\bno-store\b/i.test(cacheControl)) return;
    const cloned = response.clone();
    return caches.open(CACHE_NAME).then((cache) => cache.put(request, cloned));
  }).catch(() => {
    // Uma falha da rede ou da cache não altera a resposta da navegação.
  }));

  event.respondWith(network.catch(async () => {
    const cached = await caches.match(request);
    if (cached?.ok) return cached;
    if (request.mode === 'navigate') return caches.match('/offline.html');
  }));
});
