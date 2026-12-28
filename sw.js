// Service worker: la app y las librerías quedan en caché para usarla sin internet.
const cacheName = 'lectorQa-v6';
const appShell = [
  './', 'index.html', 'css/styles.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/camera.js', 'js/products.js', 'js/scriptLoader.js', 'js/states.js', 'js/storage.js',
  'js/ui.js', 'js/classifier.js', 'js/analyzeMode.js', 'js/captureMode.js', 'js/datasetExport.js', 'js/batchLog.js', 'js/autoMode.js', 'js/trainer.js', 'js/trainMode.js', 'js/pieceMode.js', 'js/report.js',
  'js/vision/color.js', 'js/vision/segmenter.js', 'js/vision/inspector.js', 'js/vision/calibration.js',
  'lib/tf.min.js', 'lib/teachablemachine-image.min.js', 'lib/jszip.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(appShell)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key !== cacheName).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

// Red primero (para recibir cambios y modelos nuevos), caché si no hay conexión.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') {
        const copy = response.clone();
        caches.open(cacheName).then((cache) => cache.put(event.request, copy));
      }
      return response;
    })
    .catch(() => caches.match(event.request).then((cached) => cached || Response.error())));
});
