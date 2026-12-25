// eitaa-auth-worker.js — سرور کوچک (Cloudflare Worker) برای دو الزام ایتا:
//   ۱) اعتبارسنجی initData سمت سرور   ۲) پیام خوش‌آمدگویی در اولین ورود
// تنظیمات لازم در Cloudflare:
//   Secret: EITAA_BOT_TOKEN  = توکن برنامک/ربات شما در ایتا
//   Secret: EITAA_SEND_URL   = آدرس API ارسال پیام، دقیقاً طبق مستند «ارسال پیام به کاربر از طریق برنامه»
//   Variable: ALLOWED_ORIGIN = آدرس سایت شما (مثلاً https://username.github.io)
//   KV namespace با نام USERS (برای تشخیص اولین ورود)
// ⚠️ دو فرض زیر را حتماً با مستندات ایتا تطبیق بده (من به صفحه‌ی مستند دسترسی نداشتم):
//   الف) روش محاسبه‌ی hash در «احراز هویت با hash» (اینجا مثل تلگرام: HMAC با کلید WebAppData)
//   ب) نام فیلدهای بدنه‌ی درخواست ارسال پیام (اینجا chat_id و text)
const enc = new TextEncoder();
const hmac = async (key, msg) => {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
};
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

async function verifyInitData(initData, token, maxAge = 86400) {
  const p = new URLSearchParams(initData), hash = p.get('hash'); if (!hash) return null; p.delete('hash');
  const check = [...p.entries()].map(([k, v]) => k + '=' + v).sort().join('\n');
  const secret = await hmac(enc.encode('WebAppData'), token);
  if (!same(hex(await hmac(secret, check)), hash)) return null;
  const age = Date.now() / 1000 - Number(p.get('auth_date') || 0);
  if (!(age >= 0 && age < maxAge)) return null;
  try { return JSON.parse(p.get('user') || 'null'); } catch (e) { return null; }
}
async function welcome(env, user) {
  if (!env.EITAA_SEND_URL) return false;
  const r = await fetch(env.EITAA_SEND_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: user.id, text: 'سلام ' + (user.first_name || '') + '! به شهرنما خوش آمدی 🌆\nهوا، کیفیت هوا و نقشه‌ی سه‌بعدی شهرها اینجاست.' }) });
  return r.ok;
}
export default {
  async fetch(req, env, ctx) {
    const cors = { 'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return new Response('method', { status: 405, headers: cors });
    let body; try { body = await req.json(); } catch (e) { return new Response('{"ok":false}', { status: 400, headers: cors }); }
    const user = await verifyInitData(String(body.initData || ''), env.EITAA_BOT_TOKEN);
    if (!user) return new Response('{"ok":false}', { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } });
    if (env.USERS && !(await env.USERS.get('u:' + user.id))) ctx.waitUntil(welcome(env, user).then((ok) => ok && env.USERS.put('u:' + user.id, '1')));
    return new Response(JSON.stringify({ ok: true, user: { id: user.id, first_name: user.first_name, username: user.username } }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  }
};
