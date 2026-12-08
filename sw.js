// Guarda la app entera en el móvil para que funcione en modo avión.
const CACHE = 'ventanilla-v8';
const FILES = ['./', './index.html', './app.js', './data.js', './guide.js', './fight.js', './three.module.min.js', './world.json', './earth.jpg', './night.jpg',
  './jsm/postprocessing/EffectComposer.js', './jsm/postprocessing/MaskPass.js', './jsm/postprocessing/OutputPass.js', './jsm/postprocessing/Pass.js',
  './jsm/postprocessing/RenderPass.js', './jsm/postprocessing/ShaderPass.js', './jsm/postprocessing/UnrealBloomPass.js',
  './jsm/shaders/CopyShader.js', './jsm/shaders/LuminosityHighPassShader.js', './jsm/shaders/OutputShader.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const url = new URL(r.url), font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (url.origin !== location.origin && !font) return;
  // red primero para la página (así llegan las actualizaciones), caché si no hay conexión
  if (r.mode === 'navigate') { e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', cp)); return res; }).catch(() => caches.match('./index.html'))); return; }
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok || res.type === 'opaque') { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); } return res; })));
});
