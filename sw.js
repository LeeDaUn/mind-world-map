// 오프라인용 서비스 워커
// - 화면 파일(html·js·css): 인터넷 먼저 → 안 되면 저장본. 배포하면 바로 새 버전이 보이게
// - 지도·국기·라이브러리·글꼴: 저장본 먼저 (안 바뀌는 파일). 지도 데이터를 바꾸면 DATA_VERSION을 올릴 것
const DATA_VERSION = "data-v1";
const SHELL = "shell-v1";

const SHELL_FILES = [
  "./", "index.html", "manifest.webmanifest",
  "css/style.css",
  "js/config.js", "js/geo.js", "js/warp.js", "js/map.js", "js/globe.js", "js/share.js", "js/app.js",
  "icons/icon-192.png", "icons/apple-touch-icon.png",
];
const DATA_FILES = [
  "vendor/d3-array.min.js", "vendor/d3-geo.min.js", "vendor/topojson-client.min.js",
  "data/land-coarse.json", "data/borders-coarse.json", "data/countries/index.json",
  "data/land.json", "data/borders.json", "flags/kr.svg",
];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    await (await caches.open(SHELL)).addAll(SHELL_FILES);
    await (await caches.open(DATA_VERSION)).addAll(DATA_FILES);
    self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL && k !== DATA_VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

const isData = (url) =>
  url.origin === self.location.origin
    ? /\/(data|flags|vendor|icons)\//.test(url.pathname)
    : /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin && !isData(url)) return;

  if (isData(url)) {
    e.respondWith((async () => {
      const cache = await caches.open(DATA_VERSION);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === "opaque") cache.put(req, res.clone());
      return res;
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      return (await cache.match(req, { ignoreSearch: true })) ||
        (req.mode === "navigate" ? cache.match("index.html") : Response.error());
    }
  })());
});
