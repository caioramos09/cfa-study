// Service worker: guarda o app para uso offline. Troque VERSION a cada publicação.
const VERSION = 'estudos-v31'; // app antigo em /legado/
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './js/app.js', './js/db.js', './js/fsrs.js', './js/ingest.js', './js/ai.js', './js/topics.js',
  './vendor/anthropic.mjs', './vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs', './vendor/jszip.min.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
  './vendor/katex/katex.min.js', './vendor/katex/katex.min.css',
  './exemplos/cfa-l2-free-cash-flow.txt',
  './vendor/fonts/schibsted-grotesk-latin-400-normal.woff2', './vendor/fonts/schibsted-grotesk-latin-600-normal.woff2', './vendor/fonts/schibsted-grotesk-latin-800-normal.woff2', './vendor/fonts/schibsted-grotesk-latin-ext-400-normal.woff2', './vendor/fonts/schibsted-grotesk-latin-ext-600-normal.woff2', './vendor/fonts/schibsted-grotesk-latin-ext-800-normal.woff2',
  ...['AMS-Regular', 'Caligraphic-Bold', 'Caligraphic-Regular', 'Fraktur-Bold', 'Fraktur-Regular', 'Main-Bold', 'Main-BoldItalic', 'Main-Italic', 'Main-Regular', 'Math-BoldItalic', 'Math-Italic', 'SansSerif-Bold', 'SansSerif-Italic', 'SansSerif-Regular', 'Script-Regular', 'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular', 'Typewriter-Regular'].map((f) => `./vendor/katex/fonts/KaTeX_${f}.woff2`),
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('estudos-v') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API do Claude passa direto
  // Rede primeiro (pega atualizações), cache como reserva offline.
  // cache: 'no-cache' confere sempre com o servidor (o GitHub Pages deixaria o navegador usar cópias de até 10 min).
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
