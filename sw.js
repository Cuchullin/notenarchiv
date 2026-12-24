// Service Worker: macht die App offline nutzbar.
// Bei Änderungen an index.html o. Ä. VERSION erhöhen, damit iPhones die neue Fassung laden.
const VERSION = "v12";
const SHELL = `harmonium-shell-${VERSION}`;
const DATA = "harmonium-data";
const DATEIEN = ["./", "index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(DATEIEN.map(d => new Request(d, {cache: "reload"})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("harmonium-shell-") && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// data.json: erst Netz (max. 3 s), sonst gespeicherte Fassung. Alles andere: erst Cache.
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // ?login: direkt ans Netz, damit eine abgelaufene Anmeldung (Cloudflare Access) erneuert werden kann
  if (url.searchParams.has("login")) return;

  if (url.pathname.endsWith("/data.json")) {
    e.respondWith((async () => {
      const cache = await caches.open(DATA);
      try {
        const res = await Promise.race([
          fetch(e.request, {cache: "no-store"}),
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 3000))
        ]);
        // Nur echtes JSON speichern – z. B. keine Login-Seite, falls der Zugang geschützt ist und die Sitzung abgelaufen ist
        const istJson = (res.headers.get("content-type") || "").includes("json");
        if (res.ok && !res.redirected && istJson) {
          await cache.put("data.json", res.clone());
          return res;
        }
        throw new Error("keine gültigen Daten");
      } catch {
        const alt = await cache.match("data.json");
        if (alt) {
          const h = new Headers(alt.headers); h.set("X-Aus-Cache", "1");
          return new Response(await alt.blob(), {headers: h});
        }
        return new Response("", {status: 503});
      }
    })());
    return;
  }

  e.respondWith(caches.match(e.request, {ignoreSearch: true})
    .then(hit => hit || fetch(e.request))
    .catch(() => caches.match("index.html")));
});
