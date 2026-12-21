// Ferramentas do conector do Lembrança: tarefas (Governança), cardápio e pratos (Comelança) e lista de compras.
// A lógica de datas, recorrência e conclusão segue a do app (www/js/governanca.js e www/js/app.js).
import { commit, loadCols, type Data, type Doc, type Env, type Write } from './store';

// ---------- datas (no fuso da família) ----------
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDays = (s: string, n: number) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const dow = (s: string) => parse(s).getUTCDay();
const diff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
const isDate = (s: any) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parse(s).getTime());
export function today(env: Env): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: env.TIMEZONE || 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return p; // en-CA → YYYY-MM-DD
}
const weekStart = (s: string) => addDays(s, -dow(s));
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const norm = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const uid = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- catálogos ----------
const SLOTS: Record<string, string> = { cafe: 'Café da manhã', lanche_manha: 'Lanche da manhã', almoco: 'Almoço', lanche_tarde: 'Lanche da tarde', janta: 'Janta' };
const SLOT_KEYS = Object.keys(SLOTS);
const CATS: Record<string, string> = { limpeza: '🧹', cozinha: '🍳', compras: '🛒', roupa: '🧺', jardim: '🪴', criancas: '🧸', casa: '🔧', outros: '⚙️' };

// ---------- recorrência e urgência (igual ao app) ----------
type Repeat = { type: 'none' | 'daily' | 'weekly' | 'interval' | 'monthly'; days?: number[]; every?: number; dom?: number };
function normRepeat(r: any): Repeat {
  r = r && typeof r === 'object' ? r : {};
  const type = ['none', 'daily', 'weekly', 'interval', 'monthly'].includes(r.type) ? r.type : 'none';
  const out: Repeat = { type };
  if (type === 'weekly') { out.days = Array.from(new Set((Array.isArray(r.days) ? r.days : []).map(Number).filter((n: number) => n >= 0 && n <= 6))).sort() as number[]; if (!out.days.length) out.days = [0]; }
  if (type === 'interval') out.every = Math.max(1, Math.min(365, Math.round(+r.every) || 1));
  if (type === 'monthly') out.dom = Math.max(1, Math.min(31, Math.round(+r.dom) || 1));
  return out;
}
function nextDue(r: Repeat, from: string): string | null {
  if (r.type === 'daily') return addDays(from, 1);
  if (r.type === 'interval') return addDays(from, r.every || 1);
  if (r.type === 'weekly') { for (let i = 1; i <= 7; i++) { const d = addDays(from, i); if ((r.days || []).includes(dow(d))) return d; } return addDays(from, 7); }
  if (r.type === 'monthly') {
    const f = parse(from); let y = f.getUTCFullYear(), m = f.getUTCMonth();
    const make = (yy: number, mm: number) => { const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate(); return iso(new Date(Date.UTC(yy, mm, Math.min(r.dom || 1, last)))); };
    let c = make(y, m); if (c <= from) { m++; if (m > 11) { m = 0; y++; } c = make(y, m); }
    return c;
  }
  return null;
}
function firstDue(r: Repeat, from: string): string | null {
  if (r.type === 'none') return null;
  if (r.type === 'weekly' && !(r.days || []).includes(dow(from))) return nextDue(r, from);
  if (r.type === 'monthly') { const f = parse(from); const last = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate(); if (f.getUTCDate() !== Math.min(r.dom || 1, last)) return nextDue(r, from); }
  return from;
}
function level(t: Doc, td: string): string | null {
  if (t.active === false) return null;
  if (t.urgent || (t.due && t.due < td)) return 'URGENTE';
  if (t.due === td) return 'HOJE';
  if (!t.due || t.due <= addDays(td, 6)) return 'SEMANA';
  return 'PRÓXIMAS';
}
function repeatLabel(r: Repeat): string {
  if (r.type === 'daily' || (r.type === 'interval' && r.every === 1)) return 'todo dia';
  if (r.type === 'interval') return `a cada ${r.every} dias`;
  if (r.type === 'weekly') return (r.days || []).map(d => DIAS[d]).join(', ');
  if (r.type === 'monthly') return `todo dia ${r.dom} do mês`;
  return 'única (não repete)';
}
function dueLabel(t: Doc, td: string): string {
  if (!t.due) return 'sem prazo';
  const n = diff(td, t.due);
  if (n < 0) return n === -1 ? 'atrasada desde ontem' : `atrasada há ${-n} dias`;
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  return `${DIAS[dow(t.due)]}, ${t.due.slice(8, 10)}/${t.due.slice(5, 7)}`;
}

