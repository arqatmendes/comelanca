// Conector MCP do Lembrança para o Claude (Claude Duet, claude.ai e apps).
// - /mcp: servidor MCP (HTTP "streamable", sem estado), protegido por OAuth.
// - /authorize: página onde a pessoa digita a senha do conector e autoriza o Claude.
import { OAuthProvider, type AuthRequest } from '@cloudflare/workers-oauth-provider';
import { snapshotAll, type Env } from './store';
import { today } from './tools';
import { handlePush, sendDailyDigests } from './push';
import { handleRecipes } from './recipes';
import { TOOLS, callTool } from './tools';

const SERVER = { name: 'lembranca', title: 'Lembrança (Comelança + Governança)', version: '1.0.0' };
const VERSIONS = ['2025-03-26', '2025-06-18', '2025-11-25'];
const INSTRUCTIONS = `Lembrança é o app da família para tarefas da casa (Governança) e cardápio das crianças (Comelança), sincronizado entre os celulares do casal.
- Tarefas: use ver_tarefas para ver o que está pendente (URGENTE, HOJE, SEMANA) e obter ids; concluir_tarefa registra quem fez (só as duas pessoas cadastradas).
- Cardápio: ver_cardapio mostra o que está planejado em casa e o que as crianças comem na escola; definir_refeicao só aceita pratos cadastrados (ver_pratos).
- Compras: as listas de compras ficam no Governança (ver_lista_compras, criar_lista, adicionar_compras, marcar_comprado, remover_compras). Cada lista pode ser vinculada a uma tarefa da categoria compras com vincular_lista (ou criar_tarefa com "lista"); ao concluir a tarefa, os itens pendentes da lista ficam comprados. Sem o nome da lista, pergunte qual quando houver mais de uma.
- Antes de sugerir comida, consulte ver_familia (alergias) e ver_pratos (o que as crianças gostam e há quanto tempo não comem).
- As datas estão no fuso de São Paulo (AAAA-MM-DD). Responda em português.
- Peça confirmação antes de excluir tarefas ou substituir refeições já planejadas.`;

// ---------- MCP (JSON-RPC sobre HTTP, sem estado) ----------
type Rpc = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: any };
const rpcResult = (id: any, result: any) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id: any, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handleRpc(msg: Rpc, env: Env): Promise<any | null> {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError((msg as any)?.id, -32600, 'Invalid Request');
  const isNotification = msg.id === undefined;
  try {
    switch (msg.method) {
      case 'initialize': {
        const asked = msg.params?.protocolVersion;
        return rpcResult(msg.id, {
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[VERSIONS.length - 1],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER,
          instructions: INSTRUCTIONS
        });
      }
      case 'notifications/initialized': case 'notifications/cancelled': return null;
      case 'ping': return rpcResult(msg.id, {});
      case 'tools/list': return rpcResult(msg.id, { tools: TOOLS });
      case 'tools/call': {
        const name = msg.params?.name;
        if (!TOOLS.some(t => t.name === name)) return rpcError(msg.id, -32602, `Ferramenta desconhecida: ${name}`);
        try {
          const r = await callTool(env, name, msg.params?.arguments || {});
          return rpcResult(msg.id, { content: [{ type: 'text', text: r.text }], isError: !!r.isError });
        } catch (e: any) {
          return rpcResult(msg.id, { content: [{ type: 'text', text: `Erro: ${e?.message || e}` }], isError: true });
        }
      }
      default:
        return isNotification ? null : rpcError(msg.id, -32601, `Método não suportado: ${msg.method}`);
    }
  } catch (e: any) {
    return isNotification ? null : rpcError(msg.id, -32603, e?.message || 'Erro interno');
  }
}

const McpApi = {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') return new Response('Use POST', { status: 405, headers: { Allow: 'POST' } });
    let body: any;
    try { body = await request.json(); } catch { return Response.json(rpcError(null, -32700, 'Parse error'), { status: 400 }); }
    const msgs: Rpc[] = Array.isArray(body) ? body : [body];
    const out = (await Promise.all(msgs.map(m => handleRpc(m, env)))).filter(Boolean);
    if (!out.length) return new Response(null, { status: 202 });
    return Response.json(Array.isArray(body) ? out : out[0]);
  }
};

