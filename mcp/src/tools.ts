// Ferramentas do conector do Lembrança: tarefas e listas de compras (Governança), cardápio e pratos (Comelança).
// Datas, recorrência e urgência vêm de www/js/rules.js, o mesmo arquivo que o app usa.
import '../../www/js/rules.js';
import { commit, ConflictError, loadCols, type Col, type Data, type Doc, type Env, type Write } from './store';

const R: any = (globalThis as any).LembrancaRules;
export const today = (env: Env): string => R.todayIn(env.TIMEZONE || 'America/Sao_Paulo');
const DIAS: string[] = R.DOW_NAMES;
const norm = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const uid = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- catálogos ----------
const SLOTS: Record<string, string> = { cafe: 'Café da manhã', lanche_manha: 'Lanche da manhã', almoco: 'Almoço', lanche_tarde: 'Lanche da tarde', janta: 'Janta' };
const SLOT_KEYS = Object.keys(SLOTS);
const CATS: Record<string, string> = { limpeza: '🧹', cozinha: '🍳', compras: '🛒', roupa: '🧺', jardim: '🪴', criancas: '🧸', casa: '🔧', outros: '⚙️' };
const LEVEL_LABEL: Record<string, string> = { urgente: 'URGENTE', hoje: 'HOJE', semana: 'SEMANA', depois: 'PRÓXIMAS' };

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
  if (d && R.isDate(d.lastServed) && d.lastServed < before) last = d.lastServed;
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
  if (!e || !c.slots[slot] || !c.days.includes(R.dow(date))) return null;
  if (e.holiday) return null;
  const kids = sortByO(data.kids);
  const att = kids.filter(k => (c.kids[k.id] || {}).attends !== false);
  if (kids.length && !att.length) return null;
  if (typeof e === 'string') return slot === 'almoco' ? e : null;
  if (slot === 'almoco') { const a = e.almoco || {}; const main = [a.principal, a.guarnicao].filter(Boolean).join(' + ') || a.base || ''; return main ? main + (a.sobremesa ? ` (sobremesa: ${a.sobremesa})` : '') : null; }
  if (slot === 'janta') return (e.janta || []).join(', ') || null;
  const v = e[slot] || {};
  const parts = (att.length ? att : [null]).map(k => { const variant = k ? ((c.kids[k.id] || {}).variant || 'regular') : 'regular'; return { k, t: (v[variant] && v[variant].length ? v[variant] : v.regular || []).join(' + ') }; });
  const uniq = new Set(parts.map(p => p.t));
  return (uniq.size <= 1 ? parts[0].t : parts.map(p => `${p.k!.name}: ${p.t}`).join(' · ')) || null;
}
const dishNames = (data: Data, ids: string[]) => ids.map(id => (data.dishes.get(id) || {}).name).filter(Boolean);
function mealOf(data: Data, date: string, slot: string) {
  const c = ((data.plan.get(date) || {}).slots || {})[slot];
  const names = c && Array.isArray(c.items) ? dishNames(data, c.items) : [];
  const sch = schoolText(data, date, slot);
  return { em_casa: names, ...(sch ? { na_escola: sch } : {}), ...(c && c.locked ? { travada: true } : {}) };
}
function mealText(data: Data, date: string, slot: string): string {
  const m = mealOf(data, date, slot);
  return [m.na_escola ? `escola: ${m.na_escola}` : '', m.em_casa.join(' + ')].filter(Boolean).join(' | ') || 'nada planejado';
}
function ageOf(birth: string | null, td: string, age: any): string {
  if (R.isDate(birth)) { const b = R.parse(birth), t = R.parse(td); let y = t.getUTCFullYear() - b.getUTCFullYear(); if (t.getUTCMonth() < b.getUTCMonth() || (t.getUTCMonth() === b.getUTCMonth() && t.getUTCDate() < b.getUTCDate())) y--; return `${y} anos`; }
  return age != null && age !== '' ? `${age} anos` : 'idade não informada';
}
// ---------- listas de compras (coleção "lists": documentos kind=list e kind=item) ----------
const MARKET_ID = 'Lmercado';
// lista só se vincula a tarefa da categoria Compras (como no app)
const isShopTask = (t: Doc | undefined | null) => !!t && t.cat === 'compras';
const linkedLists = (data: Data, t: Doc) => isShopTask(t) ? listDocs(data).filter(l => l.taskId === t.id) : [];
const NOT_SHOP = (t: Doc) => `“${t.title}” não é uma tarefa de compras. Listas só podem ser vinculadas a tarefas da categoria compras (mude a categoria com editar_tarefa ou crie uma tarefa de compras).`;
const listDocs = (data: Data) => sortByO(data.lists).filter(x => x.kind === 'list');
const itemDocs = (data: Data, listId?: string) => sortByO(data.lists).filter(x => x.kind === 'item' && (!listId || x.list === listId));
const pendingItems = (data: Data, listId: string) => itemDocs(data, listId).filter(x => !x.done);
const itemText = (x: Doc) => x.name + (x.qty ? ` (${x.qty})` : '');
const maxKindO = (data: Data, kind: string) => Math.max(-1, ...Array.from(data.lists.values()).filter(d => d.kind === kind).map(d => Number(d._o) || 0)) + 1;
/** Itens da lista antiga do Comelança (coleção "shop", de versões antigas do app) passam para a lista “Mercado”. */
function migrateShop(data: Data, w: Write[], td: string) {
  const old = sortByO(data.shop); if (!old.length) return;
  let L = data.lists.get(MARKET_ID);
  if (!L || L.kind !== 'list') {
    const st = sortByO(data.tasks).find(t => t.shop === true && t.active !== false);
    L = { id: MARKET_ID, kind: 'list', name: 'Mercado', icon: '🛒', taskId: st ? st.id : '', created: td, _o: maxKindO(data, 'list') };
    data.lists.set(MARKET_ID, L); w.push({ col: 'lists', id: MARKET_ID, data: L });
  }
  let o = maxKindO(data, 'item');
  for (const x of old) {
    if (!data.lists.has(x.id)) { const it = { id: x.id, kind: 'item', list: MARKET_ID, name: x.name, qty: x.qty || '', done: x.done === true, doneAt: x.doneAt || null, added: x.added || td, source: x.source === 'cardapio' ? 'cardapio' : 'manual', _o: o++ }; data.lists.set(x.id, it); w.push({ col: 'lists', id: x.id, data: it }); }
    data.shop.delete(x.id); w.push({ col: 'shop', id: x.id, del: true });
  }
}
function findList(data: Data, ref: any): { list?: Doc; error?: string } {
  const lists = listDocs(data);
  if (ref === undefined || ref === null || String(ref).trim() === '') {
    if (lists.length === 1) return { list: lists[0] };
    return { error: lists.length ? `Diga qual lista: ${lists.map(l => `${l.name} (id ${l.id})`).join('; ')}.` : 'Ainda não há listas de compras. Use criar_lista.' };
  }
  const byId = lists.find(l => l.id === ref); if (byId) return { list: byId };
  const n = norm(ref);
  const exact = lists.filter(l => norm(l.name) === n); if (exact.length === 1) return { list: exact[0] };
  const part = lists.filter(l => norm(l.name).includes(n) || n.includes(norm(l.name))); if (part.length === 1) return { list: part[0] };
  return { error: part.length ? `Mais de uma lista combina com “${ref}”: ${part.map(l => `${l.name} (id ${l.id})`).join('; ')}.` : `Nenhuma lista chamada “${ref}”. Listas: ${lists.map(l => l.name).join(', ') || 'nenhuma'}.` };
}
function newList(data: Data, w: Write[], name: string, icon: string, td: string): Doc {
  const L = { id: uid('L'), kind: 'list', name: name.slice(0, 60), icon: R.clip(icon, 4) || '🛒', taskId: '', created: td, _o: maxKindO(data, 'list') };
  data.lists.set(L.id, L); w.push({ col: 'lists', id: L.id, data: L });
  return L;
}
function addItems(data: Data, w: Write[], L: Doc, itens: any[], td: string) {
  const added: string[] = []; const skipped: string[] = []; let o = maxKindO(data, 'item');
  for (const it of itens || []) {
    const nm = String((it && typeof it === 'object' ? it.nome : it) || '').trim().slice(0, 80); if (!nm) continue;
    const qty = it && typeof it === 'object' && it.quantidade ? String(it.quantidade).slice(0, 30) : '';
    const ex = pendingItems(data, L.id).find(x => norm(x.name) === norm(nm));
    if (ex) { skipped.push(nm); if (qty) { const x: Doc = { ...ex, qty }; data.lists.set(x.id, x); w.push({ col: 'lists', id: x.id, data: x }); } continue; }
    const x = { id: uid('i'), kind: 'item', list: L.id, name: nm[0].toUpperCase() + nm.slice(1), qty, done: false, doneAt: null, added: td, source: 'manual', _o: o++ };
    data.lists.set(x.id, x); w.push({ col: 'lists', id: x.id, data: x }); added.push(x.name);
  }
  return { added, skipped };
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
const RO = { readOnlyHint: true }, W = { readOnlyHint: false, destructiveHint: false }, WD = { readOnlyHint: false, destructiveHint: true };

type ToolDef = { name: string; title: string; description: string; annotations: any; inputSchema: any; cols: readonly Col[] };
export const TOOL_DEFS: ToolDef[] = [
  { name: 'resumo_do_dia', title: 'Resumo do dia', annotations: RO, cols: ['tasks', 'done', 'config', 'plan', 'dishes', 'school', 'kids', 'shop', 'lists'],
    description: 'Tudo o que importa para um dia numa chamada: tarefas urgentes e de hoje, cardápio de hoje e de amanhã (em casa e na escola), listas de compras e quem já concluiu o quê. Ideal para um lembrete diário.',
    inputSchema: S({ data: { ...date, description: 'Padrão: hoje' } }) },
  { name: 'ver_tarefas', title: 'Ver tarefas da casa', annotations: RO, cols: ['tasks', 'done', 'config', 'plan', 'dishes', 'school', 'kids', 'shop', 'lists'],
    description: 'Lista as tarefas do Governança com nível de urgência (URGENTE, HOJE, SEMANA, PRÓXIMAS), prazo, repetição e responsável. Use antes de concluir ou editar, para obter o id.',
    inputSchema: S({ filtro: { type: 'string', enum: ['pendentes', 'urgentes', 'hoje', 'semana', 'proximas', 'pausadas', 'todas'], description: 'Padrão: pendentes (urgentes + hoje + semana)' } }) },
  { name: 'concluir_tarefa', title: 'Concluir tarefa', annotations: W, cols: ['tasks', 'config', 'shop', 'lists'],
    description: 'Marca uma tarefa como feita por André ou Fernanda, como no app (carimbo CHECK). Recorrentes vão para a próxima data; os itens pendentes das listas de compras vinculadas à tarefa ficam marcados como comprados.',
    inputSchema: S({ tarefa: { type: 'string', description: 'Id ou título da tarefa' }, quem: { ...whoProp, description: 'Quem fez: "André" ou "Fernanda" (ou "ele"/"ela")' } }, ['tarefa', 'quem']) },
  { name: 'adiar_tarefa', title: 'Adiar ou pular tarefa', annotations: W, cols: ['tasks'],
    description: 'Sem registrar conclusão: "pular" leva uma tarefa recorrente para a próxima vez; "amanha" adia um dia; "data" leva para uma data escolhida.',
    inputSchema: S({ tarefa: { type: 'string', description: 'Id ou título' }, modo: { type: 'string', enum: ['pular', 'amanha', 'data'] }, data: date }, ['tarefa', 'modo']) },
  { name: 'desfazer_conclusao', title: 'Desfazer conclusão', annotations: WD, cols: ['tasks', 'done', 'shop', 'lists', 'config'],
    description: 'Desfaz a conclusão mais recente de uma tarefa (ou uma conclusão pelo id), restaurando a data, a urgência e os itens de compras.',
    inputSchema: S({ tarefa: { type: 'string', description: 'Id ou título da tarefa (desfaz a última conclusão dela)' }, conclusao_id: { type: 'string' } }) },
  { name: 'criar_tarefa', title: 'Criar tarefa', annotations: W, cols: ['tasks', 'config', 'shop', 'lists'],
    description: 'Cria uma tarefa no Governança (única ou recorrente). Com "lista", já vincula uma lista de compras à tarefa (que fica na categoria compras).',
    inputSchema: S({ titulo: { type: 'string' }, ...taskFields, lista: { type: 'string', description: 'Nome ou id de uma lista de compras para vincular a esta tarefa' } }, ['titulo']) },
  { name: 'editar_tarefa', title: 'Editar tarefa', annotations: WD, cols: ['tasks', 'config', 'plan', 'dishes', 'school', 'kids', 'shop', 'lists'],
    description: 'Altera uma tarefa existente: título, responsável, repetição, próxima data, urgência, refeição ligada, pausar ou excluir.',
    inputSchema: S({ tarefa: { type: 'string', description: 'Id ou título' }, titulo: { type: 'string' }, ...taskFields, pausada: { type: 'boolean' }, excluir: { type: 'boolean', description: 'Exclui a tarefa (o histórico de conclusões continua)' } }, ['tarefa']) },
  { name: 'ver_concluidas', title: 'Ver tarefas concluídas', annotations: RO, cols: ['done', 'config'],
    description: 'Mostra quantas tarefas cada um concluiu e quais, no dia, na semana (domingo a sábado) ou desde o início.',
    inputSchema: S({ periodo: { type: 'string', enum: ['dia', 'semana', 'tudo'] } }) },
  { name: 'ver_cardapio', title: 'Ver cardápio', annotations: RO, cols: ['plan', 'dishes', 'school', 'config', 'kids'],
    description: 'Mostra o cardápio planejado no Comelança (café, lanches, almoço, janta), incluindo o que as crianças comem na escola e feriados.',
    inputSchema: S({ data: { ...date, description: 'Primeiro dia (padrão: hoje)' }, dias: { type: 'integer', minimum: 1, maximum: 14, description: 'Quantos dias (padrão 1)' } }) },
  { name: 'definir_refeicao', title: 'Definir refeição', annotations: WD, cols: ['plan', 'dishes', 'school', 'config', 'kids'],
    description: 'Define os pratos de uma refeição num dia do Comelança. Os pratos precisam estar cadastrados (ver_pratos ou criar_prato); lista vazia limpa a refeição.',
    inputSchema: S({ data: date, refeicao: slotEnum, pratos: { type: 'array', items: { type: 'string' }, description: 'Nomes ou ids dos pratos' }, modo: { type: 'string', enum: ['substituir', 'adicionar'] }, travar: { type: 'boolean', description: 'Trava para a sugestão automática não mudar' } }, ['data', 'refeicao', 'pratos']) },
  { name: 'ver_pratos', title: 'Ver pratos cadastrados', annotations: RO, cols: ['dishes', 'plan', 'kids'],
    description: 'Lista os pratos que as crianças gostam, com ingredientes, refeições em que costumam ser servidos, quem gosta e há quanto tempo não comem.',
    inputSchema: S({ refeicao: slotEnum, busca: { type: 'string', description: 'Parte do nome ou ingrediente' } }) },
  { name: 'criar_prato', title: 'Cadastrar prato', annotations: W, cols: ['dishes', 'kids'],
    description: 'Cadastra um prato novo no Comelança (por padrão "para testar"). Confira alergias em ver_familia antes.',
    inputSchema: S({ nome: { type: 'string' }, ingredientes: { type: 'array', items: { type: 'string' } }, refeicoes: { type: 'array', minItems: 1, items: slotEnum },
      quem_gosta: { type: 'array', items: { type: 'string' }, description: 'Nomes das crianças (padrão: todas)' }, situacao: { type: 'string', enum: ['aprovado', 'testar'] }, observacoes: { type: 'string' } }, ['nome', 'refeicoes']) },
  { name: 'ver_familia', title: 'Ver família', annotations: RO, cols: ['kids', 'config'],
    description: 'Mostra as crianças (idade e alergias) e os nomes de quem faz as tarefas. Consulte antes de sugerir pratos.',
    inputSchema: S({}) },
  { name: 'ver_lista_compras', title: 'Ver listas de compras', annotations: RO, cols: ['shop', 'lists', 'tasks'],
    description: 'Mostra as listas de compras do Governança (mercado, farmácia, casa…): itens a comprar e comprados e a tarefa vinculada a cada lista, com a data.',
    inputSchema: S({ lista: { type: 'string', description: 'Nome ou id de uma lista (padrão: todas)' } }) },
  { name: 'criar_lista', title: 'Criar lista de compras', annotations: W, cols: ['shop', 'lists', 'tasks'],
    description: 'Cria uma lista de compras no Governança (de qualquer tipo de item), opcionalmente com itens e já vinculada a uma tarefa.',
    inputSchema: S({ nome: { type: 'string' }, icone: { type: 'string', description: 'Um emoji (padrão 🛒)' }, itens: { type: 'array', items: { type: 'string' } }, tarefa: { type: 'string', description: 'Id ou título de uma tarefa para vincular' } }, ['nome']) },
  { name: 'vincular_lista', title: 'Vincular lista a uma tarefa', annotations: W, cols: ['shop', 'lists', 'tasks'],
    description: 'Vincula uma lista de compras a uma tarefa da categoria compras (a lista aparece no card da tarefa e, ao concluí-la, os itens são marcados como comprados), ou desvincula.',
    inputSchema: S({ lista: { type: 'string', description: 'Nome ou id da lista (ex.: Mercado, Farmácia). Pode omitir se só houver uma.' }, tarefa: { type: 'string', description: 'Id ou título da tarefa' }, desvincular: { type: 'boolean' } }, ['lista']) },
  { name: 'adicionar_compras', title: 'Adicionar itens a uma lista de compras', annotations: W, cols: ['shop', 'lists', 'tasks'],
    description: 'Adiciona itens a uma lista de compras (itens repetidos não duplicam). Se a lista indicada não existir, ela é criada.',
    inputSchema: S({ lista: { type: 'string', description: 'Nome ou id da lista (ex.: Mercado, Farmácia). Pode omitir se só houver uma.' }, itens: { type: 'array', minItems: 1, items: { type: 'object', additionalProperties: false, properties: { nome: { type: 'string' }, quantidade: { type: 'string' } }, required: ['nome'] } } }, ['itens']) },
  { name: 'marcar_comprado', title: 'Marcar itens como comprados', annotations: W, cols: ['shop', 'lists', 'tasks'],
    description: 'Marca (ou desmarca) itens como comprados. Sem "lista", procura em todas as listas.',
    inputSchema: S({ lista: { type: 'string', description: 'Nome ou id da lista (ex.: Mercado, Farmácia). Pode omitir se só houver uma.' }, itens: { type: 'array', minItems: 1, items: { type: 'string' } }, desmarcar: { type: 'boolean' } }, ['itens']) },
  { name: 'remover_compras', title: 'Remover itens de uma lista de compras', annotations: WD, cols: ['shop', 'lists', 'tasks'],
    description: 'Remove itens de uma lista de compras, ou limpa os já comprados. Sem "lista", procura em todas as listas.',
    inputSchema: S({ lista: { type: 'string', description: 'Nome ou id da lista (ex.: Mercado, Farmácia). Pode omitir se só houver uma.' }, itens: { type: 'array', items: { type: 'string' } }, limpar_comprados: { type: 'boolean' } }) }
];
export const TOOLS = TOOL_DEFS.map(({ cols, ...t }) => t);

// ---------- execução ----------
type Result = { text: string; isError?: boolean };
const ok = (o: any): Result => ({ text: typeof o === 'string' ? o : JSON.stringify(o, null, 1) });
const fail = (m: string): Result => ({ text: m, isError: true });

function readRepeat(r: any, td: string, current?: any): any | string {
  if (!r) return current || { type: 'none' };
  const map: Record<string, string> = { nao_repete: 'none', diaria: 'daily', semanal: 'weekly', a_cada_n_dias: 'interval', mensal: 'monthly' };
  const type = map[r.tipo]; if (!type) return 'Tipo de repetição inválido';
  const days = (r.dias_da_semana || []).map((d: string) => DIAS.findIndex(x => norm(x) === norm(d))).filter((n: number) => n >= 0);
  if (type === 'weekly' && !days.length) return 'Informe dias_da_semana para a repetição semanal';
  return R.normRepeat({ type, days, every: r.a_cada_dias, dom: r.dia_do_mes }, td);
}

export async function callTool(env: Env, name: string, a: any): Promise<Result> {
  const def = TOOL_DEFS.find(t => t.name === name); if (!def) return fail(`Ferramenta desconhecida: ${name}`);
  // Se outro aparelho mudar um documento entre a leitura e a gravação, relê e tenta de novo
  for (let attempt = 0; ; attempt++) {
    try { return await run(env, def, a || {}); }
    catch (e) { if (e instanceof ConflictError && attempt < 3) continue; if (e instanceof ConflictError) return fail('Os dados mudaram no celular enquanto eu gravava. Tente de novo.'); throw e; }
  }
}

async function run(env: Env, def: ToolDef, a: any): Promise<Result> {
  const td = today(env);
  const data = await loadCols(env, def.cols);
  const w: Write[] = [];
  const P = people(data);
  const save = () => commit(env, w, data);
  const listsDenied = data.denied.has('lists');
  if (def.cols.includes('shop') && def.cols.includes('lists') && !listsDenied) migrateShop(data, w, td); // só é gravado se a ferramenta gravar algo
  if (listsDenied && ['criar_lista', 'vincular_lista', 'adicionar_compras', 'marcar_comprado', 'remover_compras'].includes(def.name))
    return fail('As listas de compras ainda não estão liberadas nas regras do Firestore (falta incluir "lists" em colecaoDoApp). Peça para atualizar as regras no Firebase Console.');
  const taskView = (t: Doc) => ({
    id: t.id, titulo: t.title, nivel: LEVEL_LABEL[R.level(t, td) || ''] || null, prazo: t.due || null, quando: R.dueLabel(t, td), repeticao: R.repeatLabel(R.normRepeat(t.repeat, td)),
    responsavel: whoName(data, t.who || 'ambos'), ...(t.meal ? { refeicao: `${SLOTS[t.meal]}: ${mealText(data, td, t.meal)}` } : {}),
    ...(linkedLists(data, t).length ? { listas_de_compras: Object.fromEntries(linkedLists(data, t).map(l => [l.name, pendingItems(data, l.id).map(itemText)])) } : {}),
    ...(t.notes ? { observacoes: t.notes } : {})
  });
  const lv = (t: Doc) => R.level(t, td) || '';
  const order: Record<string, number> = { urgente: 0, hoje: 1, semana: 2, depois: 3 };
  const byUrgency = (x: Doc, y: Doc) => (order[lv(x)] ?? 9) - (order[lv(y)] ?? 9) || String(x.due || '9').localeCompare(String(y.due || '9'));

  switch (def.name) {
    case 'resumo_do_dia': {
      const d = a.data && R.isDate(a.data) ? a.data : td; const amanha = R.addDays(d, 1);
      const tasks = sortByO(data.tasks).filter(t => ['urgente', 'hoje'].includes(lv(t))).sort(byUrgency);
      const done = sortByO(data.done).filter(x => x.date === d);
      const e = (data.school.get(d) || {}).entry;
      return ok({
        data: d, dia: DIAS[R.dow(d)], ...(e && e.holiday && schoolCfg(data).days.includes(R.dow(d)) ? { feriado_escolar: true } : {}),
        tarefas_urgentes_e_de_hoje: tasks.map(taskView),
        concluidas_hoje: { [P.ele]: done.filter(x => x.by === 'ele').map(x => x.title), [P.ela]: done.filter(x => x.by === 'ela').map(x => x.title) },
        cardapio_hoje: Object.fromEntries(SLOT_KEYS.map(s => [s, mealOf(data, d, s)])),
        cardapio_amanha: Object.fromEntries(SLOT_KEYS.map(s => [s, mealOf(data, amanha, s)])),
        refeicoes_sem_plano_hoje: SLOT_KEYS.filter(s => { const m = mealOf(data, d, s); return !m.em_casa.length && !m.na_escola; }).map(s => SLOTS[s]),
        listas_de_compras: Object.fromEntries(listDocs(data).filter(l => pendingItems(data, l.id).length).map(l => [l.name, pendingItems(data, l.id).map(itemText)]))
      });
    }
    case 'ver_tarefas': {
      const f = a.filtro || 'pendentes';
      let list = sortByO(data.tasks);
      if (f === 'pausadas') list = list.filter(t => t.active === false);
      else if (f !== 'todas') list = list.filter(t => t.active !== false);
      if (f === 'pendentes') list = list.filter(t => ['urgente', 'hoje', 'semana'].includes(lv(t)));
      if (f === 'urgentes') list = list.filter(t => lv(t) === 'urgente');
      if (f === 'hoje') list = list.filter(t => ['urgente', 'hoje'].includes(lv(t)));
      if (f === 'semana') list = list.filter(t => lv(t) === 'semana');
      if (f === 'proximas') list = list.filter(t => lv(t) === 'depois');
      list.sort(byUrgency);
      return ok({ hoje: td, filtro: f, total: list.length, concluidas_hoje: sortByO(data.done).filter(d => d.date === td).length, tarefas: list.map(taskView) });
    }
    case 'concluir_tarefa': {
      const who = resolveWho(data, a.quem);
      if (!who || who === 'ambos') return fail(`Diga quem fez: ${P.ele} ou ${P.ela}.`);
      const r = findTask(data, a.tarefa, true); if (r.error) return fail(r.error);
      const t = { ...r.task! };
      const rep = R.normRepeat(t.repeat, td);
      const rec: Doc = { id: uid('k'), taskId: t.id, title: t.title, icon: t.icon || '✅', cat: t.cat || 'outros', by: who, at: new Date().toISOString(), date: td, prevDue: t.due || null, prevActive: t.active !== false, prevUrgent: t.urgent === true };
      if (rep.type === 'none') { t.active = false; t.urgent = false; } else { t.due = R.dueAfterDone(rep, t.due, td); t.urgent = false; }
      const bought: string[] = [];
      for (const l of linkedLists(data, t)) for (const x of pendingItems(data, l.id)) { bought.push(x.id); w.push({ col: 'lists', id: x.id, data: { ...x, done: true, doneAt: td } }); }
      if (bought.length) rec.shopIds = bought;
      w.push({ col: 'done', id: rec.id, data: rec }, { col: 'tasks', id: t.id, data: t });
      await save();
      return ok({ ok: true, mensagem: `“${t.title}” concluída por ${P[who]}.`, proxima_data: rep.type === 'none' ? null : t.due, itens_marcados_como_comprados: rec.shopIds ? rec.shopIds.length : undefined, conclusao_id: rec.id });
    }
    case 'adiar_tarefa': {
      const r = findTask(data, a.tarefa, true); if (r.error) return fail(r.error);
      const t = { ...r.task! }; const rep = R.normRepeat(t.repeat, td); const from = t.due && t.due > td ? t.due : td;
      if (a.modo === 'pular') { if (rep.type === 'none') return fail('Esta tarefa não repete; use modo "amanha" ou "data".'); t.due = R.nextDue(rep, from); }
      else if (a.modo === 'amanha') t.due = R.addDays(from, 1);
      else { if (!R.isDate(a.data) || a.data < td) return fail('Informe uma data válida (AAAA-MM-DD), de hoje em diante.'); t.due = a.data; }
      t.urgent = false;
      w.push({ col: 'tasks', id: t.id, data: t }); await save();
      return ok({ ok: true, mensagem: `“${t.title}” agora é para ${R.dueLabel(t, td)}.`, prazo: t.due });
    }
    case 'desfazer_conclusao': {
      const all = sortByO(data.done).sort((x, y) => String(y.at).localeCompare(String(x.at)));
      let d: Doc | undefined;
      if (a.conclusao_id) d = all.find(x => x.id === a.conclusao_id);
      else if (a.tarefa) { const r = findTask(data, a.tarefa); if (r.error) return fail(r.error); d = all.find(x => x.taskId === r.task!.id); }
      if (!d) return fail('Não encontrei essa conclusão. Use ver_concluidas.');
      const t = data.tasks.get(d.taskId);
      const later = all.filter(x => x.taskId === d!.taskId && String(x.at) > String(d!.at)).length;
      if (t && !later) w.push({ col: 'tasks', id: d.taskId, data: { ...t, id: d.taskId, due: d.prevDue ?? null, active: d.prevActive !== false, urgent: d.prevUrgent === true } });
      for (const sid of d.shopIds || []) { const x = data.lists.get(sid); if (x && x.kind === 'item') w.push({ col: 'lists', id: sid, data: { ...x, id: sid, done: false, doneAt: null } }); }
      w.push({ col: 'done', id: d.id, del: true }); await save();
      return ok({ ok: true, mensagem: `Conclusão de “${d.title}” por ${P[d.by as 'ele' | 'ela']} desfeita.` });
    }
    case 'criar_tarefa': {
      const title = String(a.titulo || '').trim().slice(0, 100); if (!title) return fail('Informe o título.');
      const rep = readRepeat(a.repeticao, td); if (typeof rep === 'string') return fail(rep);
      const who = a.responsavel ? resolveWho(data, a.responsavel) : 'ambos'; if (!who) return fail(`Responsável inválido. Use ${P.ele}, ${P.ela} ou ambos.`);
      if (a.prazo && !R.isDate(a.prazo)) return fail('prazo deve ser uma data válida AAAA-MM-DD');
      if (a.lista && a.categoria && a.categoria !== 'compras') return fail('Uma tarefa com lista de compras precisa ser da categoria compras.');
      const cat = a.lista ? 'compras' : CATS[a.categoria] ? a.categoria : (a.refeicao ? 'cozinha' : 'outros');
      const t: Doc = { id: uid('t'), title, icon: R.clip(a.icone, 4) || CATS[cat], cat, who, repeat: rep, due: a.prazo || (rep.type === 'none' ? td : R.firstDue(rep, td)), active: true, urgent: a.urgente === true,
        meal: SLOTS[a.refeicao] ? a.refeicao : null, notes: String(a.observacoes || '').slice(0, 300), created: td, source: 'claude', _o: maxO(data.tasks) };
      let linked = '';
      if (a.lista && listsDenied) return fail('As listas de compras ainda não estão liberadas nas regras do Firestore.');
      if (a.lista) { const r = findList(data, a.lista); if (r.error) return fail(r.error); const L: Doc = { ...r.list!, taskId: t.id }; data.lists.set(L.id, L); w.push({ col: 'lists', id: L.id, data: L }); linked = L.name; }
      data.tasks.set(t.id, t);
      w.push({ col: 'tasks', id: t.id, data: t }); await save();
      return ok({ ok: true, mensagem: `Tarefa “${title}” criada${linked ? ` e vinculada à lista “${linked}”` : ''}.`, tarefa: taskView(t) });
    }
    case 'editar_tarefa': {
      const r = findTask(data, a.tarefa); if (r.error) return fail(r.error);
      const t = { ...r.task! };
      if (a.excluir === true) {
        w.push({ col: 'tasks', id: t.id, del: true });
        for (const l of listDocs(data).filter(l => l.taskId === t.id)) w.push({ col: 'lists', id: l.id, data: { ...l, taskId: '' } });
        await save(); return ok({ ok: true, mensagem: `Tarefa “${t.title}” excluída.` }); }
      if (a.titulo) t.title = String(a.titulo).trim().slice(0, 100);
      if (a.responsavel) { const who = resolveWho(data, a.responsavel); if (!who) return fail('Responsável inválido.'); t.who = who; }
      if (a.repeticao) { const rep = readRepeat(a.repeticao, td); if (typeof rep === 'string') return fail(rep); t.repeat = rep; if (!a.prazo && rep.type !== 'none') t.due = R.firstDue(rep, td); }
      if (a.prazo !== undefined) { if (!R.isDate(a.prazo)) return fail('prazo deve ser uma data válida AAAA-MM-DD'); t.due = a.prazo; }
      if (a.urgente !== undefined) t.urgent = !!a.urgente;
      if (a.categoria && CATS[a.categoria]) t.cat = a.categoria;
      if (a.icone) t.icon = R.clip(a.icone, 4);
      if (a.refeicao !== undefined) t.meal = SLOTS[a.refeicao] ? a.refeicao : null;
      if (a.observacoes !== undefined) t.notes = String(a.observacoes).slice(0, 300);
      if (a.pausada !== undefined) { const was = t.active !== false; t.active = !a.pausada; if (!was && t.active && R.normRepeat(t.repeat, td).type !== 'none' && (!t.due || t.due < td)) t.due = td; }
      const freed = t.cat === 'compras' ? [] : listDocs(data).filter(l => l.taskId === t.id);
      for (const l of freed) { const nl = { ...l, taskId: '' }; data.lists.set(l.id, nl); w.push({ col: 'lists', id: l.id, data: nl }); }
      w.push({ col: 'tasks', id: t.id, data: t }); await save();
      return ok({ ok: true, mensagem: `Tarefa “${t.title}” atualizada.${freed.length ? ` Como não é mais de compras, ${freed.map(l => `“${l.name}”`).join(', ')} foi desvinculada.` : ''}`, tarefa: taskView(t) });
    }
    case 'ver_concluidas': {
      const p = a.periodo || 'dia'; const ws = R.weekStart(td);
      const list = sortByO(data.done).filter(d => p === 'dia' ? d.date === td : p === 'semana' ? d.date >= ws && d.date <= td : true).sort((x, y) => String(y.at).localeCompare(String(x.at)));
      const hora = (at: string) => { try { return new Intl.DateTimeFormat('pt-BR', { timeZone: env.TIMEZONE || 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(at)); } catch { return ''; } };
      return ok({ periodo: p, desde: p === 'dia' ? td : p === 'semana' ? ws : null, por_pessoa: { [P.ele]: list.filter(d => d.by === 'ele').length, [P.ela]: list.filter(d => d.by === 'ela').length },
        concluidas: list.slice(0, 100).map(d => ({ id: d.id, titulo: d.title, quem: P[d.by as 'ele' | 'ela'], data: d.date, hora: hora(d.at) })) });
    }
    case 'ver_cardapio': {
      const start = a.data && R.isDate(a.data) ? a.data : td; const n = Math.max(1, Math.min(14, Number(a.dias) || 1));
      const days = Array.from({ length: n }, (_, i) => R.addDays(start, i)).map((d: string) => {
        const e = (data.school.get(d) || {}).entry; const cfg = schoolCfg(data);
        return { data: d, dia: DIAS[R.dow(d)], ...(e && e.holiday && cfg.days.includes(R.dow(d)) ? { feriado_escolar: true } : {}), ...Object.fromEntries(SLOT_KEYS.map(s => [s, mealOf(data, d, s)])) };
      });
      return ok({ hoje: td, cardapio: days });
    }
    case 'definir_refeicao': {
      if (!R.isDate(a.data)) return fail('data deve ser uma data válida AAAA-MM-DD'); if (!SLOTS[a.refeicao]) return fail('refeição inválida');
      const dishes = sortByO(data.dishes); const ids: string[] = []; const missing: string[] = [];
      for (const ref of a.pratos || []) {
        const n = norm(ref); const part = dishes.filter(x => norm(x.name).includes(n));
        const d = dishes.find(x => x.id === ref) || dishes.find(x => norm(x.name) === n) || (part.length === 1 ? part[0] : undefined);
        if (d) { if (!ids.includes(d.id)) ids.push(d.id); } else missing.push(ref);
      }
      if (missing.length) {
        const sug = dishes.filter(x => (x.slots || []).includes(a.refeicao)).map(x => x.name);
        return fail(`Prato(s) não encontrado(s): ${missing.join(', ')}. Pratos cadastrados para ${SLOTS[a.refeicao]}: ${sug.join(', ') || 'nenhum'}. Use criar_prato para cadastrar um novo.`);
      }
      const plan = { ...((data.plan.get(a.data) || {}).slots || {}) };
      const cur = plan[a.refeicao] || { items: [], locked: false };
      const items = a.modo === 'adicionar' ? Array.from(new Set([...(cur.items || []), ...ids])) : ids;
      if (items.length || a.travar) plan[a.refeicao] = { items, locked: a.travar !== undefined ? !!a.travar : !!cur.locked }; else delete plan[a.refeicao];
      w.push(Object.keys(plan).length ? { col: 'plan', id: a.data, data: { slots: plan } } : { col: 'plan', id: a.data, del: true });
      await save();
      return ok({ ok: true, mensagem: `${SLOTS[a.refeicao]} de ${a.data}: ${dishNames(data, items).join(' + ') || 'vazio'}.`, aviso: schoolText(data, a.data, a.refeicao) ? 'Neste dia essa refeição é feita na escola.' : undefined });
    }
    case 'ver_pratos': {
      const kids = new Map(sortByO(data.kids).map(k => [k.id, k.name]));
      const q = norm(a.busca);
      const list = sortByO(data.dishes).filter(d => d.status !== 'arquivado')
        .filter(d => !a.refeicao || (d.slots || []).includes(a.refeicao))
        .filter(d => !q || norm(d.name + ' ' + (d.ingredients || []).join(' ')).includes(q))
        .map(d => { const l = lastEaten(data, d.id, R.addDays(td, 1)); return { id: d.id, nome: d.name, ingredientes: d.ingredients || [], refeicoes: (d.slots || []).map((s: string) => SLOTS[s]), quem_gosta: (d.likedBy || []).map((k: string) => kids.get(k)).filter(Boolean), situacao: d.status || 'aprovado', ultima_vez: l, dias_sem_comer: l ? R.diffDays(l, td) : null, ...(d.notes ? { observacoes: d.notes } : {}) }; })
        .sort((x, y) => (y.dias_sem_comer ?? 9999) - (x.dias_sem_comer ?? 9999));
      return ok({ total: list.length, pratos: list });
    }
    case 'criar_prato': {
      const nome = String(a.nome || '').trim().slice(0, 120); if (!nome) return fail('Informe o nome do prato.');
      if (sortByO(data.dishes).some(d => norm(d.name) === norm(nome))) return fail(`Já existe um prato chamado “${nome}”.`);
      const slots = (a.refeicoes || []).filter((s: string) => SLOTS[s]); if (!slots.length) return fail('Informe pelo menos uma refeição.');
      const kids = sortByO(data.kids); const liked: string[] = []; const unknown: string[] = [];
      for (const n of (a.quem_gosta && a.quem_gosta.length ? a.quem_gosta : kids.map(k => k.name))) { const k = kids.find(x => norm(x.name) === norm(n)); if (k) liked.push(k.id); else unknown.push(n); }
      if (unknown.length) return fail(`Criança(s) não cadastrada(s): ${unknown.join(', ')}. Use ver_familia.`);
      const d: Doc = { id: uid('d'), name: nome[0].toUpperCase() + nome.slice(1), ingredients: (a.ingredientes || []).map((x: string) => String(x).toLowerCase().trim().slice(0, 60)).filter(Boolean),
        slots, likedBy: liked, notes: String(a.observacoes || '').slice(0, 500), variations: {}, status: a.situacao === 'aprovado' ? 'aprovado' : 'testar', lastServed: null, source: 'claude', url: '', pendingLikes: [], likesExplicit: !!(a.quem_gosta && a.quem_gosta.length), _o: maxO(data.dishes) };
      w.push({ col: 'dishes', id: d.id, data: d }); await save();
      return ok({ ok: true, mensagem: `Prato “${d.name}” cadastrado (${d.status === 'testar' ? 'para testar' : 'aprovado'}).`, id: d.id });
    }
    case 'ver_familia':
      return ok({ hoje: td, responsaveis_pelas_tarefas: { ele: P.ele, ela: P.ela }, criancas: sortByO(data.kids).map(k => ({ nome: k.name, idade: ageOf(k.birth, td, k.age), alergias: k.allergies || [] })) });
    case 'ver_lista_compras': {
      const view = (l: Doc) => {
        const t = l.taskId ? data.tasks.get(l.taskId) : null; const items = itemDocs(data, l.id);
        return { id: l.id, lista: `${l.icon || '🛒'} ${l.name}`, a_comprar: items.filter(x => !x.done).map(itemText), comprados: items.filter(x => x.done).map(x => x.name),
          tarefa_vinculada: t && t.active !== false && isShopTask(t) ? { id: l.taskId, titulo: t.title, prazo: t.due || null, quando: R.dueLabel(t, td) } : null };
      };
      if (a.lista) { const r = findList(data, a.lista); if (r.error) return fail(r.error); return ok(view(r.list!)); }
      const lists = listDocs(data);
      return ok({ hoje: td, total: lists.length, listas: lists.map(view), ...(lists.length ? {} : { dica: 'Nenhuma lista ainda. Use criar_lista.' }) });
    }
    case 'criar_lista': {
      const nome = String(a.nome || '').trim(); if (!nome) return fail('Informe o nome da lista.');
      if (listDocs(data).some(l => norm(l.name) === norm(nome))) return fail(`Já existe uma lista “${nome}”. Use adicionar_compras.`);
      let t: Doc | undefined;
      if (a.tarefa) { const r = findTask(data, a.tarefa, true); if (r.error) return fail(r.error); t = r.task; if (!isShopTask(t)) return fail(NOT_SHOP(t!)); }
      const L = newList(data, w, nome, a.icone || '🛒', td);
      if (t) { L.taskId = t.id; }
      const { added } = addItems(data, w, L, a.itens || [], td);
      await save();
      return ok({ ok: true, mensagem: `Lista “${L.name}” criada${added.length ? ` com ${added.length} ${added.length === 1 ? 'item' : 'itens'}` : ''}${t ? ` e vinculada a “${t.title}”` : ''}.`, id: L.id });
    }
    case 'vincular_lista': {
      const r = findList(data, a.lista); if (r.error) return fail(r.error);
      const L = { ...r.list! };
      if (a.desvincular) { L.taskId = ''; w.push({ col: 'lists', id: L.id, data: L }); await save(); return ok({ ok: true, mensagem: `Lista “${L.name}” desvinculada.` }); }
      if (!a.tarefa) return fail('Informe a tarefa (ou desvincular: true).');
      const rt = findTask(data, a.tarefa, true); if (rt.error) return fail(rt.error);
      if (!isShopTask(rt.task)) return fail(NOT_SHOP(rt.task!));
      L.taskId = rt.task!.id; w.push({ col: 'lists', id: L.id, data: L }); await save();
      return ok({ ok: true, mensagem: `Lista “${L.name}” vinculada a “${rt.task!.title}” (${R.dueLabel(rt.task!, td)}).` });
    }
    case 'adicionar_compras': {
      let L: Doc | undefined; let created = false;
      if (a.lista) { const r = findList(data, a.lista); if (r.list) L = r.list; else if (/Nenhuma lista/.test(r.error || '')) { L = newList(data, w, String(a.lista).trim(), '🛒', td); created = true; } else return fail(r.error!); }
      else { const lists = listDocs(data); if (!lists.length) { L = newList(data, w, 'Mercado', '🛒', td); created = true; } else { const r = findList(data, undefined); if (r.error) return fail(r.error); L = r.list; } }
      const { added, skipped } = addItems(data, w, L!, a.itens, td);
      await save();
      return ok({ ok: true, lista: L!.name, ...(created ? { lista_criada: true } : {}), adicionados: added, ja_estavam_na_lista: skipped });
    }
    case 'marcar_comprado':
    case 'remover_compras': {
      let pool = itemDocs(data);
      if (a.lista) { const r = findList(data, a.lista); if (r.error) return fail(r.error); pool = itemDocs(data, r.list!.id); }
      const changed: string[] = []; const missing: string[] = [];
      const find = (ref: string, pend?: boolean) => {
        const n = norm(ref); if (!n) return undefined;
        const c = pool.filter(y => pend === undefined || !y.done === pend);
        const part = c.filter(y => norm(y.name).includes(n));
        return c.find(y => y.id === ref) || c.find(y => norm(y.name) === n) || (part.length === 1 ? part[0] : undefined);
      };
      if (def.name === 'marcar_comprado') {
        for (const ref of a.itens || []) {
          const x = find(ref, !a.desmarcar) || find(ref); if (!x) { missing.push(ref); continue; }
          const nx = { ...x, done: !a.desmarcar, doneAt: a.desmarcar ? null : td }; data.lists.set(x.id, nx); pool = pool.map(y => y.id === x.id ? nx : y);
          w.push({ col: 'lists', id: x.id, data: nx }); changed.push(x.name);
        }
        await save();
        return ok({ ok: true, [a.desmarcar ? 'desmarcados' : 'marcados_como_comprados']: changed, nao_encontrados: missing });
      }
      const gone = new Set<string>();
      const kill = (x: Doc) => { if (gone.has(x.id)) return; gone.add(x.id); changed.push(x.name); data.lists.delete(x.id); pool = pool.filter(y => y.id !== x.id); w.push({ col: 'lists', id: x.id, del: true }); };
      if (a.limpar_comprados) pool.filter(x => x.done).forEach(kill);
      for (const ref of a.itens || []) { const n = norm(ref); const x = n ? pool.find(y => y.id === ref) || pool.find(y => norm(y.name) === n) : undefined; if (x) kill(x); else missing.push(ref); }
      if (!changed.length && !missing.length) return fail('Informe itens ou limpar_comprados.');
      await save();
      return ok({ ok: true, removidos: changed, nao_encontrados: missing });
    }
  }
  return fail(`Ferramenta desconhecida: ${def.name}`);
}