// ---------- leitura dos dados ----------
const sortByO = (m: Map<string, Doc>): Doc[] => Array.from(m.entries()).map(([id, d]): Doc => ({ ...d, id: d.id || id })).sort((a, b) => (a._o || 0) - (b._o || 0));
const maxO = (m: Map<string, Doc>) => Math.max(-1, ...Array.from(m.values()).map(d => Number(d._o) || 0)) + 1;
function people(data: Data) {
  const p = (data.config.get('gov') || {}).people || {};
  return { ele: (p.ele && p.ele.name) || 'André', ela: (p.ela && p.ela.name) || 'Fernanda' } as Record<'ele' | 'ela', string>;
}
const whoName = (data: Data, w: string) => w === 'ambos' ? 'Ambos' : people(data)[w as 'ele' | 'ela'] || w;
function resolveWho(data: Data, v: any): 'ele' | 'ela' | 'ambos' | null {
  const n = norm(v); if (!n) return null;
  if (['ambos', 'os dois', 'todos', 'nos dois', 'casal'].includes(n)) return 'ambos';
  if (n === 'ele') return 'ele'; if (n === 'ela') return 'ela';
  const p = people(data);
  for (const k of ['ele', 'ela'] as const) { const pn = norm(p[k]); if (pn === n || pn.split(' ')[0] === n.split(' ')[0]) return k; }
  return null;
}
function findTask(data: Data, ref: any, onlyActive = false) {
  const tasks = sortByO(data.tasks).filter(t => !onlyActive || t.active !== false);
  const byId = tasks.find(t => t.id === ref);
  if (byId) return { task: byId };
  const n = norm(ref);
  const exact = tasks.filter(t => norm(t.title) === n);
  if (exact.length === 1) return { task: exact[0] };
  const part = tasks.filter(t => norm(t.title).includes(n) || n.includes(norm(t.title)));
  if (part.length === 1) return { task: part[0] };
  return { error: part.length ? `Mais de uma tarefa combina com “${ref}”: ${part.map(t => `${t.title} (id ${t.id})`).join('; ')}. Use o id.` : `Nenhuma tarefa encontrada para “${ref}”. Use ver_tarefas para ver os ids.` };
}
function lastEaten(data: Data, dishId: string, before: string): string | null {
  let last: string | null = null;
  const d = data.dishes.get(dishId);
  if (d && isDate(d.lastServed) && d.lastServed < before) last = d.lastServed;
  for (const [date, p] of data.plan) {
    if (date >= before || (last && date <= last)) continue;
    const slots = p.slots || {};
    if (Object.values(slots).some((c: any) => Array.isArray(c && c.items) && c.items.includes(dishId))) last = date;
  }
  return last;
}
function schoolCfg(data: Data) {
  const c = (data.config.get('app') || {}).schoolCfg || {};
  return { slots: c.slots || { lanche_manha: true, almoco: true, lanche_tarde: true, janta: false }, days: Array.isArray(c.days) ? c.days : [1, 2, 3, 4, 5], kids: c.kids || {} };
}
function schoolText(data: Data, date: string, slot: string): string | null {
  const e = (data.school.get(date) || {}).entry; const c = schoolCfg(data);
  if (!e || !c.slots[slot] || !c.days.includes(dow(date))) return null;
  if (e.holiday) return null;
  const kids = sortByO(data.kids);
  const att = kids.filter(k => (c.kids[k.id] || {}).attends !== false);
  if (kids.length && !att.length) return null;
  if (typeof e === 'string') return slot === 'almoco' ? e : null;
  if (slot === 'almoco') { const a = e.almoco || {}; return [a.principal, a.guarnicao].filter(Boolean).join(' + ') + (a.sobremesa ? ` (sobremesa: ${a.sobremesa})` : '') || null; }
  if (slot === 'janta') return (e.janta || []).join(', ') || null;
  const v = e[slot] || {};
  const parts = (att.length ? att : [null]).map(k => { const variant = k ? ((c.kids[k.id] || {}).variant || 'regular') : 'regular'; return { k, t: (v[variant] && v[variant].length ? v[variant] : v.regular || []).join(' + ') }; });
  const uniq = new Set(parts.map(p => p.t));
  return (uniq.size <= 1 ? parts[0].t : parts.map(p => `${p.k!.name}: ${p.t}`).join(' · ')) || null;
}
function dishNames(data: Data, ids: string[]) { return ids.map(id => (data.dishes.get(id) || {}).name).filter(Boolean); }
function mealText(data: Data, date: string, slot: string): string {
  const c = ((data.plan.get(date) || {}).slots || {})[slot];
  const names = c && Array.isArray(c.items) ? dishNames(data, c.items) : [];
  const sch = schoolText(data, date, slot);
  return [sch ? `escola: ${sch}` : '', names.join(' + ')].filter(Boolean).join(' | ') || 'nada planejado';
}
function ageOf(birth: string | null, td: string, age: any): string {
  if (isDate(birth)) { const b = parse(birth!), t = parse(td); let y = t.getUTCFullYear() - b.getUTCFullYear(); if (t.getUTCMonth() < b.getUTCMonth() || (t.getUTCMonth() === b.getUTCMonth() && t.getUTCDate() < b.getUTCDate())) y--; return `${y} anos`; }
  return age != null && age !== '' ? `${age} anos` : 'idade não informada';
}

