// Acesso ao Firestore do Lembrança pela API REST, entrando com a conta própria do Claude no Firebase.
// Os dados ficam em households/principal/<coleção>/<id>, no mesmo formato que o app usa.

export interface Env {
  OAUTH_KV: KVNamespace;
  FIREBASE_API_KEY: string;
  FIREBASE_PROJECT_ID: string;
  TIMEZONE?: string;
  CLAUDE_EMAIL: string;       // conta do Claude no Firebase (segredo)
  CLAUDE_PASSWORD: string;    // senha dessa conta (segredo)
  CONNECTOR_PASSWORD: string; // senha pedida ao adicionar o conector no Claude (segredo)
  AUTH_URL?: string;          // só para testes locais com o emulador
  FIRESTORE_URL?: string;     // só para testes locais com o emulador
}

export const HOUSE = 'principal';
export const COLS = ['kids', 'dishes', 'plan', 'school', 'config', 'tasks', 'done', 'shop', 'lists'] as const;
export type Col = (typeof COLS)[number];
export type Doc = Record<string, any>;
export type Data = Record<Col, Map<string, Doc>> & { times: Map<string, string>; denied: Set<Col> };

/** O documento mudou entre a leitura e a gravação (outro aparelho editou): a ferramenta deve reler e tentar de novo. */
export class ConflictError extends Error {}


let token: { value: string; exp: number; email: string } | null = null;

async function idToken(env: Env): Promise<string> {
  if (token && token.email === env.CLAUDE_EMAIL && Date.now() < token.exp) return token.value;
  const base = env.AUTH_URL || 'https://identitytoolkit.googleapis.com';
  const r = await fetch(`${base}/v1/accounts:signInWithPassword?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.CLAUDE_EMAIL, password: env.CLAUDE_PASSWORD, returnSecureToken: true })
  });
  if (!r.ok) {
    let code = ''; try { code = String(((await r.json()) as any).error.message || ''); } catch { /* sem detalhe */ }
    const why: Record<string, string> = {
      INVALID_LOGIN_CREDENTIALS: 'e-mail ou senha da conta do Claude não conferem com o Firebase',
      INVALID_PASSWORD: 'senha da conta do Claude não confere', EMAIL_NOT_FOUND: 'a conta do Claude não existe no Firebase',
      USER_DISABLED: 'a conta do Claude está desativada no Firebase (Authentication → Users)',
      TOO_MANY_ATTEMPTS_TRY_LATER: 'muitas tentativas; o Firebase bloqueou por alguns minutos',
      OPERATION_NOT_ALLOWED: 'o login por e-mail e senha está desligado no Firebase'
    };
    const k = code.split(' ')[0];
    throw new Error(`Não foi possível entrar no Firebase com a conta do Claude: ${why[k] || code || r.status}.`);
  }
  const j: any = await r.json();
  token = { value: j.idToken, exp: Date.now() + (Number(j.expiresIn || 3600) - 120) * 1000, email: env.CLAUDE_EMAIL };
  return token.value;
}

const docsBase = (env: Env) => `${env.FIRESTORE_URL || 'https://firestore.googleapis.com'}/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const docName = (env: Env, col: string, id: string) => `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/households/${HOUSE}/${col}/${id}`;

// ---------- conversão entre JSON e o formato de valores do Firestore ----------
export function toValue(v: any): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.filter(x => x !== undefined).map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
  return { stringValue: String(v) };
}
export function toFields(o: Doc): any {
  const f: any = {};
  for (const k of Object.keys(o)) if (o[k] !== undefined) f[k] = toValue(o[k]);
  return f;
}
export function fromValue(v: any): any {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}
export function fromFields(f: any): Doc {
  const o: Doc = {};
  for (const k of Object.keys(f || {})) o[k] = fromValue(f[k]);
  return o;
}

async function api(env: Env, path: string, init?: RequestInit): Promise<any> {
  const t = await idToken(env);
  const r = await fetch(path, { ...init, headers: { ...(init && init.headers), Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } });
  if (!r.ok) {
    const body = await r.text();
    if (r.status === 403) throw new Error('O Firestore recusou o acesso (403). Confira as regras de acesso e a conta do Claude.');
    if (/:commit$/.test(path) && ((r.status === 400 || r.status === 409) && /FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED/.test(body) || (r.status === 404 && /documents\//.test(body)))) {
      const doc = (body.match(/households\/[^/]+\/([^"\s]+)/) || [])[1] || '';
      throw new ConflictError('documento mudou' + (doc ? `: ${doc}` : ''));
    }
    throw new Error(`Erro do Firestore ${r.status}: ${body.slice(0, 300)}`);
  }
  return r.json();
}

/** Lê só as coleções pedidas (as outras vêm vazias). Guarda o updateTime de cada documento para a gravação conferir. */
export async function loadCols(env: Env, cols: readonly Col[] = COLS): Promise<Data> {
  const out = { times: new Map<string, string>(), denied: new Set<Col>() } as Data;
  for (const c of COLS) out[c] = new Map();
  await Promise.all(cols.map(async col => {
    let page = '';
    try { do {
      const j = await api(env, `${docsBase(env)}/households/${HOUSE}/${col}?pageSize=300${page ? '&pageToken=' + encodeURIComponent(page) : ''}`);
      for (const d of j.documents || []) {
        const id = String(d.name).split('/').pop() as string;
        const data = fromFields(d.fields);
        delete data._u; delete data._by;
        out[col].set(id, data);
        if (d.updateTime) out.times.set(`${col}/${id}`, d.updateTime);
      }
      page = j.nextPageToken || '';
    } while (page); } catch (e) {
      // coleção nova ainda não liberada nas regras do Firestore: segue sem ela
      if (col === 'lists' && /403|PERMISSION|permiss/i.test(String((e as any)?.message || e))) { out[col] = new Map(); out.denied.add(col); console.warn('Coleção lists ainda não liberada nas regras do Firestore'); return; }
      throw e;
    }
  }));
  return out;
}

export type Write = { col: Col; id: string; data?: Doc; del?: boolean };
/** Grava em lote. Com `data`, cada documento só é gravado se não mudou desde a leitura (ou se ainda não existia). */
export async function commit(env: Env, writes: Write[], data?: Data): Promise<void> {
  if (!writes.length) return;
  const pre = (w: Write) => {
    if (!data) return undefined;
    const t = data.times.get(`${w.col}/${w.id}`);
    return t ? { updateTime: t } : (w.del ? undefined : { exists: false });
  };
  for (let i = 0; i < writes.length; i += 400) {
    const chunk = writes.slice(i, i + 400).map(w => {
      const cur = pre(w);
      const base: any = w.del ? { delete: docName(env, w.col, w.id) } : { update: { name: docName(env, w.col, w.id), fields: toFields({ ...w.data, _u: Date.now(), _by: 'claude' }) } };
      if (cur) base.currentDocument = cur;
      return base;
    });
    await api(env, `${docsBase(env)}:commit`, { method: 'POST', body: JSON.stringify({ writes: chunk }) });
  }
}

/** Cópia de segurança de todos os documentos da casa (usada pelo backup diário). */
export async function snapshotAll(env: Env): Promise<Record<string, Record<string, Doc>>> {
  const d = await loadCols(env);
  const out: Record<string, Record<string, Doc>> = {};
  for (const c of COLS) out[c] = Object.fromEntries(d[c]);
  return out;
}
