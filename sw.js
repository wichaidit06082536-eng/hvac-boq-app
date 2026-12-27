const cache = "hvac-boq-v4-2";
const files = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "export.js",
  "calc.js",
  "icon.svg",
  "pipes.svg",
  "manifest.webmanifest",
  "vendor/400.woff2",
  "vendor/600.woff2",
  "vendor/lucide.min.js",
  "vendor/exceljs.min.js",
];
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(cache).then((c) => c.addAll(files))),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("hvac-boq-") && k !== cache)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => clients.claim()),
  ),
);
self.addEventListener("fetch", (e) => {
  if (
    e.request.method !== "GET" ||
    !files.some(
      (f) => new URL(f, self.registration.scope).href === e.request.url,
    )
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then(async (res) => {
        if (res.ok) (await caches.open(cache)).put(e.request, res.clone());
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
