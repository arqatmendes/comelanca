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
export const COLS = ['kids', 'dishes', 'plan', 'school', 'config', 'tasks', 'done', 'shop'] as const;
export type Col = (typeof COLS)[number];
export type Doc = Record<string, any>;
export type Data = Record<Col, Map<string, Doc>>;

let token: { value: string; exp: number; email: string } | null = null;

async function idToken(env: Env): Promise<string> {
  if (token && token.email === env.CLAUDE_EMAIL && Date.now() < token.exp) return token.value;
  const base = env.AUTH_URL || 'https://identitytoolkit.googleapis.com';
  const r = await fetch(`${base}/v1/accounts:signInWithPassword?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: env.CLAUDE_EMAIL, password: env.CLAUDE_PASSWORD, returnSecureToken: true })
  });
  if (!r.ok) throw new Error(`Não foi possível entrar no Firebase com a conta do Claude (${r.status}). Confira e-mail e senha do conector.`);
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
    throw new Error(`Erro do Firestore ${r.status}: ${body.slice(0, 300)}`);
  }
  return r.json();
}

export async function loadCols(env: Env, cols: readonly Col[] = COLS): Promise<Data> {
  const out = {} as Data;
  await Promise.all(cols.map(async col => {
    const m = new Map<string, Doc>();
    let page = '';
    do {
      const j = await api(env, `${docsBase(env)}/households/${HOUSE}/${col}?pageSize=300${page ? '&pageToken=' + encodeURIComponent(page) : ''}`);
      for (const d of j.documents || []) {
        const id = String(d.name).split('/').pop() as string;
        const data = fromFields(d.fields);
        delete data._u; delete data._by;
        m.set(id, data);
      }
      page = j.nextPageToken || '';
    } while (page);
    out[col] = m;
  }));
  for (const c of COLS) if (!out[c]) out[c] = new Map();
  return out;
}

export type Write = { col: Col; id: string; data?: Doc; del?: boolean };
export async function commit(env: Env, writes: Write[]): Promise<void> {
  if (!writes.length) return;
  for (let i = 0; i < writes.length; i += 400) {
    const chunk = writes.slice(i, i + 400).map(w => w.del
      ? { delete: docName(env, w.col, w.id) }
      : { update: { name: docName(env, w.col, w.id), fields: toFields({ ...w.data, _u: Date.now(), _by: 'claude' }) } });
    await api(env, `${docsBase(env)}:commit`, { method: 'POST', body: JSON.stringify({ writes: chunk }) });
  }
}
