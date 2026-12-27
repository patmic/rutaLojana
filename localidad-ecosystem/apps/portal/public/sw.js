// Guarda lo justo para que la app abra rápido y muestre la lista sin señal. No
// toca los paneles, ni guarda pedidos, cuentas o cualquier dato personal.
const VERSION = "v1";
const STATIC = `rl-archivos-${VERSION}`;
const PHOTOS = `rl-fotos-${VERSION}`;
const PAGES = `rl-paginas-${VERSION}`;
const MAX_PHOTOS = 150;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(PAGES)
      .then((c) => c.addAll(["/", "/config.js", "/icono.svg"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  const current = [STATIC, PHOTOS, PAGES];
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("rl-") && !current.includes(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const fromCache = async (name, request, limit) => {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    await cache.put(request, res.clone());
    if (limit) {
      const keys = await cache.keys();
      await Promise.all(
        keys.slice(0, Math.max(0, keys.length - limit)).map((k) => cache.delete(k)),
      );
    }
  }
  return res;
};

const fromNetwork = async (request, key = request) => {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw e;
  }
};

self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  const path = url.pathname;
  if (/^\/(admin|panel|monitoreo)(\/|$)/.test(path) || /^\/assets\/(panel|monitoreo)\//.test(path))
    return;
  if (path.startsWith("/api/media/files/")) {
    e.respondWith(fromCache(PHOTOS, request, MAX_PHOTOS));
  } else if (path === "/api/public/sites" || path === "/config.js") {
    e.respondWith(fromNetwork(request));
  } else if (path.startsWith("/api/")) {
    return;
  } else if (path.includes("/assets/")) {
    // Llevan un código en el nombre: si cambian, cambia la dirección.
    e.respondWith(fromCache(STATIC, request));
  } else if (request.mode === "navigate" && path === "/") {
    e.respondWith(fromNetwork(request, "/"));
  }
});
