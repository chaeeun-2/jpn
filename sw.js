/* 자동 생성 — scripts/build.py. 직접 고치지 말 것. */
const V = 'jpn-5896e97c488c';
const SHELL = ["./", "./index.html", "./style.css", "./app.js", "./ilmquiz.js", "./ilm.js", "./stat.js", "./life.js", "./card.js", "./ilmutta/book.json", "./words.js", "./manifest.webmanifest", "./icons/icon-180.png"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
/* 같은 주소를 쓰는 영어 단어장의 캐시는 건드리지 않는다 — jpn- 으로 시작하는 것만 지운다 */
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('jpn-') && k !== V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
/* 네트워크 우선, 끊기면 캐시 */
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.url.includes('.m4a')) return;                    // 일무따 소리는 ilm.js 가 따로 보관한다
  e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => {
    if (res.ok) { const c = res.clone(); e.waitUntil(caches.open(V).then(k => k.put(r, c))); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(h => h || caches.match('./index.html'))));
});
