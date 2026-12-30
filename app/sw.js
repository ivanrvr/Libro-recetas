// Guarda la app para abrirla sin conexión. Las recetas se guardan aparte (js/almacen.js).
const CACHE = "libro-v10";
const ARCHIVOS = ["./", "manifest.webmanifest", "css/estilos.css", "fuentes/gabarito.woff2", "iconos/icono-192.png",
  "js/app.js", "js/vistas.js", "js/ajustes.js", "js/datos.js", "js/github.js", "js/almacen.js", "js/logica.js", "js/dom.js", "js/idioma.js", "js/en.js",
  "muse/formato.txt", "muse/1-prueba.txt", "muse/2-tanda.txt", "muse/3-semanal.txt", "muse/4-facebook.txt"];

self.addEventListener("install", e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: "reload" })))).then(() => self.skipWaiting())));

self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("libro-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const guardado = await cache.match(e.request, { ignoreSearch: true });
    const red = fetch(e.request, { cache: "no-cache" }).then(r => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    });
    if (!guardado) return red;
    // Con mala cobertura no se espera más de 3 segundos.
    return Promise.race([red, new Promise(r => setTimeout(r, 3000, guardado))]).catch(() => guardado);
  })());
});
