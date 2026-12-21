/* Regras compartilhadas do Lembrança: datas, recorrência e urgência das tarefas.
 * Usado pelo app (www/js/governanca.js) e pelo conector do Claude (mcp/src/tools.ts),
 * para os dois concordarem sobre o que é "hoje", "atrasada" e a próxima data de cada tarefa.
 * Datas são textos AAAA-MM-DD; as contas são feitas em UTC para não depender do fuso do aparelho.
 * Testes: tests/rules.test.mjs (node --test).
 */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  // Data válida de verdade (rejeita 2026-02-31, 2026-13-01 etc.)
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parse(s).getTime()) && iso(parse(s)) === s;
  const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const dow = s => parse(s).getUTCDay();
  const diffDays = (a, b) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
  const weekStart = s => addDays(s, -dow(s)); // domingo
  // Hoje no fuso indicado (padrão: o do aparelho)
  function todayIn(timeZone) {
    try {
      if (timeZone) return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch (e) { /* fuso inválido: usa o do aparelho */ }
    const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  const DOW_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

  // Repetição: none | daily | weekly(days) | interval(every) | monthly(dom). Semanal sem dias usa o dia da semana de "ref".
  function normRepeat(r, ref) {
    r = r && typeof r === 'object' ? r : {};
    const type = ['none', 'daily', 'weekly', 'interval', 'monthly'].includes(r.type) ? r.type : 'none';
    const out = { type };
    if (type === 'weekly') {
      out.days = Array.from(new Set((Array.isArray(r.days) ? r.days : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))).sort((a, b) => a - b);
      if (!out.days.length) out.days = [isDate(ref) ? dow(ref) : new Date().getDay()];
    }
    if (type === 'interval') out.every = Math.max(1, Math.min(365, Math.round(+r.every) || 1));
    if (type === 'monthly') out.dom = Math.max(1, Math.min(31, Math.round(+r.dom) || 1));
    return out;
  }
  // Próxima data estritamente depois de "from"
  function nextDue(repeat, from) {
    const r = repeat;
    if (r.type === 'daily') return addDays(from, 1);
    if (r.type === 'interval') return addDays(from, r.every || 1);
    if (r.type === 'weekly') { for (let i = 1; i <= 7; i++) { const d = addDays(from, i); if ((r.days || []).includes(dow(d))) return d; } return addDays(from, 7); }
    if (r.type === 'monthly') {
      const f = parse(from); let y = f.getUTCFullYear(), m = f.getUTCMonth();
      const make = (yy, mm) => { const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate(); return iso(new Date(Date.UTC(yy, mm, Math.min(r.dom || 1, last)))); };
      let c = make(y, m); if (c <= from) { m++; if (m > 11) { m = 0; y++; } c = make(y, m); }
      return c;
    }
    return null;
  }
  // Primeira data de uma tarefa recorrente: "from", se for um dia previsto; senão a próxima
  function firstDue(repeat, from) {
    const r = repeat;
    if (r.type === 'none') return null;
    if (r.type === 'weekly' && !(r.days || []).includes(dow(from))) return nextDue(r, from);
    if (r.type === 'monthly') {
      const f = parse(from); const last = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate();
      if (f.getUTCDate() !== Math.min(r.dom || 1, last)) return nextDue(r, from);
    }
    return from;
  }
  // Ao concluir: a próxima data conta a partir de hoje, ou do prazo se a tarefa foi feita adiantada
  function dueAfterDone(repeat, due, today) { return nextDue(repeat, due && due > today ? due : today); }
  // Nível na pilha: urgente | hoje | semana | depois (null = pausada/concluída)
  function level(task, today) {
    if (task.active === false) return null;
    if (task.urgent || (task.due && task.due < today)) return 'urgente';
    if (task.due === today) return 'hoje';
    if (!task.due || task.due <= addDays(today, 6)) return 'semana';
    return 'depois';
  }
  function repeatLabel(r) {
    if (r.type === 'daily' || (r.type === 'interval' && r.every === 1)) return 'Todo dia';
    if (r.type === 'interval') return `A cada ${r.every} dias`;
    if (r.type === 'weekly') {
      const d = r.days || [];
      if (d.length === 7) return 'Todo dia';
      if (d.length === 5 && !d.includes(0) && !d.includes(6)) return 'Dias úteis';
      return d.map(x => DOW_NAMES[x].slice(0, 3)).join(', ');
    }
    if (r.type === 'monthly') return `Todo dia ${r.dom}`;
    return 'Única';
  }
  function dueLabel(task, today) {
    if (!task.due) return 'sem prazo';
    const n = diffDays(today, task.due);
    if (n < 0) return n === -1 ? 'atrasada desde ontem' : `atrasada há ${-n} dias`;
    if (n === 0) return 'hoje';
    if (n === 1) return 'amanhã';
    if (n < 7) return `${DOW_NAMES[dow(task.due)]}, ${task.due.slice(8, 10)}/${task.due.slice(5, 7)}`;
    return `${task.due.slice(8, 10)}/${task.due.slice(5, 7)}`;
  }
  // Resumo para o lembrete diário (notificação): tarefas urgentes e do dia
  function digest(tasks, today) {
    const act = (tasks || []).filter(t => t && t.active !== false);
    const urg = act.filter(t => level(t, today) === 'urgente'), hoje = act.filter(t => level(t, today) === 'hoje');
    const list = urg.concat(hoje);
    if (!list.length) return null;
    const n = list.length, u = urg.length;
    const title = `${n} ${n === 1 ? 'tarefa' : 'tarefas'} para hoje` + (u ? ` · ${u} ${u === 1 ? 'urgente' : 'urgentes'}` : '');
    const body = list.slice(0, 4).map(t => (t.icon ? t.icon + ' ' : '') + t.title).join(' · ') + (n > 4 ? ` · e mais ${n - 4}` : '');
    return { title, body };
  }
  // Corta texto sem partir emojis compostos (pares substitutos, ZWJ)
  function clip(s, max) {
    const a = Array.from(String(s || ''));
    if (a.length <= max) return a.join('');
    let out = a.slice(0, max);
    while (out.length && /[\u200d\ufe0f]/.test(out[out.length - 1])) out.pop();
    return out.join('');
  }

  root.LembrancaRules = { pad, iso, parse, isDate, addDays, dow, diffDays, weekStart, todayIn, DOW_NAMES, normRepeat, nextDue, firstDue, dueAfterDone, level, repeatLabel, dueLabel, clip, digest };
})(typeof globalThis !== 'undefined' ? globalThis : this);
