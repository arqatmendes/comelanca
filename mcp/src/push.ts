// Lembrete diário por Web Push (iPhone com o app na Tela de Início, iOS 16.4+, e navegadores).
// - As chaves VAPID são criadas sozinhas na primeira vez e ficam no KV.
// - O app se inscreve com o token do Firebase (só contas da família conseguem gravar no banco).
// - O agendamento de hora em hora envia o resumo para quem escolheu aquela hora.
import '../../www/js/rules.js';
import { loadCols, type Env } from './store';

const R: any = (globalThis as any).LembrancaRules;
const enc = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const concat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
async function sha(s: string) { return b64u(await crypto.subtle.digest('SHA-256', enc.encode(s))).slice(0, 32); }

// ---------- chaves VAPID ----------
type Vapid = { pub: string; jwk: JsonWebKey };
async function vapid(env: Env): Promise<Vapid> {
  const saved = await env.OAUTH_KV.get('push:vapid', 'json') as Vapid | null;
  if (saved) return saved;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const v = { pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey) as ArrayBuffer), jwk: await crypto.subtle.exportKey('jwk', kp.privateKey) as JsonWebKey };
  // duas primeiras chamadas ao mesmo tempo: a que grava primeiro vence; a outra relê e usa a mesma chave
  const again = await env.OAUTH_KV.get('push:vapid', 'json') as Vapid | null;
  if (again) return again;
  await env.OAUTH_KV.put('push:vapid', JSON.stringify(v));
  return (await env.OAUTH_KV.get('push:vapid', 'json') as Vapid | null) || v;
}
async function vapidAuth(v: Vapid, endpoint: string) {
  const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://arqatmendes.github.io/comelanca/' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${v.pub}`;
}

// ---------- criptografia da mensagem (RFC 8291, aes128gcm) ----------
async function encrypt(sub: { keys: { p256dh: string; auth: string } }, payload: string) {
  const uaPub = unb64u(sub.keys.p256dh), authSecret = unb64u(sub.keys.auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as any, local.privateKey, 256));
  const prkKey = await hmac(authSecret, secret);
  const ikm = (await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPub, asPub, new Uint8Array([1])))).slice(0, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, concat(enc.encode(payload), new Uint8Array([2]))));
  const head = new Uint8Array(21); head.set(salt); new DataView(head.buffer).setUint32(16, 4096); head[20] = asPub.length;
  return concat(head, asPub, ct);
}

type Sub = { sub: { endpoint: string; keys: { p256dh: string; auth: string } }; hour: number; uid: string; on: boolean };
async function sendPush(env: Env, v: Vapid, key: string, s: Sub, msg: { title: string; body: string }) {
  const r = await fetch(s.sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidAuth(v, s.sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'normal' },
    body: await encrypt(s.sub, JSON.stringify(msg))
  });
  if (r.status === 404 || r.status === 410) await env.OAUTH_KV.delete(key); // inscrição vencida
  return r.status;
}

// ---------- rotas /push/* (chamadas pelo app) ----------
const ALLOWED = /^(https:\/\/arqatmendes\.github\.io|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)$/;
export function cors(req: Request, res: Response) {
  const o = req.headers.get('Origin') || '';
  if (ALLOWED.test(o)) { res.headers.set('Access-Control-Allow-Origin', o); res.headers.set('Vary', 'Origin'); }
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.headers.set('Access-Control-Allow-Headers', 'Content-Type');
  return res;
}
export async function uidFromToken(env: Env, idToken: string): Promise<string | null> {
  const base = env.AUTH_URL || 'https://identitytoolkit.googleapis.com';
  const r = await fetch(`${base}/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) });
  if (!r.ok) return null;
  const j: any = await r.json(); const uid = (j.users && j.users[0] && j.users[0].localId) || null;
  if (!uid) return null;
  // só quem as regras do banco deixam ler os dados da família (a lista de contas fica nas regras do Firestore)
  const fsBase = `${env.FIRESTORE_URL || 'https://firestore.googleapis.com'}/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  const f = await fetch(`${fsBase}/households/principal/config/gov`, { headers: { Authorization: 'Bearer ' + idToken } });
  return f.ok || f.status === 404 ? uid : null;
}
export async function handlePush(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === 'OPTIONS') return cors(req, new Response(null, { status: 204 }));
  if (url.pathname === '/push/key' && req.method === 'GET') return cors(req, Response.json({ key: (await vapid(env)).pub }));
  if (req.method !== 'POST') return cors(req, new Response('Use POST', { status: 405 }));
  let b: any; try { b = await req.json(); } catch { return cors(req, new Response('JSON inválido', { status: 400 })); }
  const uid = await uidFromToken(env, String(b.idToken || ''));
  if (!uid) return cors(req, new Response('Entre na conta da família no app', { status: 401 }));
  const ep = b.subscription && b.subscription.endpoint;
  if (typeof ep !== 'string' || !/^https:\/\//.test(ep) || !b.subscription.keys || !b.subscription.keys.p256dh || !b.subscription.keys.auth)
    return cors(req, new Response('Inscrição inválida', { status: 400 }));
  const key = 'push:sub:' + await sha(ep);
  if (url.pathname === '/push/unsubscribe') { await env.OAUTH_KV.delete(key); return cors(req, Response.json({ ok: true })); }
  if (url.pathname === '/push/subscribe') {
    const hour = Math.max(0, Math.min(23, Math.round(Number(b.hour)))) || 0;
    const s: Sub = { sub: { endpoint: ep, keys: { p256dh: String(b.subscription.keys.p256dh), auth: String(b.subscription.keys.auth) } }, hour, uid, on: true };
    await env.OAUTH_KV.put(key, JSON.stringify(s), { expirationTtl: 120 * 86400 }); // o app renova ao abrir
    if (b.test) { const st = await sendPush(env, await vapid(env), key, s, { title: 'Lembrança', body: '🔔 Lembretes ativados! Você vai receber o resumo do dia às ' + String(hour).padStart(2, '0') + 'h.' }); return cors(req, Response.json({ ok: st < 300, status: st })); }
    return cors(req, Response.json({ ok: true }));
  }
  return cors(req, new Response('Not found', { status: 404 }));
}

// ---------- envio agendado (de hora em hora) ----------
export async function sendDailyDigests(env: Env, now = new Date()) {
  const tz = env.TIMEZONE || 'America/Sao_Paulo';
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now));
  const list = await env.OAUTH_KV.list({ prefix: 'push:sub:' });
  const due: [string, Sub][] = [];
  for (const k of list.keys) { const s = await env.OAUTH_KV.get(k.name, 'json') as Sub | null; if (s && s.on && s.hour === hour) due.push([k.name, s]); }
  if (!due.length) return { hour, sent: 0 };
  const data = await loadCols(env, ['tasks']);
  const msg = R.digest(Array.from(data.tasks.values()), R.todayIn(tz));
  if (!msg) return { hour, sent: 0, nada: true };
  const v = await vapid(env);
  const res = await Promise.all(due.map(([k, s]) => sendPush(env, v, k, s, msg).catch(() => 0)));
  return { hour, sent: res.filter(x => x && x < 300).length };
}
