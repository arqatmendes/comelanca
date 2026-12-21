// Busca de receitas para o navegador e o iPhone (o Android busca direto pelo app).
// O site do Lembrança não pode ler outros sites (CORS), então o conector busca por ele:
// só nos três sites de receitas, só https e só para contas da família.
import type { Env } from './store';
import { cors, uidFromToken } from './push';

const SITES = ['tudogostoso.com.br', 'receitas.globo.com', 'alimentandocomamor.com.br'];
const allowed = (h: string) => SITES.some(s => h === s || h.endsWith('.' + s));
const MAX = 3 * 1024 * 1024;
const okTokens = new Map<string, number>(); // token já conferido → validade (evita conferir a cada busca)

export async function handleRecipes(req: Request, env: Env): Promise<Response> {
  if (req.method === 'OPTIONS') return cors(req, new Response(null, { status: 204 }));
  if (req.method !== 'POST') return cors(req, new Response('Use POST', { status: 405 }));
  let b: any; try { b = await req.json(); } catch { return cors(req, new Response('JSON inválido', { status: 400 })); }
  const tok = String(b.idToken || '');
  if (!((okTokens.get(tok) || 0) > Date.now())) {
    if (!tok || !(await uidFromToken(env, tok))) return cors(req, new Response('Entre na conta da família no app', { status: 401 }));
    okTokens.set(tok, Date.now() + 10 * 60 * 1000);
    if (okTokens.size > 50) okTokens.delete(okTokens.keys().next().value as string);
  }
  let url: URL; try { url = new URL(String(b.url || '')); } catch { return cors(req, new Response('Endereço inválido', { status: 400 })); }
  for (let hop = 0; hop < 5; hop++) {
    if (url.protocol !== 'https:' || !allowed(url.hostname)) return cors(req, new Response('Site não permitido', { status: 403 }));
    let r: Response;
    try { r = await fetch(url.href, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36', 'Accept-Language': 'pt-BR,pt;q=0.9', Accept: 'text/html' } }); }
    catch { return cors(req, new Response('O site demorou demais para responder', { status: 504 })); }
    if (r.status >= 300 && r.status < 400 && r.headers.get('Location')) { url = new URL(r.headers.get('Location')!, url); continue; }
    if (Number(r.headers.get('Content-Length') || 0) > MAX) return cors(req, new Response('Página grande demais', { status: 413 }));
    // lê no máximo MAX bytes, mesmo sem Content-Length
    const parts: Uint8Array[] = []; let size = 0;
    if (r.body) {
      const rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; size += value.byteLength; if (size > MAX) { try { await rd.cancel(); } catch {} return cors(req, new Response('Página grande demais', { status: 413 })); } parts.push(value); }
    }
    const buf = new Uint8Array(size); let off = 0; for (const p of parts) { buf.set(p, off); off += p.byteLength; }
    const ct = r.headers.get('Content-Type') || '';
    const cs = (ct.match(/charset=([\w-]+)/i) || [])[1] || 'utf-8';
    let text: string; try { text = new TextDecoder(cs).decode(buf); } catch { text = new TextDecoder().decode(buf); }
    return cors(req, new Response(text, { status: r.ok ? 200 : 502, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }));
  }
  return cors(req, new Response('Redirecionamentos demais', { status: 508 }));
}