// ---------- página de autorização (senha do conector) ----------
const esc = (v: string) => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
function page(opts: { client: string; domain?: string; redirect: string; local: boolean; handle: string; error?: string }): string {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lembrança — autorizar acesso</title>
<style>body{font-family:system-ui,sans-serif;background:#F4F8F8;color:#1E293B;margin:0;padding:24px;display:grid;place-items:center;min-height:100vh;box-sizing:border-box}
.c{max-width:420px;width:100%;background:#fff;border:2.5px solid #1E293B;border-radius:18px;padding:20px}h1{margin:0 0 8px;font-size:1.4rem}
p{line-height:1.45}input{width:100%;box-sizing:border-box;padding:12px;border:2px solid #1E293B;border-radius:12px;font-size:1rem;margin:6px 0 12px}
button{padding:12px 16px;border:2px solid #1E293B;border-radius:999px;font-weight:800;font-size:.95rem;background:#fff}button.ok{background:#14B8A6;color:#fff}
.err{color:#b3402e;font-weight:700}.row{display:flex;gap:8px;justify-content:flex-end}small{color:#55657a}</style>
<div class="c"><h1>🏠 Lembrança</h1>
<p><b>${esc(opts.client)}</b> quer acessar as tarefas, o cardápio e a lista de compras da família.${opts.domain ? ` Publicado por <b>${esc(opts.domain)}</b>.` : ''}</p>
<p><small>O acesso será enviado para <b>${esc(opts.redirect)}</b>.${opts.local ? ' <b>Atenção: é um app neste computador.</b>' : ''}</small></p>
${opts.error ? `<p class="err">${esc(opts.error)}</p>` : ''}
<form method="post"><input type="hidden" name="handle" value="${esc(opts.handle)}"><input type="hidden" name="client" value="${esc(opts.client)}"><input type="hidden" name="redirect" value="${esc(opts.redirect)}"><input type="hidden" name="local" value="${opts.local ? '1' : ''}">
<label>Senha do conector<input type="password" name="password" autocomplete="current-password" autofocus></label>
<div class="row"><button name="decision" value="deny">Recusar</button><button class="ok" name="decision" value="approve">Autorizar</button></div></form></div></html>`;
}
function notice(title: string, text: string, status: number): Response {
  return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Lembrança</title>
<style>body{font-family:system-ui,sans-serif;background:#F4F8F8;color:#1E293B;padding:24px}.c{max-width:420px;margin:10vh auto;background:#fff;border:2.5px solid #1E293B;border-radius:18px;padding:20px}</style>
<div class="c"><h1>🏠 ${esc(title)}</h1><p>${esc(text)}</p></div></html>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
const EXPIRED = () => notice('Pedido expirado', 'Este pedido de autorização expirou ou já foi usado. Volte ao Claude e conecte o Lembrança de novo.', 400);
// Limite de senhas erradas: 5 por pedido de autorização e 20 por hora por endereço de rede
const MAX_PER_HANDLE = 5, MAX_PER_IP = 20;
async function bump(env: Env, key: string, ttl: number): Promise<number> {
  const n = Number(await env.OAUTH_KV.get(key)) + 1;
  await env.OAUTH_KV.put(key, String(n), { expirationTtl: ttl });
  return n;
}
const ipOf = (r: Request) => r.headers.get('CF-Connecting-IP') || 'local';
async function samePassword(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const ua = new Uint8Array(x), ub = new Uint8Array(y); let d = 0;
  for (let i = 0; i < ua.length; i++) d |= ua[i] ^ ub[i];
  return d === 0 && !!b;
}

const AuthPage = {
  async fetch(request: Request, env: Env & { OAUTH_PROVIDER: any }): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/') return new Response('Conector MCP do Lembrança. Adicione ' + url.origin + '/mcp como conector personalizado no Claude.', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    if (url.pathname !== '/authorize') return new Response('Not found', { status: 404 });
    const oauth = env.OAUTH_PROVIDER;
    const html = (body: string, headers?: Headers, status = 200) => { const h = headers || new Headers(); h.set('Content-Type', 'text/html; charset=utf-8'); return new Response(body, { status, headers: h }); };
    if (request.method === 'GET') {
      let req: AuthRequest;
      try { req = await oauth.parseAuthRequest(request); } catch (e: any) { return html(`<p>Pedido de autorização inválido: ${esc(e?.message || '')}</p>`, undefined, 400); }
      const d = await oauth.describeConsent(req);
      const consent = await oauth.beginConsent(req);
      return html(page({ client: d.clientName, domain: d.clientDomain, redirect: d.redirectHost, local: d.redirectIsLoopback, handle: consent.handle }), consent.headers);
    }
    if (request.method === 'POST') {
      const form = await request.formData();
      const handle = String(form.get('handle') || '');
      const ipKey = 'bf:ip:' + ipOf(request), hKey = 'bf:h:' + handle.slice(0, 200);
      if (form.get('decision') !== 'approve') {
        try { const denied = await oauth.denyConsent(request, handle); return new Response(null, { status: 302, headers: denied.headers }); }
        catch { return EXPIRED(); }
      }
      if (Number(await env.OAUTH_KV.get(ipKey)) >= MAX_PER_IP || Number(await env.OAUTH_KV.get(hKey)) >= MAX_PER_HANDLE)
        return notice('Muitas tentativas', 'A senha foi digitada errada muitas vezes. Espere uma hora e conecte o Lembrança de novo pelo Claude.', 429);
      if (!(await samePassword(String(form.get('password') || ''), env.CONNECTOR_PASSWORD || ''))) {
        await new Promise(r => setTimeout(r, 800)); // desacelera tentativas
        const [nh] = await Promise.all([bump(env, hKey, 3600), bump(env, ipKey, 3600)]);
        if (nh >= MAX_PER_HANDLE) {
          try { await oauth.denyConsent(request, handle); } catch { /* já expirado */ }
          return notice('Muitas tentativas', 'A senha foi digitada errada muitas vezes. Volte ao Claude e conecte o Lembrança de novo.', 429);
        }
        // o pedido continua válido (não foi aprovado nem recusado): mostra a página de novo
        return html(page({ client: String(form.get('client') || 'Claude'), redirect: String(form.get('redirect') || ''), local: form.get('local') === '1', handle,
          error: `Senha incorreta. Tente de novo (${MAX_PER_HANDLE - nh} ${MAX_PER_HANDLE - nh === 1 ? 'tentativa restante' : 'tentativas restantes'}).` }), undefined, 401);
      }
      let approved: any;
      try { approved = await oauth.approveConsent(request, handle, { scope: ['lembranca'] }); } catch { return EXPIRED(); }
      await env.OAUTH_KV.delete(hKey);
      const { redirectTo } = await oauth.completeAuthorization({ request: approved.request, userId: 'familia', metadata: {}, scope: approved.request.scope, props: { user: 'familia' } });
      approved.headers.set('Location', redirectTo);
      return new Response(null, { status: 302, headers: approved.headers });
    }
    return new Response('Method not allowed', { status: 405 });
  }
};

// O endereço público (resource) é o de onde o Worker está sendo servido
const providers = new Map<string, OAuthProvider<Env>>();
function providerFor(origin: string): OAuthProvider<Env> {
  let p = providers.get(origin);
  if (!p) {
    p = new OAuthProvider<Env>({
      apiRoute: '/mcp',
      apiHandler: McpApi as any,
      defaultHandler: AuthPage as any,
      authorizeEndpoint: '/authorize',
      tokenEndpoint: '/token',
      clientRegistrationEndpoint: '/register',
      scopesSupported: ['lembranca', 'offline_access'],
      requiredScopes: ['lembranca'],
      resourceMetadata: { resource: `${origin}/mcp`, resource_name: 'Lembrança' },
      clientIdMetadataDocumentEnabled: true,
      accessTokenTTL: 3600
    });
    providers.set(origin, p);
  }
  return p;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/push/')) return handlePush(request, env);
    if (path === '/recipes/fetch') return handleRecipes(request, env);
    return providerFor(new URL(request.url).origin).fetch(request, env, ctx);
  },
  // De hora em hora: lembretes diários de quem escolheu esta hora; às 3h, cópia de segurança (guardada por 30 dias)
  async scheduled(ev: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const now = new Date(ev.scheduledTime || Date.now());
    ctx.waitUntil(sendDailyDigests(env, now).then(r => console.log('lembretes', JSON.stringify(r))).catch(e => console.error('lembretes', e)));
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: env.TIMEZONE || 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(now));
    const key = 'backup:' + today(env);
    if (hour >= 3) {
      ctx.waitUntil((async () => {
        if (await env.OAUTH_KV.get(key) !== null) return; // já feita hoje
        const snap = await snapshotAll(env);
        await env.OAUTH_KV.put(key, JSON.stringify({ at: new Date().toISOString(), data: snap }), { expirationTtl: 30 * 86400 });
      })());
    }
  }
};