// ---------- definições das ferramentas ----------
const S = (props: Record<string, any>, required: string[] = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const date = { type: 'string', description: 'Data no formato AAAA-MM-DD' };
const slotEnum = { type: 'string', enum: SLOT_KEYS, description: 'cafe = café da manhã, lanche_manha, almoco, lanche_tarde, janta' };
const whoProp = { type: 'string', description: 'Quem: "André", "Fernanda" (ou os nomes cadastrados), "ele", "ela" ou "ambos"' };
const repeatProp = {
  type: 'object', additionalProperties: false, description: 'Repetição da tarefa',
  properties: {
    tipo: { type: 'string', enum: ['nao_repete', 'diaria', 'semanal', 'a_cada_n_dias', 'mensal'] },
    dias_da_semana: { type: 'array', items: { type: 'string', enum: DIAS }, description: 'Para tipo semanal' },
    a_cada_dias: { type: 'integer', minimum: 1, maximum: 365, description: 'Para tipo a_cada_n_dias' },
    dia_do_mes: { type: 'integer', minimum: 1, maximum: 31, description: 'Para tipo mensal' }
  },
  required: ['tipo']
};
const taskFields = {
  responsavel: whoProp, repeticao: repeatProp, prazo: { ...date, description: 'Próxima data (ou prazo, se não repete). AAAA-MM-DD' },
  urgente: { type: 'boolean' }, categoria: { type: 'string', enum: Object.keys(CATS) }, icone: { type: 'string', description: 'Um emoji' },
  refeicao: { ...slotEnum, description: 'Liga a tarefa de cozinha a uma refeição do Comelança (mostra o prato planejado)' },
  observacoes: { type: 'string' }
};

export const TOOLS = [
  { name: 'ver_tarefas', title: 'Ver tarefas da casa', annotations: { readOnlyHint: true },
    description: 'Lista as tarefas do Governança com nível de urgência (URGENTE, HOJE, SEMANA, PRÓXIMAS), prazo, repetição e responsável. Use antes de concluir ou editar, para obter o id.',
    inputSchema: S({ filtro: { type: 'string', enum: ['pendentes', 'urgentes', 'hoje', 'semana', 'proximas', 'pausadas', 'todas'], description: 'Padrão: pendentes (urgentes + hoje + semana)' } }) },
  { name: 'concluir_tarefa', title: 'Concluir tarefa', annotations: { readOnlyHint: false, destructiveHint: false },
    description: 'Marca uma tarefa como feita por André ou Fernanda, como no app (carimbo CHECK). Recorrentes vão para a próxima data; a tarefa de compras marca a lista como comprada.',
    inputSchema: S({ tarefa: { type: 'string', description: 'Id ou título da tarefa' }, quem: { ...whoProp, description: 'Quem fez: "André" ou "Fernanda" (ou "ele"/"ela")' } }, ['tarefa', 'quem']) },
  { name: 'criar_tarefa', title: 'Criar tarefa', annotations: { readOnlyHint: false, destructiveHint: false },
    description: 'Cria uma tarefa no Governança (única ou recorrente).',
    inputSchema: S({ titulo: { type: 'string' }, ...taskFields }, ['titulo']) },
  { name: 'editar_tarefa', title: 'Editar tarefa', annotations: { readOnlyHint: false, destructiveHint: true },
    description: 'Altera uma tarefa existente: título, responsável, repetição, próxima data, urgência, refeição ligada, pausar ou excluir.',
    inputSchema: S({ tarefa: { type: 'string', description: 'Id ou título' }, titulo: { type: 'string' }, ...taskFields, pausada: { type: 'boolean' }, excluir: { type: 'boolean', description: 'Exclui a tarefa (o histórico de conclusões continua)' } }, ['tarefa']) },
  { name: 'ver_concluidas', title: 'Ver tarefas concluídas', annotations: { readOnlyHint: true },
    description: 'Mostra quantas tarefas cada um concluiu e quais, no dia, na semana (domingo a sábado) ou desde o início.',
    inputSchema: S({ periodo: { type: 'string', enum: ['dia', 'semana', 'tudo'] } }) },
  { name: 'ver_cardapio', title: 'Ver cardápio', annotations: { readOnlyHint: true },
    description: 'Mostra o cardápio planejado no Comelança (café, lanches, almoço, janta), incluindo o que as crianças comem na escola e feriados.',
    inputSchema: S({ data: { ...date, description: 'Primeiro dia (padrão: hoje)' }, dias: { type: 'integer', minimum: 1, maximum: 14, description: 'Quantos dias (padrão 1)' } }) },
  { name: 'definir_refeicao', title: 'Definir refeição', annotations: { readOnlyHint: false, destructiveHint: true },
    description: 'Define os pratos de uma refeição num dia do Comelança. Os pratos precisam estar cadastrados (veja ver_pratos); lista vazia limpa a refeição.',
    inputSchema: S({ data: date, refeicao: slotEnum, pratos: { type: 'array', items: { type: 'string' }, description: 'Nomes ou ids dos pratos' }, modo: { type: 'string', enum: ['substituir', 'adicionar'] }, travar: { type: 'boolean', description: 'Trava para a sugestão automática não mudar' } }, ['data', 'refeicao', 'pratos']) },
  { name: 'ver_pratos', title: 'Ver pratos cadastrados', annotations: { readOnlyHint: true },
    description: 'Lista os pratos que as crianças gostam, com ingredientes, refeições em que costumam ser servidos, quem gosta e há quanto tempo não comem.',
    inputSchema: S({ refeicao: slotEnum, busca: { type: 'string', description: 'Parte do nome ou ingrediente' } }) },
  { name: 'ver_familia', title: 'Ver família', annotations: { readOnlyHint: true },
    description: 'Mostra as crianças (idade e alergias) e os nomes de quem faz as tarefas. Consulte antes de sugerir pratos.',
    inputSchema: S({}) },
  { name: 'ver_lista_compras', title: 'Ver lista de compras', annotations: { readOnlyHint: true },
    description: 'Mostra a lista de compras do Comelança (a comprar e comprados).', inputSchema: S({}) },
  { name: 'adicionar_compras', title: 'Adicionar à lista de compras', annotations: { readOnlyHint: false, destructiveHint: false },
    description: 'Adiciona itens à lista de compras (itens repetidos não duplicam).',
    inputSchema: S({ itens: { type: 'array', minItems: 1, items: { type: 'object', additionalProperties: false, properties: { nome: { type: 'string' }, quantidade: { type: 'string' } }, required: ['nome'] } } }, ['itens']) },
  { name: 'marcar_comprado', title: 'Marcar itens como comprados', annotations: { readOnlyHint: false, destructiveHint: false },
    description: 'Marca (ou desmarca) itens da lista de compras como comprados.',
    inputSchema: S({ itens: { type: 'array', minItems: 1, items: { type: 'string' } }, desmarcar: { type: 'boolean' } }, ['itens']) }
] as const;

// ---------- execução ----------
type Result = { text: string; isError?: boolean };
const ok = (o: any): Result => ({ text: typeof o === 'string' ? o : JSON.stringify(o, null, 1) });
const fail = (m: string): Result => ({ text: m, isError: true });

function readRepeat(r: any, current?: Repeat): Repeat | string {
  if (!r) return current || { type: 'none' };
  const map: Record<string, Repeat['type']> = { nao_repete: 'none', diaria: 'daily', semanal: 'weekly', a_cada_n_dias: 'interval', mensal: 'monthly' };
  const type = map[r.tipo]; if (!type) return 'Tipo de repetição inválido';
  const days = (r.dias_da_semana || []).map((d: string) => DIAS.indexOf(norm(d) === 'terca' ? 'terça' : norm(d) === 'sabado' ? 'sábado' : d)).filter((n: number) => n >= 0);
  if (type === 'weekly' && !days.length) return 'Informe dias_da_semana para a repetição semanal';
  return normRepeat({ type, days, every: r.a_cada_dias, dom: r.dia_do_mes });
}
function shopTaskTitle(data: Data): string {
  const n = sortByO(data.shop).filter(x => !x.done).length;
  return n ? `Fazer as compras (${n} ${n === 1 ? 'item' : 'itens'})` : 'Fazer as compras';
}

export async function callTool(env: Env, name: string, a: any): Promise<Result> {
  a = a || {};
  const td = today(env);
  const data = await loadCols(env);
  const w: Write[] = [];
  const P = people(data);
  const taskView = (t: Doc) => ({
    id: t.id, titulo: t.title, nivel: level(t, td), prazo: t.due || null, quando: dueLabel(t, td), repeticao: repeatLabel(normRepeat(t.repeat)),
    responsavel: whoName(data, t.who || 'ambos'), ...(t.meal ? { refeicao: `${SLOTS[t.meal]}: ${mealText(data, td, t.meal)}` } : {}),
    ...(t.shop ? { lista_de_compras: sortByO(data.shop).filter(x => !x.done).map(x => x.name + (x.qty ? ` (${x.qty})` : '')) } : {}),
    ...(t.notes ? { observacoes: t.notes } : {})
  });

  switch (name) {
    case 'ver_tarefas': {
      const f = a.filtro || 'pendentes';
      const order: Record<string, number> = { URGENTE: 0, HOJE: 1, SEMANA: 2, 'PRÓXIMAS': 3 };
      let list = sortByO(data.tasks);
      if (f === 'pausadas') list = list.filter(t => t.active === false);
      else if (f !== 'todas') list = list.filter(t => t.active !== false);
      const lv = (t: Doc) => level(t, td) || '';
      if (f === 'pendentes') list = list.filter(t => ['URGENTE', 'HOJE', 'SEMANA'].includes(lv(t)));
      if (f === 'urgentes') list = list.filter(t => lv(t) === 'URGENTE');
      if (f === 'hoje') list = list.filter(t => ['URGENTE', 'HOJE'].includes(lv(t)));
      if (f === 'semana') list = list.filter(t => lv(t) === 'SEMANA');
      if (f === 'proximas') list = list.filter(t => lv(t) === 'PRÓXIMAS');
      list.sort((x, y) => (order[lv(x)] ?? 9) - (order[lv(y)] ?? 9) || String(x.due || '9').localeCompare(String(y.due || '9')));
      const doneToday = sortByO(data.done).filter(d => d.date === td);
      return ok({ hoje: td, filtro: f, total: list.length, concluidas_hoje: doneToday.length, tarefas: list.map(taskView) });
    }
    case 'concluir_tarefa': {
      const who = resolveWho(data, a.quem);
      if (!who || who === 'ambos') return fail(`Diga quem fez: ${P.ele} ou ${P.ela}.`);
      const r = findTask(data, a.tarefa, true); if (r.error) return fail(r.error);
      const t = { ...r.task! };
      const rec = { id: uid('k'), taskId: t.id, title: t.title, icon: t.icon || '✅', cat: t.cat || 'outros', by: who, at: new Date().toISOString(), date: td, prevDue: t.due || null, prevActive: t.active !== false };
      const rep = normRepeat(t.repeat);
      if (rep.type === 'none') { t.active = false; t.urgent = false; }
      else { const base = t.due && t.due > td ? t.due : td; t.due = nextDue(rep, base); t.urgent = false; }
      const { id: _i, ...task } = t;
      w.push({ col: 'done', id: rec.id, data: rec }, { col: 'tasks', id: t.id, data: { ...task, id: t.id } });
      let bought = 0;
      if (t.shop) for (const x of sortByO(data.shop)) if (!x.done) { bought++; w.push({ col: 'shop', id: x.id, data: { ...x, done: true, doneAt: td } }); }
      await commit(env, w);
      return ok({ ok: true, mensagem: `“${t.title}” concluída por ${P[who]}.`, proxima_data: rep.type === 'none' ? null : t.due, itens_marcados_como_comprados: bought || undefined });
    }
    case 'criar_tarefa': {
      const title = String(a.titulo || '').trim().slice(0, 100); if (!title) return fail('Informe o título.');
      const rep = readRepeat(a.repeticao); if (typeof rep === 'string') return fail(rep);
      const who = a.responsavel ? resolveWho(data, a.responsavel) : 'ambos'; if (!who) return fail(`Responsável inválido. Use ${P.ele}, ${P.ela} ou ambos.`);
      if (a.prazo && !isDate(a.prazo)) return fail('prazo deve ser AAAA-MM-DD');
      const cat = CATS[a.categoria] ? a.categoria : (a.refeicao ? 'cozinha' : 'outros');
      const t: Doc = { id: uid('t'), title, icon: a.icone || CATS[cat], cat, who, repeat: rep, due: a.prazo || (rep.type === 'none' ? td : firstDue(rep, td)), active: true, urgent: a.urgente === true,
        meal: SLOTS[a.refeicao] ? a.refeicao : null, notes: String(a.observacoes || '').slice(0, 300), created: td, source: 'claude', shop: false, _o: maxO(data.tasks) };
      await commit(env, [{ col: 'tasks', id: t.id, data: t }]);
      return ok({ ok: true, mensagem: `Tarefa “${title}” criada.`, tarefa: taskView(t) });
    }
    case 'editar_tarefa': {
      const r = findTask(data, a.tarefa); if (r.error) return fail(r.error);
      const t = { ...r.task! };
      if (a.excluir === true) { await commit(env, [{ col: 'tasks', id: t.id, del: true }]); return ok({ ok: true, mensagem: `Tarefa “${t.title}” excluída.` }); }
      if (a.titulo) t.title = String(a.titulo).trim().slice(0, 100);
      if (a.responsavel) { const who = resolveWho(data, a.responsavel); if (!who) return fail('Responsável inválido.'); t.who = who; }
      if (a.repeticao) { const rep = readRepeat(a.repeticao); if (typeof rep === 'string') return fail(rep); t.repeat = rep; if (!a.prazo && rep.type !== 'none') t.due = firstDue(rep, td); }
      if (a.prazo !== undefined) { if (!isDate(a.prazo)) return fail('prazo deve ser AAAA-MM-DD'); t.due = a.prazo; }
      if (a.urgente !== undefined) t.urgent = !!a.urgente;
      if (a.categoria && CATS[a.categoria]) t.cat = a.categoria;
      if (a.icone) t.icon = String(a.icone).slice(0, 8);
      if (a.refeicao !== undefined) t.meal = SLOTS[a.refeicao] ? a.refeicao : null;
      if (a.observacoes !== undefined) t.notes = String(a.observacoes).slice(0, 300);
      if (a.pausada !== undefined) { const was = t.active !== false; t.active = !a.pausada; if (!was && t.active && normRepeat(t.repeat).type !== 'none' && (!t.due || t.due < td)) t.due = td; }
      await commit(env, [{ col: 'tasks', id: t.id, data: t }]);
      return ok({ ok: true, mensagem: `Tarefa “${t.title}” atualizada.`, tarefa: taskView(t) });
    }
    case 'ver_concluidas': {
      const p = a.periodo || 'dia'; const ws = weekStart(td);
      const list = sortByO(data.done).filter(d => p === 'dia' ? d.date === td : p === 'semana' ? d.date >= ws && d.date <= td : true).sort((x, y) => String(y.at).localeCompare(String(x.at)));
      const cnt = { [P.ele]: list.filter(d => d.by === 'ele').length, [P.ela]: list.filter(d => d.by === 'ela').length };
      return ok({ periodo: p, desde: p === 'dia' ? td : p === 'semana' ? ws : null, por_pessoa: cnt, concluidas: list.slice(0, 100).map(d => ({ titulo: d.title, quem: P[d.by as 'ele' | 'ela'], data: d.date, hora: String(d.at).slice(11, 16) + ' UTC' })) });
    }
    case 'ver_cardapio': {
      const start = a.data && isDate(a.data) ? a.data : td; const n = Math.max(1, Math.min(14, Number(a.dias) || 1));
      const days = Array.from({ length: n }, (_, i) => addDays(start, i)).map(d => {
        const e = (data.school.get(d) || {}).entry; const cfg = schoolCfg(data);
        const out: Doc = { data: d, dia: DIAS[dow(d)], ...(e && e.holiday && cfg.days.includes(dow(d)) ? { feriado_escolar: true } : {}) };
        for (const s of SLOT_KEYS) {
          const c = ((data.plan.get(d) || {}).slots || {})[s];
          const sch = schoolText(data, d, s); const names = c && Array.isArray(c.items) ? dishNames(data, c.items) : [];
          out[s] = { em_casa: names, ...(sch ? { na_escola: sch } : {}), ...(c && c.locked ? { travada: true } : {}) };
        }
        return out;
      });
      return ok({ hoje: td, cardapio: days });
    }
    case 'definir_refeicao': {
      if (!isDate(a.data)) return fail('data deve ser AAAA-MM-DD'); if (!SLOTS[a.refeicao]) return fail('refeição inválida');
      const dishes = sortByO(data.dishes); const ids: string[] = []; const missing: string[] = [];
      for (const ref of a.pratos || []) {
        const n = norm(ref);
        const d = dishes.find(x => x.id === ref) || dishes.find(x => norm(x.name) === n) || (dishes.filter(x => norm(x.name).includes(n)).length === 1 ? dishes.find(x => norm(x.name).includes(n)) : undefined);
        if (d) { if (!ids.includes(d.id)) ids.push(d.id); } else missing.push(ref);
      }
      if (missing.length) {
        const sug = dishes.filter(x => (x.slots || []).includes(a.refeicao)).map(x => x.name);
        return fail(`Prato(s) não encontrado(s): ${missing.join(', ')}. Pratos cadastrados para ${SLOTS[a.refeicao]}: ${sug.join(', ') || 'nenhum'}. Cadastre o prato no app antes, ou escolha um desses.`);
      }
      const plan = { ...((data.plan.get(a.data) || {}).slots || {}) };
      const cur = plan[a.refeicao] || { items: [], locked: false };
      const items = a.modo === 'adicionar' ? Array.from(new Set([...(cur.items || []), ...ids])) : ids;
      if (items.length || a.travar) plan[a.refeicao] = { items, locked: a.travar !== undefined ? !!a.travar : !!cur.locked }; else delete plan[a.refeicao];
      w.push(Object.keys(plan).length ? { col: 'plan', id: a.data, data: { slots: plan } } : { col: 'plan', id: a.data, del: true });
      await commit(env, w);
      return ok({ ok: true, mensagem: `${SLOTS[a.refeicao]} de ${a.data}: ${dishNames(data, items).join(' + ') || 'vazio'}.`, aviso: schoolText(data, a.data, a.refeicao) ? 'Neste dia essa refeição é feita na escola.' : undefined });
    }
    case 'ver_pratos': {
      const kids = new Map(sortByO(data.kids).map(k => [k.id, k.name]));
      const q = norm(a.busca);
      const list = sortByO(data.dishes).filter(d => d.status !== 'arquivado')
        .filter(d => !a.refeicao || (d.slots || []).includes(a.refeicao))
        .filter(d => !q || norm(d.name + ' ' + (d.ingredients || []).join(' ')).includes(q))
        .map(d => { const l = lastEaten(data, d.id, addDays(td, 1)); return { id: d.id, nome: d.name, ingredientes: d.ingredients || [], refeicoes: (d.slots || []).map((s: string) => SLOTS[s]), quem_gosta: (d.likedBy || []).map((k: string) => kids.get(k)).filter(Boolean), situacao: d.status || 'aprovado', ultima_vez: l, dias_sem_comer: l ? diff(l, td) : null, ...(d.notes ? { observacoes: d.notes } : {}) }; })
        .sort((x, y) => (y.dias_sem_comer ?? 9999) - (x.dias_sem_comer ?? 9999));
      return ok({ total: list.length, pratos: list });
    }
    case 'ver_familia': {
      return ok({ hoje: td, responsaveis_pelas_tarefas: { ele: P.ele, ela: P.ela },
        criancas: sortByO(data.kids).map(k => ({ nome: k.name, idade: ageOf(k.birth, td, k.age), alergias: k.allergies || [] })) });
    }
    case 'ver_lista_compras': {
      const all = sortByO(data.shop);
      return ok({ a_comprar: all.filter(x => !x.done).map(x => x.name + (x.qty ? ` (${x.qty})` : '')), comprados: all.filter(x => x.done).map(x => x.name),
        tarefa_no_governanca: sortByO(data.tasks).some(t => t.shop && t.active !== false) });
    }
    case 'adicionar_compras': {
      const all = sortByO(data.shop); let o = maxO(data.shop); const added: string[] = []; const skipped: string[] = [];
      for (const it of a.itens || []) {
        const nm = String(it.nome || '').trim().slice(0, 80); if (!nm) continue;
        const ex = all.find(x => !x.done && norm(x.name) === norm(nm));
        if (ex) { skipped.push(nm); if (it.quantidade) w.push({ col: 'shop', id: ex.id, data: { ...ex, qty: String(it.quantidade).slice(0, 30) } }); continue; }
        const x = { id: uid('s'), name: nm[0].toUpperCase() + nm.slice(1), qty: String(it.quantidade || '').slice(0, 30), done: false, source: 'manual', added: td, doneAt: null, _o: o++ };
        all.push(x); data.shop.set(x.id, x); w.push({ col: 'shop', id: x.id, data: x }); added.push(x.name);
      }
      const st = sortByO(data.tasks).find(t => t.shop && t.active !== false);
      if (st) w.push({ col: 'tasks', id: st.id, data: { ...st, title: shopTaskTitle(data) } });
      await commit(env, w);
      return ok({ ok: true, adicionados: added, ja_estavam_na_lista: skipped });
    }
    case 'marcar_comprado': {
      const all = sortByO(data.shop); const changed: string[] = []; const missing: string[] = [];
      for (const ref of a.itens || []) {
        const n = norm(ref); const x = all.find(y => y.id === ref) || all.find(y => norm(y.name) === n) || all.find(y => norm(y.name).includes(n));
        if (!x) { missing.push(ref); continue; }
        x.done = !a.desmarcar; x.doneAt = x.done ? td : null; data.shop.set(x.id, x);
        w.push({ col: 'shop', id: x.id, data: x }); changed.push(x.name);
      }
      const st = sortByO(data.tasks).find(t => t.shop && t.active !== false);
      if (st && changed.length) w.push({ col: 'tasks', id: st.id, data: { ...st, title: shopTaskTitle(data) } });
      await commit(env, w);
      return ok({ ok: true, [a.desmarcar ? 'desmarcados' : 'marcados_como_comprados']: changed, nao_encontrados: missing });
    }
  }
  return fail(`Ferramenta desconhecida: ${name}`);
}
