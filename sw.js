/* شهرنما — Service Worker
   این فایل باید کنار فایل صفحه (همان پوشه‌ی گیت‌هاب) با نام sw.js قرار بگیرد.
   کارش: نگه‌داشتن خود صفحه، کتابخانه‌های نقشه و کاشی‌های نقشه‌ی مناطق دیده‌شده، تا بدون اینترنت هم باز شوند. */
const V = 'shahrnama-v1';
const APP = V + '-app', LIB = V + '-lib', TILE = V + '-tile';
const LIB_HOSTS = ['cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'unpkg.com'];
const TILE_HOST = 'tiles.openfreemap.org';
const TILE_MAX = 500;                       // حداکثر تعداد کاشی ذخیره‌شده (قدیمی‌ترها پاک می‌شوند)

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (!k.startsWith(V)) await caches.delete(k);
  await self.clients.claim();
})()));

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
async function trim(name, max) {
  const c = await caches.open(name), ks = await c.keys();
  for (let i = 0; i < ks.length - max; i++) await c.delete(ks[i]);
}
async function cacheFirst(req, name, max) {
  const c = await caches.open(name), hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok) c.put(req, res.clone()).then(() => max && trim(name, max)).catch(() => {});
  return res;
}
async function networkFirst(req, name, ms) {
  const c = await caches.open(name);
  try {
    const res = await withTimeout(fetch(req), ms);
    if (res && res.ok) c.put(req, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}
async function navigate(req) {
  const c = await caches.open(APP), key = new Request(req.url.split('#')[0]);
  try {
    const res = await withTimeout(fetch(req), 4000);
    if (res && res.ok) c.put(key, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    const hit = (await c.match(key, { ignoreSearch: true })) || (await c.match(new Request(new URL('./', req.url).href), { ignoreSearch: true }));
    if (hit) return hit;
    return new Response('<meta charset="utf-8"><body dir="rtl" style="font:16px sans-serif;padding:2rem">اینترنت قطع است و این صفحه هنوز روی گوشی ذخیره نشده. یک‌بار با اینترنت باز کن.</body>', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (req.mode === 'navigate') return e.respondWith(navigate(req));
  if (u.origin === location.origin) { if (/\/vendor\//.test(u.pathname)) e.respondWith(cacheFirst(req, LIB)); return; }
  if (LIB_HOSTS.includes(u.hostname)) return e.respondWith(cacheFirst(req, LIB));
  if (u.hostname === TILE_HOST) {
    if (u.pathname === '/planet') return e.respondWith(networkFirst(req, TILE, 6000));   // فایل توصیف کاشی‌ها
    return e.respondWith(cacheFirst(req, TILE, TILE_MAX));                                // کاشی‌ها و فونت‌ها
  }
});
