/* Comelança — app principal */
(function () {
  'use strict';

  // ---------- Constantes ----------
  const SLOTS = [
    { key: 'cafe', label: 'Café da Manhã', short: 'Café', art: 'cafe' },
    { key: 'lanche_manha', label: 'Lanche da Manhã', short: 'Lanche M.', art: 'lanche_manha' },
    { key: 'almoco', label: 'Almoço', short: 'Almoço', art: 'almoco' },
    { key: 'lanche_tarde', label: 'Lanche da Tarde', short: 'Lanche T.', art: 'lanche_tarde' },
    { key: 'janta', label: 'Janta', short: 'Janta', art: 'janta' }
  ];
  const SLOT = Object.fromEntries(SLOTS.map(s => [s.key, s]));
  const DOW = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const DOW3 = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const KID_COLORS = ['#f2b8c6', '#a9d3e6', '#f7d54e', '#b9d7a6', '#f0a07a', '#cdb8e6'];
  const KEY = 'comelanca:data';

  // ---------- Utilidades ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
  const today = () => iso(new Date());
  const weekStart = s => { const d = parseISO(s); d.setDate(d.getDate() - d.getDay()); return iso(d); }; // domingo
  const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
  const fmtLong = s => { const d = parseISO(s); return `${d.getDate()} de ${MONTHS[d.getMonth()]} de ${d.getFullYear()}`.toUpperCase(); };
  const fmtShort = s => { const d = parseISO(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
  const splitList = s => String(s || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
  const isDate = s => window.LembrancaRules.isDate(s); // rejeita datas impossíveis (ex.: 31/02)
  const safeColor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#cccccc';
  const safeUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch (e) { return ''; } };
  const arr = v => Array.isArray(v) ? v : [];
  const str = (v, max = 300) => typeof v === 'string' ? v.slice(0, max) : (typeof v === 'number' && isFinite(v) ? String(v) : '');
  const okId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v);
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = () => navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);

  // ---------- Armazenamento ----------
  let db;
  // Garante que os dados (salvos, migrados ou importados) estão no formato esperado; descarta o que for inválido
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Formato de dados inválido');
    const out = { version: 2, children: [], dishes: [], plan: {}, school: {}, schoolCfg: null, meta: {} };
    const kidIds = new Set();
    for (const k of arr(raw.children)) {
      if (!k || typeof k !== 'object' || !okId(k.id) || kidIds.has(k.id)) continue;
      kidIds.add(k.id);
      const c = { id: k.id, name: str(k.name, 60).trim() || 'Criança', birth: isDate(k.birth) ? k.birth : null,
        allergies: arr(k.allergies).map(a => str(a, 60).trim()).filter(Boolean), color: safeColor(k.color) };
      if (!c.birth && k.age !== '' && k.age != null && isFinite(+k.age)) c.age = Math.max(0, Math.min(18, Math.round(+k.age)));
      out.children.push(c);
    }
    const dishIds = new Set();
    for (const d of arr(raw.dishes)) {
      if (!d || typeof d !== 'object' || !okId(d.id) || dishIds.has(d.id)) continue;
      const name = str(d.name, 120).trim(); if (!name) continue;
      dishIds.add(d.id);
      const variations = {};
      if (d.variations && typeof d.variations === 'object') for (const k in d.variations) { const v = str(d.variations[k], 120).trim(); if (kidIds.has(k) && v) variations[k] = v; }
      out.dishes.push({ id: d.id, name, ingredients: arr(d.ingredients).map(i => str(i, 60).toLowerCase().trim()).filter(Boolean),
        slots: arr(d.slots).filter(x => SLOT[x]), likedBy: arr(d.likedBy).filter(id => kidIds.has(id)), notes: str(d.notes, 500), variations,
        status: ['aprovado', 'testar', 'arquivado'].includes(d.status) ? d.status : 'aprovado', lastServed: isDate(d.lastServed) ? d.lastServed : null,
        source: str(d.source, 60), url: safeUrl(d.url), pendingLikes: arr(d.pendingLikes).map(x => norm(str(x, 60))).filter(Boolean), likesExplicit: d.likesExplicit === true });
    }
    if (raw.plan && typeof raw.plan === 'object') for (const date in raw.plan) {
      const day = raw.plan[date]; if (!isDate(date) || !day || typeof day !== 'object') continue;
      for (const k in day) {
        const c = day[k]; if (!SLOT[k] || !c || typeof c !== 'object') continue;
        const items = arr(c.items).filter(id => dishIds.has(id));
        if (items.length || c.locked) { out.plan[date] = out.plan[date] || {}; out.plan[date][k] = { items, locked: !!c.locked }; }
      }
    }
    if (raw.school && typeof raw.school === 'object') for (const date in raw.school) { if (!isDate(date)) continue; const e = normSchoolEntry(raw.school[date]); if (e) out.school[date] = e; }
    const sc = raw.schoolCfg && typeof raw.schoolCfg === 'object' ? raw.schoolCfg : {};
    const defSlots = { lanche_manha: true, almoco: true, lanche_tarde: true, janta: false };
    out.schoolCfg = { slots: {}, days: Array.isArray(sc.days) ? sc.days.map(Number).filter(n => n >= 0 && n <= 6) : [1, 2, 3, 4, 5], kids: {} };
    SCHOOL_SLOTS.forEach(k => { out.schoolCfg.slots[k] = sc.slots && typeof sc.slots[k] === 'boolean' ? sc.slots[k] : defSlots[k]; });
    if (sc.kids && typeof sc.kids === 'object') for (const id in sc.kids) if (kidIds.has(id)) { const v = sc.kids[id] || {}; out.schoolCfg.kids[id] = { attends: v.attends !== false, variant: VARIANTS[v.variant] ? v.variant : 'regular' }; }
    const meta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
    out.meta = { lastBackup: isDate(meta.lastBackup) ? meta.lastBackup : null, created: isDate(meta.created) ? meta.created : today() };
    out.gov = window.Gov ? window.Gov.normalize(raw.gov) : (raw.gov || { people: {}, tasks: [], done: [] });
    const sids = new Set(); out.shopping = [];
    for (const it of arr(raw.shopping)) {
      if (!it || typeof it !== 'object' || !okId(it.id) || sids.has(it.id)) continue;
      const name = str(it.name, 80).trim(); if (!name) continue;
      sids.add(it.id);
      out.shopping.push({ id: it.id, name, qty: str(it.qty, 30).trim(), done: it.done === true, source: it.source === 'cardapio' ? 'cardapio' : 'manual',
        added: isDate(it.added) ? it.added : today(), doneAt: isDate(it.doneAt) ? it.doneAt : null });
    }
    return out;
  }
  function normSchoolEntry(e) {
    if (typeof e === 'string') return e.trim() ? { almoco: { principal: str(e, 200) } } : null;
    if (!e || typeof e !== 'object') return null;
    const src = /^\d{4}-\d{2}$/.test(e.src || '') ? e.src : '';
    if (e.holiday) return { holiday: true, src };
    const list = v => arr(v).map(x => str(x, 200).trim()).filter(Boolean);
    const snack = v => ({ regular: list(v && v.regular), bercario: list(v && v.bercario) });
    const a = e.almoco && typeof e.almoco === 'object' ? e.almoco : {};
    return { src, lanche_manha: snack(e.lanche_manha), lanche_tarde: snack(e.lanche_tarde), janta: list(e.janta),
      almoco: { base: str(a.base, 200), principal: str(a.principal, 200), guarnicao: str(a.guarnicao, 200), salada: str(a.salada, 200), sobremesa: str(a.sobremesa, 200) } };
  }
  function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { raw = null; }
    let migrated = false;
    if (!raw && window.NativeHttp && window.NativeHttp.takeMigration) {
      try { raw = JSON.parse(window.NativeHttp.takeMigration() || 'null'); migrated = !!raw; } catch (e) { raw = null; }
    }
    try { db = normalize(raw && raw.dishes ? raw : JSON.parse(JSON.stringify(window.SEED))); }
    catch (e) { db = normalize(JSON.parse(JSON.stringify(window.SEED))); }
    eatIdx = null;
    if (migrated) {
      save();
      try { if (localStorage.getItem(KEY) && window.NativeHttp.migrationDone) window.NativeHttp.migrationDone(); } catch (e) { /* tenta de novo na próxima abertura */ }
    }
  }
  function save() {
    eatIdx = null;
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('Não foi possível salvar'); }
    if (window.Sync) window.Sync.changed();
    if (window.Reminders) window.Reminders.refresh();
  }
  const dish = id => db.dishes.find(d => d.id === id);
  const kid = id => db.children.find(c => c.id === id);
  const cell = (date, slot) => (db.plan[date] && db.plan[date][slot]) || null;
  function setCell(date, slot, val) {
    eatIdx = null;
    db.plan[date] = db.plan[date] || {};
    if (!val || (!val.items.length && !val.locked)) delete db.plan[date][slot]; else db.plan[date][slot] = val;
    if (!Object.keys(db.plan[date]).length) delete db.plan[date];
  }

  // Última vez que o prato foi comido antes de uma data (tabela + calendário)
  // Índice prato → datas no calendário (recalculado só quando o plano muda)
  let eatIdx = null;
  function eatIndex() {
    if (eatIdx) return eatIdx;
    eatIdx = {};
    for (const date in db.plan) { const day = db.plan[date]; for (const k in day) for (const id of day[k].items) (eatIdx[id] = eatIdx[id] || []).push(date); }
    // dias em que a escola serviu um prato com o mesmo nome (conta como "comeram")
    const byName = {}; db.dishes.forEach(d => { byName[norm(cleanDishName(d.name))] = d.id; });
    for (const date in db.school) for (const it of schoolItems(date, db.school[date])) {
      const id = byName[norm(it.name)]; if (id) (eatIdx[id] = eatIdx[id] || []).push(date);
    }
    for (const id in eatIdx) eatIdx[id] = Array.from(new Set(eatIdx[id])).sort();
    return eatIdx;
  }
  function lastEaten(dishId, before) {
    const d = dish(dishId); let last = d && d.lastServed && d.lastServed < before ? d.lastServed : null;
    const ds = eatIndex()[dishId] || [];
    for (let i = ds.length - 1; i >= 0; i--) if (ds[i] < before) { if (!last || ds[i] > last) last = ds[i]; break; }
    return last;
  }
  function sinceLabel(dishId) {
    const t = today(); const l = lastEaten(dishId, addDays(t, 1));
    if (!l) return { text: 'nunca registrado', days: 9999 };
    const n = diffDays(l, t);
    const atSchool = !(db.plan[l] && Object.values(db.plan[l]).some(c => c.items.includes(dishId))) && db.school[l] ? ' (escola)' : '';
    return { text: (n === 0 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`) + atSchool, days: n };
  }

  // Alergias: ingrediente do prato contém (ou está contido em) alguma alergia
  // Considera derivados (ex.: "leite" pega queijo, iogurte, requeijão) — ver allergy.js
  function textAllergyHits(text, kids) {
    const hits = [];
    for (const k of kids) for (const a of k.allergies || []) {
      const term = window.Allergy.match(text, a);
      if (term) hits.push({ kid: k, allergy: a, term, label: `${k.name}: ${a}${window.Allergy.norm(term) !== window.Allergy.norm(a) ? ' (' + term + ')' : ''}` });
    }
    return hits;
  }
  const allergyHits = (d, kids) => textAllergyHits(d.name + ' , ' + d.ingredients.join(' , '), kids).map(h => h.label);
  const allergicKids = (d, kids) => textAllergyHits(d.name + ' , ' + d.ingredients.join(' , '), kids).map(h => h.kid);
  const activeKids = () => state.kid === 'all' ? db.children : db.children.filter(c => c.id === state.kid);

  // ---------- Sugestão ----------
  function schoolWords(date) { const si = schoolInfo(date, 'almoco', activeKids()); return si ? norm(si.text).split(/[^a-z]+/).filter(w => w.length > 3 && !['assado', 'assada', 'grelhado', 'molho', 'refogado'].includes(w)) : []; }

  function candidates(slot, date, kids, usedWeek, usedDay) {
    const t = date;
    const sw = slot === 'janta' ? schoolWords(date) : [];
    return db.dishes.filter(d => d.slots.includes(slot) && d.status !== 'arquivado')
      .filter(d => kids.some(k => d.likedBy.includes(k.id)) || !kids.length)
      .map(d => {
        const allergic = allergicKids(d, kids);
        const covers = kids.filter(k => !allergic.includes(k) && d.likedBy.includes(k.id));
        if (kids.length && !covers.length) return null;
        const l = lastEaten(d.id, t);
        let score = l ? Math.min(diffDays(l, t), 21) : 25;
        score += covers.length * 3;
        score -= allergic.length * 12; // alguém da mesa tem alergia: prefere pratos que sirvam a todos
        score -= (usedWeek[d.id] || 0) * 14;
        if (usedDay.has('#' + d.id)) score -= 30; // mesmo prato no mesmo dia
        const ingOverlap = d.ingredients.filter(i => usedDay.has(norm(i))).length;
        score -= ingOverlap * 6;
        if (sw.length && sw.some(w => norm(d.name + ' ' + d.ingredients.join(' ')).includes(w))) score -= 8;
        if (d.status === 'testar') score -= 4;
        score += Math.random() * 4;
        return { d, score, covers };
      }).filter(Boolean).sort((a, b) => b.score - a.score);
  }

  function suggestCell(date, slot, ctx) {
    const kids = activeKids();
    const list = candidates(slot, date, kids, ctx.usedWeek, ctx.usedDay);
    if (!list.length) return [];
    const first = list[0]; const items = [first.d.id];
    const missing = kids.filter(k => !first.covers.includes(k));
    if (missing.length) {
      const extra = list.find(c => c.d.id !== first.d.id && missing.some(k => c.covers.includes(k)));
      if (extra) items.push(extra.d.id);
    }
    return items;
  }

  function planRange(dates, onlyEmpty = true) {
    let filled = 0; planRange.tried = 0;
    if (!dates.length) return 0;
    const ws = weekStart(dates[0]);
    const usedWeek = {};
    for (let i = 0; i < 7; i++) { const day = db.plan[addDays(ws, i)] || {}; for (const k in day) day[k].items.forEach(id => usedWeek[id] = (usedWeek[id] || 0) + 1); }
    for (const date of dates) {
      const usedDay = new Set();
      const day = db.plan[date] || {};
      for (const k in day) day[k].items.forEach(id => { usedDay.add('#' + id); const d = dish(id); d && d.ingredients.forEach(i => usedDay.add(norm(i))); });
      for (const s of SLOTS) {
        const c = cell(date, s.key);
        if (c && (c.locked || (onlyEmpty && c.items.length))) continue;
        const si = schoolInfo(date, s.key, activeKids()); if (si && si.all) continue;
        if (c && !onlyEmpty) c.items.forEach(id => usedWeek[id] = Math.max(0, (usedWeek[id] || 1) - 1));
        planRange.tried++;
        const items = suggestCell(date, s.key, { usedWeek, usedDay });
        if (!items.length) { if (c && !onlyEmpty) setCell(date, s.key, null); continue; }
        setCell(date, s.key, { items, locked: false });
        items.forEach(id => { usedWeek[id] = (usedWeek[id] || 0) + 1; usedDay.add('#' + id); const d = dish(id); d.ingredients.forEach(i => usedDay.add(norm(i))); });
        filled++;
      }
    }
    save();
    return filled;
  }

  const noSuggestionMsg = () => planRange.tried ? 'Nenhum prato combina com as refeições vazias — cadastre mais pratos ou confira “quem gosta”' : 'Nada para sugerir — tudo preenchido';

  // ---------- Estado e navegação ----------
  const MODE_KEY = 'comelanca:agendaMode';
  let savedMode = 'dia'; try { savedMode = localStorage.getItem(MODE_KEY) === 'semana' ? 'semana' : 'dia'; } catch (e) { /* sem armazenamento */ }
  // Abre no último módulo usado (Governança ou Comelança)
  const MOD_KEY = 'lembranca:module';
  let savedModule = 'gov'; try { savedModule = localStorage.getItem(MOD_KEY) === 'come' ? 'come' : 'gov'; } catch (e) { /* sem armazenamento */ }
  if (/[?&]m=gov\b/.test(location.search)) savedModule = 'gov'; // aberto por uma notificação
  const state = { module: savedModule, view: 'agenda', agendaMode: savedMode, date: today(), week: weekStart(today()), kid: 'all', dishFilter: 'all', dishQuery: '' };
  function setAgendaMode(mode) { state.agendaMode = mode; try { localStorage.setItem(MODE_KEY, mode); } catch (e) { /* ok */ } }
  const TABS = [
    { key: 'agenda', label: 'Agenda', icon: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M7.5 14h3M13.5 14h3M7.5 17.5h3"/>' },
    { key: 'pratos', label: 'Pratos', icon: '<path d="M4 11a8 8 0 0 0 16 0z"/><path d="M12 3v3M2.5 11h19"/>' },
    { key: 'compras', label: 'Compras', icon: '<path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>' },
    { key: 'receitas', label: 'Receitas', icon: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>' },
    { key: 'cadastro', label: 'Cadastro', icon: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>' }
  ];
  const svgI = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

  function go(view) { state.view = view; if (isDesk()) state.module = 'come'; render(); window.scrollTo(0, 0); const pc = $('#paneCome'); if (pc && isDesk()) pc.scrollTop = 0; }

  function render() {
    try { renderView(); }
    catch (err) { console.error(err); showCrash(err); }
  }
  function showCrash(err) {
    closeSheet(true);
    $('#app').innerHTML = `<main><section class="card-plain crash"><h3>Ops! Algo deu errado 😕</h3>
      <p class="muted">${esc((err && err.message) || err)}</p>
      <div class="stack"><button class="btn btn-pink" id="crRetry">Tentar de novo</button>
      <button class="btn" id="crExp">📤 Salvar backup dos dados</button>
      ${hasPrev() ? '<button class="btn" id="crPrev">↩️ Voltar aos dados anteriores à última importação</button>' : ''}
      <button class="btn btn-danger" id="crReset">Restaurar dados iniciais</button></div></section></main>`;
    $('#crRetry').onclick = () => { state.view = 'agenda'; state.kid = 'all'; render(); };
    $('#crExp').onclick = () => exportBackup();
    const pv = $('#crPrev'); if (pv) pv.onclick = () => { restorePrev(); render(); };
    $('#crReset').onclick = async () => {
      const synced = window.Sync && window.Sync.state.live;
      if (!(await askConfirm('Apagar todos os dados e voltar ao início?', synced ? 'Você está sincronizado: os dados também serão apagados no outro celular. Para apagar só aqui, saia da conta antes (Cadastro → Sincronização).' : 'Os dados deste aparelho serão apagados. Os atuais ficam guardados para desfazer.', 'Apagar tudo', true))) return;
      try { localStorage.setItem(PREV_KEY, JSON.stringify(db)); } catch (e) { /* ok */ }
      db = normalize(JSON.parse(JSON.stringify(window.SEED))); save(); state.view = 'agenda'; state.kid = 'all'; render();
    };
  }
  const MODS = [{ key: 'gov', label: 'Governança' }, { key: 'come', label: 'Comelança' }];
  const modSwitchHTML = () => `<nav class="mods" aria-label="Módulo">${MODS.map(x => `<button class="mod ${state.module === x.key ? 'on' : ''}" data-mod="${x.key}"${state.module === x.key ? ' aria-current="page"' : ''}><span>${x.label}</span></button>`).join('<i class="mod-dot"></i>')}</nav>`;
  function bindModSwitch(app) { $$('[data-mod]', app).forEach(b => b.onclick = () => switchModule(b.dataset.mod)); }
  function switchModule(mod, dir) {
    if (mod === state.module || !window.Gov) return;
    const app = $('#app');
    const d = dir || (mod === 'come' ? 'left' : 'right');
    state.module = mod; window.scrollTo(0, 0); render();
    app.classList.remove('slide-left', 'slide-right'); void app.offsetWidth; app.classList.add('slide-' + d);
  }
  // Notebook (tela larga): Governança e Comelança lado a lado, cada um com suas abas e rolagem
  const deskMQ = window.matchMedia ? window.matchMedia('(min-width: 1100px) and (hover: hover)') : null;
  const isDesk = () => !!(deskMQ && deskMQ.matches && window.Gov);
  if (deskMQ) { const f = () => { const app = $('#app'); if (app) app.innerHTML = ''; render(); }; deskMQ.addEventListener ? deskMQ.addEventListener('change', f) : deskMQ.addListener(f); }
  function renderDesk() {
    const app = $('#app');
    document.body.classList.remove('mod-gov', 'mod-come'); document.body.classList.add('desk');
    let pg = $('#paneGov'), pc = $('#paneCome');
    if (!pg || !pc) {
      app.className = 'desk';
      app.innerHTML = '<section class="desk-pane mod-gov" id="paneGov" aria-label="Governança"></section><section class="desk-pane mod-come" id="paneCome" aria-label="Comelança"></section>';
      pg = $('#paneGov'); pc = $('#paneCome');
      // o módulo "ativo" é o último em que a pessoa mexeu (define o tema das janelas que abrirem)
      pg.addEventListener('pointerdown', () => { state.module = 'gov'; }, true);
      pc.addEventListener('pointerdown', () => { state.module = 'come'; }, true);
    }
    const sg = pg.scrollTop, sc = pc.scrollTop;
    renderGov(pg); renderCome(pc);
    pg.scrollTop = sg; pc.scrollTop = sc;
  }
  function renderView() {
    try { localStorage.setItem(MOD_KEY, state.module); } catch (e) { /* ok */ }
    if (isDesk()) return renderDesk();
    const app0 = $('#app'); if (app0.classList.contains('desk')) { app0.className = ''; app0.innerHTML = ''; }
    document.body.classList.remove('desk');
    document.body.classList.toggle('mod-gov', state.module === 'gov' && !!window.Gov);
    document.body.classList.toggle('mod-come', !(state.module === 'gov' && window.Gov));
    if (state.module === 'gov' && window.Gov) return renderGov($('#app'));
    renderCome($('#app'));
  }
  function renderCome(app) {
    const desk = isDesk();
    if (state.kid !== 'all' && !kid(state.kid)) state.kid = 'all';
    if (!TABS.some(t => t.key === state.view)) state.view = 'agenda';
    const titles = { agenda: state.agendaMode === 'semana' ? 'Cardápio da Semana' : 'Cardápio do Dia', pratos: 'Pratos', compras: 'Lista de Compras', receitas: 'Receitas', cadastro: 'Cadastro' };
    app.innerHTML = `
      <header class="top">${desk ? '<p class="desk-mod">Comelança</p>' : modSwitchHTML()}<h1 class="title-outline">${titles[state.view]}</h1><button class="sync-dot" id="syncDot" aria-label="Sincronização"></button></header>
      <main id="main" class="view-${state.view}"></main>
      <nav class="tabs">${TABS.map(t => `<button class="tab ${state.view === t.key ? 'on' : ''}" data-tab="${t.key}">${svgI(t.icon)}<span>${t.label}</span></button>`).join('')}</nav>`;
    $$('.tab', app).forEach(b => b.onclick = () => go(b.dataset.tab));
    $('#syncDot', app).onclick = () => go('cadastro');
    bindModSwitch(app);
    updateSyncDot();
    ({ agenda: renderAgenda, pratos: renderDishes, compras: renderShopping, receitas: () => window.Recipes.render($('#main'), API), cadastro: renderCadastro })[state.view]();
  }

  function renderGov(app) {
    const Gv = window.Gov; const desk = isDesk();
    app.innerHTML = `
      <header class="top g-top">${desk ? '<p class="desk-mod">Governança</p>' : modSwitchHTML()}<h1 class="g-h1">${Gv.title()}</h1>${desk ? '' : '<button class="sync-dot" id="syncDot" aria-label="Sincronização"></button>'}</header>
      <main id="${desk ? 'gmain' : 'main'}" class="g-main view-${Gv.view}"></main>
      <nav class="tabs g-tabs">${Gv.TABS.map(t => `<button class="tab ${Gv.view === t.key ? 'on' : ''}" data-gtab="${t.key}">${svgI(t.icon)}<span>${t.label}</span></button>`).join('')}</nav>`;
    $$('[data-gtab]', app).forEach(b => b.onclick = () => Gv.go(b.dataset.gtab));
    const sd = $('#syncDot', app); if (sd) sd.onclick = () => { state.module = 'come'; go('cadastro'); };
    bindModSwitch(app); updateSyncDot();
    Gv.render($('main', app));
  }

  function kidSelect() {
    return `<label class="pill pill-select"><select id="kidSel">
      <option value="all" ${state.kid === 'all' ? 'selected' : ''}>TODOS</option>
      ${db.children.map(c => `<option value="${esc(c.id)}" ${state.kid === c.id ? 'selected' : ''}>${esc(c.name.toUpperCase())}</option>`).join('')}
    </select><svg viewBox="0 0 12 12"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></label>`;
  }
  function bindKidSelect() { const s = $('#kidSel'); if (s) s.onchange = () => { state.kid = s.value; render(); }; }

  function itemLine(id, kids) {
    const d = dish(id); if (!d) return '';
    const notes = [];
    for (const k of kids) if (d.variations && d.variations[k.id]) notes.push(`${k.name}: ${d.variations[k.id]}`);
    const notFor = kids.filter(k => !d.likedBy.includes(k.id)).map(k => k.name);
    const forWho = kids.length > 1 && notFor.length ? ` <em class="who">(só ${esc(kids.filter(k => d.likedBy.includes(k.id)).map(k => k.name).join(', '))})</em>` : '';
    const al = textAllergyHits(d.name + ' , ' + d.ingredients.join(' , '), kids);
    const alTxt = al.length ? `⚠️ Não servir para ${Array.from(new Set(al.map(h => h.kid.name))).join(', ')} — alergia (${al.map(h => h.allergy + (window.Allergy.norm(h.term) !== window.Allergy.norm(h.allergy) ? ': ' + h.term : '')).join(', ')})` : '';
    return `<li>${esc(d.name)}${forWho}${notes.length ? `<small> — ${esc(notes.join('; '))}</small>` : ''}${alTxt ? `<span class="warn">${esc(alTxt)}</span>` : ''}</li>`;
  }

  // ---------- Aba Agenda (visualização Dia / Semana) ----------
  function renderAgenda() {
    const main = $('#main');
    main.innerHTML = `<div class="seg" role="tablist" aria-label="Visualização">
        <button role="tab" class="seg-b ${state.agendaMode === 'dia' ? 'on' : ''}" data-mode="dia" aria-selected="${state.agendaMode === 'dia'}">Dia</button>
        <button role="tab" class="seg-b ${state.agendaMode === 'semana' ? 'on' : ''}" data-mode="semana" aria-selected="${state.agendaMode === 'semana'}">Semana</button>
      </div><div id="agendaBody"></div>`;
    $$('.seg-b', main).forEach(b => b.onclick = () => {
      if (b.dataset.mode === state.agendaMode) return;
      setAgendaMode(b.dataset.mode);
      if (state.agendaMode === 'semana') state.week = weekStart(state.date);
      render();
    });
    (state.agendaMode === 'semana' ? renderWeek : renderDay)();
  }
  function renderDay() {
    const m = $('#agendaBody'); const kids = activeKids(); const date = state.date;
    const isToday = date === today();
    m.innerHTML = `
      <div class="toolbar">
        <button class="pill icon-btn" id="prev" aria-label="Dia anterior">‹</button>
        <label class="pill date-pill">${isToday ? 'HOJE · ' : ''}${DOW3[parseISO(date).getDay()]}, ${parseISO(date).getDate()} ${MONTHS[parseISO(date).getMonth()].slice(0, 3).toUpperCase()}<input type="date" id="datePick" value="${date}"></label>
        <button class="pill icon-btn" id="next" aria-label="Próximo dia">›</button>
        ${kidSelect()}
      </div>
      ${schoolHoliday(date) ? '<div class="holiday">🏖️ Feriado — sem aula hoje</div>' : ''}
      ${db.children.length ? '' : `<button class="card-plain onboard" id="goKids"><b>👋 Bem-vindo(a) ao Comelança!</b><br><span class="muted">Comece pela aba <b>Cadastro</b>: cadastre as crianças, os pratos (um a um ou pela planilha Excel) e o cardápio da escola — ou importe o backup de outro celular.</span>${!syncState().user && syncState().status !== 'unavailable' ? '<br><span class="muted">☁️ <b>Já usa o Lembrança no outro celular?</b> Entre na conta em Cadastro antes de cadastrar qualquer coisa: assim tudo vem de lá.</span>' : ''}${isIOS && !isStandalone() ? '<br><span class="muted">📱 No iPhone, instale antes pelo Safari: Compartilhar → “Adicionar à Tela de Início”. Os dados do Safari e do app instalado ficam separados.</span>' : ''}</button>`}
      ${!db.dishes.length ? `<section class="card-plain onboard">
        <b>🍽️ Cadastre os pratos que as crianças gostam</b>
        <p class="muted">Use a planilha Excel na aba <b>Cadastro</b> para incluir vários de uma vez, ou cadastre um a um.</p>
        <div class="excel-btns"><button class="btn btn-pink" id="goCad">📋 Ir para Cadastro</button><button class="btn" id="goDishes">➕ Um a um</button></div></section>` : ''}
      ${backupDue() ? `<button class="card-plain onboard backup-nag" id="goBackup">💾 <b>Hora de fazer um backup.</b> <span class="muted">${db.meta.lastBackup ? 'Último backup ' + sinceText(db.meta.lastBackup) : 'Você ainda não salvou um backup'} — toque para salvar.</span></button>` : ''}
      <div class="cards">${SLOTS.map(s => {
        const c = cell(date, s.key); const items = c ? c.items : [];
        const school = schoolInfo(date, s.key, kids);
        return `<button class="meal meal-${s.key}" data-slot="${s.key}">
          <span class="meal-art">${ART[s.art]}</span>
          <span class="meal-body">
            <span class="meal-title title-outline">${s.label}${c && c.locked ? ' <span class="lock">🔒</span>' : ''}</span>
            ${schoolBadge(school)}
            ${items.length ? `<ul>${items.map(id => itemLine(id, kids)).join('')}</ul>` : (school && school.all ? '' : '<span class="empty">Toque para escolher</span>')}
          </span></button>`;
      }).join('')}</div>
      <div class="actions"><button class="btn btn-pink" id="sugDay">✨ Sugerir o que falta hoje</button></div>`;
    bindKidSelect();
    $('#prev').onclick = () => { state.date = addDays(date, -1); render(); };
    $('#next').onclick = () => { state.date = addDays(date, 1); render(); };
    $('#datePick').onchange = e => { if (e.target.value) { state.date = e.target.value; render(); } };
    $$('.meal', m).forEach(b => b.onclick = () => openSlot(date, b.dataset.slot));
    const gk = $('#goKids'); if (gk) gk.onclick = () => go('cadastro');
    const gc = $('#goCad'); if (gc) gc.onclick = () => go('cadastro');
    const gb = $('#goBackup'); if (gb) gb.onclick = () => exportBackup();
    const gd = $('#goDishes'); if (gd) gd.onclick = () => { go('pratos'); editDish(null); };
    $('#sugDay').onclick = () => { const n = planRange([date]); toast(n ? `${n} refeição(ões) sugerida(s)` : noSuggestionMsg()); render(); };
  }

  // Folha para escolher pratos de uma refeição
  function openSlot(date, slotKey) {
    const s = SLOT[slotKey]; const kids = activeKids();
    const c = cell(date, slotKey) || { items: [], locked: false };
    let sel = c.items.slice(); let locked = c.locked;
    const draw = () => {
      const list = db.dishes.filter(d => d.slots.includes(slotKey) && d.status !== 'arquivado')
        .map(d => ({ d, since: sinceLabel(d.id) })).sort((a, b) => b.since.days - a.since.days);
      const others = db.dishes.filter(d => !d.slots.includes(slotKey) && d.status !== 'arquivado');
      sheet.body.innerHTML = `
        <p class="muted">${DOW[parseISO(date).getDay()]}, ${fmtShort(date)} · ordenado pelo que está há mais tempo sem aparecer</p>
        <div class="choices">${list.map(({ d, since }) => choice(d, since)).join('') || '<p class="muted">Nenhum prato cadastrado para esta refeição.</p>'}</div>
        ${others.length ? `<details class="others"><summary>Outros pratos (${others.length})</summary><div class="choices">${others.map(d => choice(d, sinceLabel(d.id))).join('')}</div></details>` : ''}
        <label class="check"><input type="checkbox" id="lockC" ${locked ? 'checked' : ''}> 🔒 Travar (a sugestão automática não altera)</label>
        <div class="sheet-actions">
          <button class="btn" id="sugOne">✨ Sugerir</button>
          <button class="btn" id="clrOne">Limpar</button>
          <button class="btn btn-pink" id="okOne">Salvar</button>
        </div>`;
      $$('.choice', sheet.body).forEach(b => b.onclick = () => { const id = b.dataset.id; sel = sel.includes(id) ? sel.filter(x => x !== id) : sel.concat(id); draw(); });
      $('#lockC').onchange = e => locked = e.target.checked;
      $('#sugOne').onclick = () => {
        const usedWeek = {}; const ws = weekStart(date);
        for (let i = 0; i < 7; i++) { const dd = addDays(ws, i); const day = db.plan[dd] || {}; for (const k in day) if (!(dd === date && k === slotKey)) day[k].items.forEach(id => usedWeek[id] = (usedWeek[id] || 0) + 1); }
        const usedDay = new Set(); const day = db.plan[date] || {};
        for (const k in day) if (k !== slotKey) day[k].items.forEach(id => { usedDay.add('#' + id); const d = dish(id); d && d.ingredients.forEach(i => usedDay.add(norm(i))); });
        sel = suggestCell(date, slotKey, { usedWeek, usedDay }); draw();
      };
      $('#clrOne').onclick = () => { sel = []; draw(); };
      $('#okOne').onclick = () => { setCell(date, slotKey, { items: sel, locked }); save(); closeSheet(); render(); };
    };
    const choice = (d, since) => {
      const on = sel.includes(d.id); const al = allergyHits(d, kids);
      const likes = db.children.filter(k => d.likedBy.includes(k.id));
      return `<button class="choice ${on ? 'on' : ''}" data-id="${esc(d.id)}">
        <span class="tick">${on ? '✓' : ''}</span>
        <span class="c-main"><b>${esc(d.name)}</b>${d.status === 'testar' ? ' <span class="tag">testar</span>' : ''}
        <small>${since.text} · ${likes.map(k => `<i class="dot" style="background:${safeColor(k.color)}"></i>${esc(k.name)}`).join(' ')}</small>
        ${al.length ? `<small class="warn">⚠️ ${esc(al.join(', '))}</small>` : ''}</span></button>`;
    };
    const sheet = openSheet(s.label, '', `meal-${slotKey}`);
    draw();
  }

  // ---------- Aba Semana ----------
  function renderWeek() {
    const m = $('#agendaBody'); const kids = activeKids(); const ws = state.week;
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const t = today();
    m.innerHTML = `
      <div class="toolbar">
        <button class="pill icon-btn" id="wprev">‹</button>
        <span class="pill date-pill">${fmtShort(ws)} – ${fmtShort(addDays(ws, 6))}</span>
        <button class="pill icon-btn" id="wnext">›</button>
        ${kidSelect()}
      </div>
      <div class="actions row">
        <button class="btn btn-pink" id="sugWeek">✨ Sugerir semana</button>
        <button class="btn" id="more" aria-label="Mais opções">⋯</button>
      </div>
      <div class="week">${days.map(date => `
        <section class="day ${date === t ? 'today' : ''}">
          <button class="day-head" data-date="${date}"><b>${DOW[parseISO(date).getDay()]}${schoolHoliday(date) ? ' <span class="tag">feriado</span>' : ''}</b><span>${fmtShort(date)}${date === t ? ' · hoje' : ''}</span></button>
          <div class="slots">${SLOTS.map(s => {
            const c = cell(date, s.key); const school = schoolInfo(date, s.key, kids);
            const names = c ? c.items.map(id => dish(id)).filter(Boolean).map(d => esc(d.name)) : [];
            return `<button class="slot meal-${s.key}" data-date="${date}" data-slot="${s.key}">
              <span class="slot-k">${s.short}${c && c.locked ? ' 🔒' : ''}</span>
              <span class="slot-v">${school ? `<span class="sch-mini">${schoolBadge(school, true)}</span>${names.length ? ' + ' : ''}` : ''}${names.join(' + ') || (school ? '' : '<i>—</i>')}</span></button>`;
          }).join('')}</div>
        </section>`).join('')}</div>`;
    bindKidSelect();
    $('#wprev').onclick = () => { state.week = addDays(ws, -7); render(); };
    $('#wnext').onclick = () => { state.week = addDays(ws, 7); render(); };
    $$('.slot', m).forEach(b => b.onclick = () => openSlot(b.dataset.date, b.dataset.slot));
    $$('.day-head', m).forEach(b => b.onclick = () => { state.date = b.dataset.date; setAgendaMode('dia'); go('agenda'); });
    $('#sugWeek').onclick = () => {
      const from = ws < t ? t : ws; const ds = days.filter(d => d >= from);
      if (!ds.length) return toast('Essa semana já passou');
      const n = planRange(ds); toast(n ? `${n} refeições sugeridas 🎉` : noSuggestionMsg()); render();
    };
    $('#more').onclick = () => {
      const sh = openSheet('Opções da semana', `
        <div class="stack">
          <button class="btn" id="reSug">🔄 Refazer sugestões (mantém os travados)</button>
          <button class="btn" id="clrW">🧹 Limpar semana (mantém os travados)</button>
          <button class="btn" id="copyW">📋 Copiar cardápio como texto</button>
        </div>`);
      $('#reSug', sh.body).onclick = () => {
        const ds = days.filter(d => d >= t);
        if (!ds.length) { closeSheet(); return toast('Essa semana já passou'); }
        const n = planRange(ds, false); closeSheet(); render(); toast(n ? 'Sugestões refeitas' : noSuggestionMsg());
      };
      $('#clrW', sh.body).onclick = () => { days.forEach(d => SLOTS.forEach(s => { const c = cell(d, s.key); if (c && !c.locked) setCell(d, s.key, null); })); save(); closeSheet(); render(); };
      $('#copyW', sh.body).onclick = () => { shareText(weekText(days)); closeSheet(); };
    };
  }
  function weekText(days) {
    return 'Cardápio Comelança\n' + days.map(date => `\n${DOW[parseISO(date).getDay()]} ${fmtShort(date)}\n` + SLOTS.map(s => {
      const c = cell(date, s.key); const names = c ? c.items.map(id => dish(id)).filter(Boolean).map(d => d.name) : [];
      const si = schoolInfo(date, s.key, activeKids()); if (si) names.unshift('Escola: ' + si.text);
      return `• ${s.label}: ${names.join(' + ') || '—'}`;
    }).join('\n')).join('\n');
  }

  // ---------- Cardápio da escola ----------
  const SCHOOL_SLOTS = ['lanche_manha', 'almoco', 'lanche_tarde', 'janta'];
  const VARIANTS = { regular: 'Cardápio regular', bercario: 'Berçário / Infantil I' };
  function schoolCfg() {
    const c = db.schoolCfg = db.schoolCfg || {};
    if (!Array.isArray(c.days)) c.days = null;
    c.slots = c.slots || { lanche_manha: true, almoco: true, lanche_tarde: true, janta: false };
    c.days = c.days || [1, 2, 3, 4, 5];
    c.kids = c.kids || {};
    return c;
  }
  const kidSchool = k => schoolCfg().kids[k.id] || { attends: true, variant: 'regular' };
  function schoolEntry(date) { const e = db.school[date]; return e ? normSchoolEntry(e) : null; }
  function schoolHoliday(date) { const e = schoolEntry(date); return !!(e && e.holiday && schoolCfg().days.includes(parseISO(date).getDay())); }
  // O que a escola serve nesta refeição para as crianças selecionadas (ou null)
  function schoolInfo(date, slot, kids) {
    const e = schoolEntry(date); const c = schoolCfg();
    if (!e || e.holiday || !c.slots[slot] || !c.days.includes(parseISO(date).getDay())) return null;
    const base = kids.length ? kids : db.children;
    const att = base.filter(k => kidSchool(k).attends);
    if (db.children.length && !att.length) return null;
    let text = '', detail = '';
    if (slot === 'almoco') {
      const a = e.almoco || {};
      text = [a.principal, a.guarnicao].filter(Boolean).join(' + ') || a.base || '';
      detail = [a.base, a.salada && 'Salada: ' + a.salada, a.sobremesa && 'Sobremesa: ' + a.sobremesa].filter(Boolean).join(' · ');
    } else if (slot === 'janta') {
      text = (e.janta || []).join(', ');
    } else {
      const v = e[slot] || {};
      const per = (att.length ? att : [null]).map(k => ({ k, t: (v[k ? kidSchool(k).variant : 'regular'] || v.regular || []).join(' + ') }));
      text = new Set(per.map(x => x.t)).size <= 1 ? per[0].t : per.map(x => `${x.k.name}: ${x.t}`).join(' · ');
    }
    if (!text) return null;
    const all = att.length === base.length;
    const al = textAllergyHits(text + ' , ' + detail, att);
    const warn = al.length ? `⚠️ Atenção: ${Array.from(new Set(al.map(h => `${h.kid.name} (${h.allergy}${window.Allergy.norm(h.term) !== window.Allergy.norm(h.allergy) ? ': ' + h.term : ''})`))).join(', ')}` : '';
    return { text, detail, all, warn, who: base.length > 1 && !all ? att.map(k => k.name).join(', ') : '' };
  }
  function schoolBadge(si, compact) {
    if (!si) return '';
    const who = si.who ? ` (${esc(si.who)})` : '';
    return compact ? `🏫${who} ${esc(si.text)}${si.warn ? ' ⚠️' : ''}` : `<span class="school">🏫 Escola${who}: ${esc(si.text)}${si.detail ? `<small>${esc(si.detail)}</small>` : ''}${si.warn ? `<span class="warn">${esc(si.warn)}</span>` : ''}</span>`;
  }

  let pdfReady = null;
  function loadPdfLib() {
    if (window.pdfjsLib) return Promise.resolve();
    return pdfReady = pdfReady || new Promise((res, rej) => {
      const sc = document.createElement('script'); sc.src = 'vendor/pdf.min.js';
      sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; res(); };
      sc.onerror = () => { pdfReady = null; rej(new Error('Não foi possível carregar o leitor de PDF')); };
      document.head.appendChild(sc);
    });
  }

  async function importSchoolPDF(f) {
    toast('Lendo o cardápio…');
    try {
      await loadPdfLib();
      const parsed = await window.SchoolPDF.parsePDF(await f.arrayBuffer(), new Date());
      if (!Object.keys(parsed.days).length) return toast('Não encontrei dias neste PDF. Confira se é o cardápio da escola.');
      openSchoolConfig(parsed);
    } catch (err) { toast('Não consegui ler este PDF: ' + (err.message || err)); }
  }
  function openSchool() {
    const sh = openSheet('🏫 Cardápio da escola', `
      <p class="muted">Importe o PDF do cardápio que a escola envia todo mês. O app lê o lanche da manhã, o almoço, o lanche da tarde e o jantar de cada dia, e reconhece os feriados.</p>
      <label class="btn btn-pink wide file-btn">📄 Importar cardápio (PDF)<input type="file" accept="application/pdf,.pdf" id="schF"></label>
      <button class="btn wide" id="schCfg">⚙️ Quais refeições são na escola</button>
      <button class="btn wide" id="schDishes">🍽️ Adicionar pratos da escola à base</button>
      <div id="schList"></div>`);
    const list = () => {
      const days = Object.keys(db.school).sort();
      const t = today();
      const upcoming = days.filter(d => d >= weekStart(t));
      $('#schList', sh.body).innerHTML = days.length ? `
        <h3>Dias importados <small class="muted">(${days.length})</small></h3>
        ${(upcoming.length ? upcoming : days).map(d => { const e = schoolEntry(d); const a = (e && e.almoco) || {};
          return `<div class="sch-row"><b>${DOW3[parseISO(d).getDay()]} ${fmtShort(d)}</b><span>${e.holiday ? '🏖️ Feriado' : esc([a.principal, a.guarnicao].filter(Boolean).join(' + ') || '—')}</span><button class="x" data-del="${esc(d)}" aria-label="Remover dia">✕</button></div>`; }).join('')}
        ${upcoming.length && upcoming.length < days.length ? `<p class="muted">Dias anteriores a esta semana ficam guardados no histórico.</p>` : ''}
        <div class="sheet-actions"><button class="btn btn-danger" id="schClr">Apagar cardápio escolar</button></div>` : '<p class="muted">Nenhum cardápio importado ainda.</p>';
      $$('[data-del]', sh.body).forEach(b => b.onclick = () => { delete db.school[b.dataset.del]; save(); list(); });
      const clr = $('#schClr', sh.body); if (clr) clr.onclick = async () => { if (await askConfirm('Apagar todo o cardápio escolar?', 'Os dias importados saem do calendário.', 'Apagar', true)) { db.school = {}; save(); list(); } };
    };
    $('#schCfg', sh.body).onclick = () => openSchoolConfig(null);
    $('#schDishes', sh.body).onclick = () => { sh.onClose = null; offerSchoolDishes(db.school); };
    $('#schF', sh.body).onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) { sh.onClose = null; importSchoolPDF(f); } };
    list();
    sh.onClose = () => render();
  }

  // ---------- Pratos da escola → base de pratos ----------
  const FOOD_LEXICON = {
    'file de frango': 'frango', frango: 'frango', sobrecoxa: 'frango', coxa: 'frango', 'carne moida': 'carne bovina', 'carne louca': 'carne bovina', 'carne de panela': 'carne bovina',
    carne: 'carne bovina', bife: 'carne bovina', picadinho: 'carne bovina', almondega: 'carne bovina', almondegas: 'carne bovina', escondidinho: 'carne bovina',
    pernil: 'carne suína', lombo: 'carne suína', bisteca: 'carne suína', linguica: 'linguiça suína', peixe: 'peixe', tilapia: 'peixe', ovos: 'ovo', ovo: 'ovo', omelete: 'ovo',
    arroz: 'arroz', feijoadinha: 'feijão', feijoada: 'feijão', feijao: 'feijão', macarrao: 'macarrão', 'batata doce': 'batata doce', batata: 'batata', mandioquinha: 'mandioquinha',
    mandioca: 'mandioca', cenoura: 'cenoura', abobrinha: 'abobrinha', abobora: 'abóbora', brocolis: 'brócolis', 'couve-flor': 'couve-flor', couve: 'couve', repolho: 'repolho',
    espinafre: 'espinafre', milho: 'milho', ervilha: 'ervilha', beterraba: 'beterraba', tomate: 'tomate', legumes: 'legumes', 'pao de queijo': 'queijo', queijo: 'queijo',
    parmesao: 'queijo', requeijao: 'requeijão', iogurte: 'iogurte', leite: 'leite', manteiga: 'manteiga', banana: 'banana', maca: 'maçã', pera: 'pera', mamao: 'mamão',
    melao: 'melão', melancia: 'melancia', uva: 'uva', laranja: 'laranja', manga: 'manga', abacaxi: 'abacaxi', goiaba: 'goiaba', morango: 'morango', 'frutas vermelhas': 'frutas vermelhas',
    'salada de frutas': 'frutas', aveia: 'aveia', mel: 'mel', chocolate: 'chocolate', 'creme de amendoim': 'amendoim', amendoim: 'amendoim', canela: 'canela', pao: 'pão',
    torrada: 'pão', bisnaguinha: 'pão', brioche: 'pão', cereal: 'cereal', polvilho: 'polvilho', tapioca: 'tapioca', crepioca: 'ovo', panqueca: 'ovo', bolo: 'farinha de trigo'
  };
  const FOOD_KEYS = Object.keys(FOOD_LEXICON).sort((a, b) => b.length - a.length);
  function guessIngredients(name) {
    let t = ' ' + norm(name).replace(/[^a-z0-9 -]/g, ' ').replace(/\s+/g, ' ') + ' ';
    const out = [];
    for (const k of FOOD_KEYS) {
      if (!t.includes(' ' + k + ' ')) continue;
      const v = FOOD_LEXICON[k]; if (!out.includes(v)) out.push(v);
      t = t.split(' ' + k + ' ').join(' ');
    }
    return out.slice(0, 5);
  }
  const cleanDishName = n => { const x = String(n || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim(); return x ? x[0].toUpperCase() + x.slice(1) : ''; };
  const HOME_SLOTS = { lanche_manha: ['lanche_manha'], lanche_tarde: ['lanche_tarde'], almoco: ['almoco', 'janta'], janta: ['janta', 'almoco'] };

  // Itens que a escola serve num dia, nas refeições marcadas como "na escola"
  function schoolItems(date, raw) {
    const c = schoolCfg(); const e = normSchoolEntry(raw); const out = [];
    if (!e || e.holiday || !c.days.includes(parseISO(date).getDay())) return out;
    const att = db.children.filter(k => kidSchool(k).attends);
    if (db.children.length && !att.length) return out;
    const variants = Array.from(new Set((att.length ? att : [null]).map(k => k ? kidSchool(k).variant : 'regular')));
    for (const slot of ['lanche_manha', 'lanche_tarde']) if (c.slots[slot]) {
      const v = e[slot] || {};
      new Set(variants.flatMap(x => (v[x] && v[x].length ? v[x] : v.regular) || []).map(cleanDishName)).forEach(n => out.push({ name: n, slot }));
    }
    if (c.slots.almoco && e.almoco.principal) out.push({ name: cleanDishName(e.almoco.principal), slot: 'almoco', note: e.almoco.guarnicao ? 'Na escola acompanha: ' + e.almoco.guarnicao : '' });
    if (c.slots.janta && e.janta[0]) {
      const main = e.janta[0].split(/,\s*/).filter(x => x.trim() && !/^(salada|folhas|alface)/i.test(x.trim()))[0];
      if (main) out.push({ name: cleanDishName(main), slot: 'janta' });
    }
    return out.filter(x => x.name.length >= 3);
  }

  // Pratos das refeições marcadas como "na escola" que ainda não estão na base
  function schoolDishCandidates(days) {
    const t = today(); const map = new Map();
    const add = (name, slot, date, note) => {
      const key = norm(name); let e = map.get(key);
      if (!e) map.set(key, e = { name, slot, slots: new Set(), count: 0, last: null, note: note || '' });
      HOME_SLOTS[slot].forEach(x => e.slots.add(x)); e.count++;
      if (date <= t && (!e.last || date > e.last)) e.last = date;
    };
    for (const date of Object.keys(days).sort()) schoolItems(date, days[date]).forEach(x => add(x.name, x.slot, date, x.note));
    const existing = new Set(db.dishes.map(d => norm(cleanDishName(d.name))));
    return Array.from(map.values()).filter(e => !existing.has(norm(e.name)))
      .sort((a, b) => SCHOOL_SLOTS.indexOf(a.slot) - SCHOOL_SLOTS.indexOf(b.slot) || b.count - a.count || a.name.localeCompare(b.name));
  }

  function offerSchoolDishes(days, quiet) {
    const list = schoolDishCandidates(days);
    if (!list.length) { if (!quiet) toast('Nenhum prato novo da escola para adicionar'); return; }
    const sh = openSheet('Pratos da escola', `
      <p class="muted">Encontrei <b>${list.length} pratos</b> nas refeições feitas na escola que ainda não estão na sua base. Os marcados entram em <b>Pratos</b> como “para testar” em casa. Os dias em que a escola serve cada prato contam como “comeram”, então a sugestão evita repetir em casa o que eles acabaram de comer lá.</p>
      <div class="sheet-actions left"><button class="btn small" id="sdAll">Marcar todos</button><button class="btn small" id="sdNone">Desmarcar todos</button></div>
      ${SCHOOL_SLOTS.map(slot => { const g = list.filter(e => e.slot === slot); return g.length ? `<h3>${SLOT[slot].label} <small class="muted">(${g.length})</small></h3><div class="stack">${g.map(e => { const ing = guessIngredients(e.name); return `
        <label class="opt meal-${slot}"><input type="checkbox" data-sd="${list.indexOf(e)}" checked><span>${esc(e.name)}<small class="muted sd-meta">${e.count}x no cardápio${ing.length ? ' · ' + esc(ing.join(', ')) : ''}</small></span></label>`; }).join('')}</div>` : ''; }).join('')}
      <div class="sheet-actions sticky-actions"><button class="btn" id="sdNo">Agora não</button><button class="btn btn-pink" id="sdOk">Adicionar aos pratos</button></div>`);
    const boxes = () => $$('[data-sd]', sh.body);
    const upd = () => { const n = boxes().filter(b => b.checked).length; $('#sdOk', sh.body).textContent = n ? `Adicionar ${n} prato${n > 1 ? 's' : ''}` : 'Adicionar aos pratos'; };
    boxes().forEach(b => b.onchange = upd); upd();
    $('#sdAll', sh.body).onclick = () => { boxes().forEach(b => b.checked = true); upd(); };
    $('#sdNone', sh.body).onclick = () => { boxes().forEach(b => b.checked = false); upd(); };
    $('#sdNo', sh.body).onclick = () => closeSheet();
    $('#sdOk', sh.body).onclick = () => {
      const chosen = boxes().filter(b => b.checked).map(b => list[+b.dataset.sd]);
      if (!chosen.length) return toast('Marque pelo menos um prato');
      const att = db.children.filter(k => kidSchool(k).attends).map(k => k.id);
      chosen.forEach(e => db.dishes.push({
        id: uid('d'), name: e.name.slice(0, 120), ingredients: guessIngredients(e.name), slots: SLOTS.map(x => x.key).filter(k => e.slots.has(k)),
        likedBy: att.length ? att : db.children.map(k => k.id), notes: ['Servido na escola', e.note].filter(Boolean).join(' · '), variations: {},
        status: 'testar', lastServed: e.last, source: 'escola', url: ''
      }));
      save(); closeSheet(); render(); toast(`${chosen.length} prato(s) da escola adicionados 🍽️`);
    };
  }

  // O cardápio da escola substitui o que estava planejado em casa nas refeições feitas na escola.
  // Só remove quando todas as crianças comem na escola (se alguma fica em casa, o prato de casa continua).
  function applySchoolOverride(dates) {
    let n = 0;
    for (const date of dates) for (const slot of SCHOOL_SLOTS) {
      const c = cell(date, slot); if (!c) continue;
      const si = schoolInfo(date, slot, db.children);
      if (si && si.all) { setCell(date, slot, null); n++; }
    }
    return n;
  }

  // Caixa de diálogo: quais refeições são feitas na escola (e por qual criança)
  function openSchoolConfig(parsed) {
    const c = schoolCfg();
    let summary = '';
    const days = parsed ? parsed.days : null;
    const J = v => (v || []).join(' + ');
    if (parsed) {
      const ds = Object.keys(days).sort(); const hol = ds.filter(d => days[d].holiday);
      const kept = ds.filter(d => { const e = db.school[d]; return e && e.src && parsed.src && e.src > parsed.src; });
      summary = `<div class="card-plain found"><b>✅ Cardápio lido!</b><br>${ds.length - hol.length} dias de aula de ${fmtShort(ds[0])} a ${fmtShort(ds[ds.length - 1])}${hol.length ? ` · ${hol.length} feriado${hol.length > 1 ? 's' : ''} (${hol.map(fmtShort).join(', ')})` : ''}
        ${kept.length ? `<br><small class="muted">${kept.length} dia(s) (${kept.map(fmtShort).join(', ')}) já vieram de um cardápio mais novo e serão mantidos.</small>` : ''}</div>
        ${parsed.warnings.length ? `<div class="card-plain warnbox"><b>⚠️ Confira:</b><ul>${parsed.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
        <details class="preview"><summary>🔎 Conferir e corrigir o que foi lido</summary>
        ${ds.map(d => { const e = days[d]; return `<div class="pv-day"><b>${DOW3[parseISO(d).getDay()]} ${fmtShort(d)}</b>${e.holiday ? ' <span class="tag">feriado</span>' : `
          <label>Lanche da manhã<input data-pv="${esc(d)}" data-f="lm" value="${esc(J(e.lanche_manha.regular))}"></label>
          <label>Almoço — prato principal<input data-pv="${esc(d)}" data-f="principal" value="${esc(e.almoco.principal)}"></label>
          <label>Almoço — guarnição<input data-pv="${esc(d)}" data-f="guarnicao" value="${esc(e.almoco.guarnicao)}"></label>
          <label>Lanche da tarde<input data-pv="${esc(d)}" data-f="lt" value="${esc(J(e.lanche_tarde.regular))}"></label>
          <label>Jantar<input data-pv="${esc(d)}" data-f="janta" value="${esc((e.janta || []).join(', '))}"></label>`}</div>`; }).join('')}
        <p class="muted">Nos lanches, separe os itens com “+”. A versão do berçário acompanha a correção quando era igual à regular.</p></details>`;
    }
    const sh = openSheet(parsed ? 'Importar cardápio' : 'Refeições na escola', `
      ${summary}
      <h3>Quais refeições as crianças fazem na escola?</h3>
      <div class="stack">${SCHOOL_SLOTS.map(k => `<label class="opt meal-${k}"><input type="checkbox" name="ss" value="${k}" ${c.slots[k] ? 'checked' : ''}><span>${SLOT[k].label}</span></label>`).join('')}</div>
      <h3>Dias de aula</h3>
      <div class="chips">${[1, 2, 3, 4, 5, 6].map(d => `<label class="chip"><input type="checkbox" name="sd" value="${d}" ${c.days.includes(d) ? 'checked' : ''}>${DOW3[d]}</label>`).join('')}</div>
      ${db.children.length ? `<h3>Crianças</h3>${db.children.map(k => { const ks = kidSchool(k); return `
        <div class="kid-school"><label class="check"><input type="checkbox" data-att="${esc(k.id)}" ${ks.attends ? 'checked' : ''}><i class="dot" style="background:${safeColor(k.color)}"></i><b>${esc(k.name)}</b> vai à escola</label>
        <select data-var="${esc(k.id)}">${Object.entries(VARIANTS).map(([v, l]) => `<option value="${v}" ${ks.variant === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`; }).join('')}` : ''}
      <p class="muted">As refeições marcadas aparecem no calendário como “🏫 Escola” e não entram na sugestão automática. A janta em casa evita repetir o que foi servido no almoço da escola.</p>
      <div class="sheet-actions"><button class="btn" id="cfgCancel">Cancelar</button><button class="btn btn-pink" id="cfgOk">${parsed ? 'Importar' : 'Salvar'}</button></div>`);
    $('#cfgCancel', sh.body).onclick = () => closeSheet();
    $('#cfgOk', sh.body).onclick = () => {
      const slots = {}; SCHOOL_SLOTS.forEach(k => slots[k] = false); $$('input[name=ss]:checked', sh.body).forEach(i => slots[i.value] = true);
      c.slots = slots;
      c.days = $$('input[name=sd]:checked', sh.body).map(i => +i.value);
      db.children.forEach(k => { const a = $(`[data-att="${k.id}"]`, sh.body), v = $(`[data-var="${k.id}"]`, sh.body); c.kids[k.id] = { attends: a ? a.checked : true, variant: v && VARIANTS[v.value] ? v.value : 'regular' }; });
      if (parsed) {
        // aplica correções da prévia
        $$('[data-pv]', sh.body).forEach(i => {
          const e = days[i.dataset.pv]; if (!e || e.holiday) return; const val = i.value.trim();
          const snack = (o) => { const orig = J(o.regular); if (val === orig) return; const items = val.split(/\s*\+\s*/).filter(Boolean); if (J(o.bercario) === orig) o.bercario = items; o.regular = items; };
          if (i.dataset.f === 'lm') snack(e.lanche_manha); else if (i.dataset.f === 'lt') snack(e.lanche_tarde);
          else if (i.dataset.f === 'janta') e.janta = val ? [val] : [];
          else e.almoco[i.dataset.f] = val;
        });
        for (const d in days) {
          const old = db.school[d];
          if (old && old.src && parsed.src && old.src > parsed.src) continue; // não sobrescreve dias vindos de um cardápio mais novo
          const e = normSchoolEntry(Object.assign({}, days[d], { src: parsed.src }));
          if (e) db.school[d] = e;
        }
      }
      const replaced = applySchoolOverride(parsed ? Object.keys(days) : Object.keys(db.school));
      save(); closeSheet(); render();
      const extra = replaced ? ` · ${replaced} refeição(ões) de casa substituída(s) pela escola` : '';
      toast((parsed ? 'Cardápio da escola importado 🏫' : 'Configuração salva') + extra);
      if (parsed) setTimeout(() => offerSchoolDishes(days, true), 350);
    };
  }

  // ---------- Aba Pratos ----------
  function dishListHTML() {
    const q = norm(state.dishQuery);
    const list = db.dishes.filter(d => state.dishFilter === 'all' || (state.dishFilter === 'testar' ? d.status === 'testar' : state.dishFilter === 'escola' ? d.source === 'escola' : d.slots.includes(state.dishFilter)))
      .filter(d => !q || norm(d.name + ' ' + d.ingredients.join(' ')).includes(q))
      .filter(d => state.kid === 'all' || d.likedBy.includes(state.kid))
      .map(d => ({ d, since: sinceLabel(d.id) })).sort((a, b) => b.since.days - a.since.days);
    return list.map(({ d, since }) => `
        <button class="dish" data-id="${esc(d.id)}">
          <span class="d-top"><b>${esc(d.name)}</b>${d.source === 'escola' ? '<span class="tag tag-school">🏫 escola</span>' : ''}${d.status === 'testar' ? '<span class="tag">testar</span>' : ''}<span class="since ${since.days > 10 ? 'old' : ''}">${since.text}</span></span>
          <span class="d-ing">${d.ingredients.map(esc).join(' · ')}</span>
          <span class="d-meta"><span class="slot-dots">${SLOTS.map(s => `<i class="sd meal-${s.key} ${d.slots.includes(s.key) ? 'on' : ''}" title="${s.label}">${s.short[0]}</i>`).join('')}</span>
          <span class="likes">${db.children.filter(k => d.likedBy.includes(k.id)).map(k => `<i class="dot" style="background:${safeColor(k.color)}"></i>${esc(k.name)}`).join(' ')}</span></span>
          ${d.notes ? `<span class="d-note">📝 ${esc(d.notes)}</span>` : ''}
        </button>`).join('') || (db.dishes.length ? '<p class="muted center">Nenhum prato encontrado.</p>' : '<div class="center empty-dishes"><p class="muted">Nenhum prato cadastrado ainda.<br>Toque no <b>+</b> para cadastrar um, ou inclua vários de uma vez pela planilha Excel.</p><button class="btn" id="goCad2">📋 Planilha Excel (Cadastro)</button></div>');
  }
  function renderDishes() {
    const m = $('#main');
    m.innerHTML = `
      <div class="toolbar"><input class="pill search" id="dq" type="search" placeholder="Buscar prato ou ingrediente" value="${esc(state.dishQuery)}">${kidSelect()}</div>
      <div class="chips">${[['all', 'Todos'], ...SLOTS.map(s => [s.key, s.short]), ['testar', 'Para testar'], ['escola', '🏫 Da escola']].map(([k, l]) => `<button class="chip ${state.dishFilter === k ? 'on' : ''} ${SLOT[k] ? 'meal-' + k : ''}" data-f="${k}">${l}</button>`).join('')}</div>
      <p class="muted count" id="dCount"></p>
      <div class="dish-list"></div>
      <button class="fab" id="addD" aria-label="Adicionar prato">+</button>`;
    const drawList = () => {
      const L = $('.dish-list', m); L.innerHTML = dishListHTML(); const n = $$('.dish', L).length;
      $('#dCount', m).textContent = db.dishes.length ? (n === db.dishes.length ? `${n} prato${n === 1 ? '' : 's'} cadastrado${n === 1 ? '' : 's'}` : `${n} de ${db.dishes.length} pratos`) : '';
      $$('.dish', L).forEach(b => b.onclick = () => editDish(b.dataset.id));
      const gc = $('#goCad2', L); if (gc) gc.onclick = () => go('cadastro');
    };
    drawList();
    bindKidSelect();
    $('#dq').oninput = e => { state.dishQuery = e.target.value; drawList(); }; // só a lista é redesenhada (não atrapalha o teclado)
    $$('.chip', m).forEach(b => b.onclick = () => { state.dishFilter = b.dataset.f; $$('.chip', m).forEach(x => x.classList.toggle('on', x === b)); drawList(); });
    $('#addD').onclick = () => editDish(null);
  }

  function editDish(id, preset) {
    const isNew = !id;
    const d = id ? JSON.parse(JSON.stringify(dish(id))) : Object.assign({ id: uid('d'), name: '', ingredients: [], slots: [], likedBy: db.children.map(c => c.id), notes: '', variations: {}, status: 'aprovado', lastServed: null, source: 'manual' }, preset || {});
    const sh = openSheet(isNew ? 'Novo prato' : 'Editar prato', `
      <label class="field"><span>Nome do prato</span><input id="fN" value="${esc(d.name)}"></label>
      <label class="field"><span>Ingredientes principais (separe por vírgula)</span><input id="fI" value="${esc(d.ingredients.join(', '))}"></label>
      <div class="field"><span>Servido em</span><div class="chips">${SLOTS.map(s => `<label class="chip meal-${s.key}"><input type="checkbox" name="sl" value="${s.key}" ${d.slots.includes(s.key) ? 'checked' : ''}>${s.short}</label>`).join('')}</div></div>
      <div class="field"><span>Quem gosta</span><div class="chips">${db.children.map(k => `<label class="chip"><input type="checkbox" name="lk" value="${esc(k.id)}" ${d.likedBy.includes(k.id) ? 'checked' : ''}><i class="dot" style="background:${safeColor(k.color)}"></i>${esc(k.name)}</label>`).join('')}</div></div>
      ${db.children.map(k => `<label class="field"><span>Jeito de servir para ${esc(k.name)} (opcional)</span><input data-var="${esc(k.id)}" value="${esc((d.variations || {})[k.id] || '')}" placeholder="ex.: com canela"></label>`).join('')}
      <label class="field"><span>Observações</span><textarea id="fO" rows="2">${esc(d.notes)}</textarea></label>
      <label class="field"><span>Última vez que comeram (se lembrar)</span><input type="date" id="fL" max="${today()}" value="${esc(isDate(d.lastServed) ? d.lastServed : '')}"></label>
      <label class="field"><span>Situação</span><select id="fS">
        <option value="aprovado" ${d.status === 'aprovado' ? 'selected' : ''}>Aprovado pelas crianças</option>
        <option value="testar" ${d.status === 'testar' ? 'selected' : ''}>Para testar</option>
        <option value="arquivado" ${d.status === 'arquivado' ? 'selected' : ''}>Arquivado (não sugerir)</option></select></label>
      ${safeUrl(d.url) ? `<p><a href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener" class="link">🔗 Ver receita original</a></p>` : ''}
      <div class="sheet-actions">${isNew ? '' : '<button class="btn btn-danger" id="fDel">Excluir</button>'}<button class="btn btn-pink" id="fSave">Salvar</button></div>`);
    $('#fSave', sh.body).onclick = () => {
      d.name = $('#fN', sh.body).value.trim();
      if (!d.name) return toast('Dê um nome ao prato');
      d.ingredients = splitList($('#fI', sh.body).value).map(s => s.toLowerCase());
      d.slots = $$('input[name=sl]:checked', sh.body).map(i => i.value);
      d.likedBy = $$('input[name=lk]:checked', sh.body).map(i => i.value);
      d.variations = {}; $$('[data-var]', sh.body).forEach(i => { if (i.value.trim()) d.variations[i.dataset.var] = i.value.trim(); });
      d.notes = $('#fO', sh.body).value.trim(); d.lastServed = isDate($('#fL', sh.body).value) ? $('#fL', sh.body).value : null; d.status = $('#fS', sh.body).value;
      d.url = safeUrl(d.url);
      if (!d.slots.length) return toast('Marque pelo menos uma refeição');
      const di = db.dishes.findIndex(x => x.id === d.id);
      if (isNew || di < 0) db.dishes.push(d); else db.dishes[di] = d;
      save(); closeSheet(); render(); toast(isNew ? 'Prato adicionado' : 'Prato salvo');
    };
    const del = $('#fDel', sh.body);
    if (del) del.onclick = async () => {
      if (!(await askConfirm(`Excluir “${d.name}”?`, 'Ele também sai do calendário.', 'Excluir', true))) return;
      db.dishes = db.dishes.filter(x => x.id !== d.id);
      for (const date in db.plan) for (const k in db.plan[date]) { const c = db.plan[date][k]; c.items = c.items.filter(x => x !== d.id); setCell(date, k, c); }
      save(); closeSheet(); render();
    };
  }

  // ---------- Aba Filhos ----------
  // Idade calculada a partir da data de nascimento
  function ageText(k) {
    if (k.birth) {
      const b = parseISO(k.birth), t = new Date();
      let y = t.getFullYear() - b.getFullYear(), m = t.getMonth() - b.getMonth();
      if (t.getDate() < b.getDate()) m--;
      if (m < 0) { y--; m += 12; }
      if (y < 0) return '';
      const parts = [];
      if (y > 0) parts.push(`${y} ano${y === 1 ? '' : 's'}`);
      if (y < 3 && m > 0) parts.push(`${m} ${m === 1 ? 'mês' : 'meses'}`);
      if (!parts.length) parts.push('recém-nascido(a)');
      const bday = b.getDate() === t.getDate() && b.getMonth() === t.getMonth() ? ' 🎂 Feliz aniversário!' : '';
      return `${parts.join(' e ')} · nasceu em ${pad(b.getDate())}/${pad(b.getMonth() + 1)}/${b.getFullYear()}${bday}`;
    }
    if (k.age !== '' && k.age != null) return `${k.age} anos — cadastre a data de nascimento`;
    return 'Data de nascimento não informada';
  }
  // ---------- Lista de compras ----------
  const shopTask = () => window.Gov ? db.gov.tasks.find(t => t.shop && t.active) : null;
  // Ingredientes dos pratos planejados de hoje até daqui a 6 dias
  function weekIngredients() {
    const t = today(); const count = new Map();
    for (let i = 0; i < 7; i++) {
      const day = db.plan[addDays(t, i)] || {};
      for (const k in day) for (const id of day[k].items) {
        const d = dish(id); if (!d) continue;
        d.ingredients.forEach(ing => { const key = norm(ing); if (!key || ['sal', 'agua', 'oleo'].includes(key)) return; const e = count.get(key) || { name: ing, dishes: new Set() }; e.dishes.add(d.name); count.set(key, e); });
      }
    }
    const have = new Set(db.shopping.filter(x => !x.done).map(x => norm(x.name)));
    return Array.from(count.entries()).filter(([k]) => !have.has(k)).map(([, e]) => ({ name: e.name, dishes: Array.from(e.dishes) }))
      .sort((a, b) => b.dishes.length - a.dishes.length || a.name.localeCompare(b.name));
  }
  function addShopItem(name, qty, source) {
    name = String(name || '').trim().slice(0, 80); if (!name) return false;
    const ex = db.shopping.find(x => !x.done && norm(x.name) === norm(name));
    if (ex) { if (qty) ex.qty = qty; return false; }
    db.shopping.push({ id: uid('s'), name: name[0].toUpperCase() + name.slice(1), qty: String(qty || '').trim().slice(0, 30), done: false, source: source || 'manual', added: today(), doneAt: null });
    return true;
  }
  function syncShopTask() { // mantém o título da tarefa de compras com o número de itens
    const t = shopTask(); if (!t) return;
    const n = db.shopping.filter(x => !x.done).length;
    t.title = n ? `Fazer as compras (${n} ${n === 1 ? 'item' : 'itens'})` : 'Fazer as compras';
  }
  function shopText() {
    const pend = db.shopping.filter(x => !x.done);
    return { count: pend.length, preview: pend.slice(0, 4).map(x => x.name).join(', ') + (pend.length > 4 ? '…' : '') };
  }
  // Concluir a tarefa de compras no Governança marca os itens como comprados
  function shopDone() { const td = today(); const ids = []; db.shopping.forEach(x => { if (!x.done) { x.done = true; x.doneAt = td; ids.push(x.id); } }); return ids; }
  function shopUndo(ids) { db.shopping.forEach(x => { if (ids.includes(x.id)) { x.done = false; x.doneAt = null; } }); syncShopTask(); }
  function openShopping() { state.module = 'come'; go('compras'); const app = $('#app'); app.classList.remove('slide-left', 'slide-right'); void app.offsetWidth; app.classList.add('slide-left'); }

  function renderShopping() {
    const m = $('#main');
    const pend = db.shopping.filter(x => !x.done); const bought = db.shopping.filter(x => x.done);
    const st = shopTask();
    const row = x => `<div class="shop-row ${x.done ? 'done' : ''}">
        <label class="shop-check"><input type="checkbox" data-shop="${esc(x.id)}" ${x.done ? 'checked' : ''}><i></i></label>
        <span class="shop-name"><b>${esc(x.name)}</b>${x.qty ? ` <small>${esc(x.qty)}</small>` : ''}${x.source === 'cardapio' ? ' <small class="tag">cardápio</small>' : ''}</span>
        <button class="x" data-del="${esc(x.id)}" aria-label="Remover ${esc(x.name)}">✕</button></div>`;
    m.innerHTML = `
      <form class="shop-add" id="shopAdd" autocomplete="off">
        <input class="pill search" id="shopName" placeholder="Adicionar item (ex.: leite)" enterkeyhint="done" maxlength="80">
        <input class="pill search shop-qty" id="shopQty" placeholder="Qtd." maxlength="30">
        <button class="btn btn-pink" type="submit" aria-label="Adicionar">+</button>
      </form>
      <button class="btn wide" id="shopWeek">🥕 Ingredientes do cardápio da semana</button>
      ${window.Gov ? `<section class="card-plain shop-gov ${st ? 'on' : ''}">
        ${st ? `<b>🏠 Tarefa no Governança: “${esc(st.title)}”</b><p class="muted">Ao concluir a tarefa no Governança, os itens da lista ficam marcados como comprados.</p>
          <button class="btn wide" id="shopGoTask">Ver no Governança ›</button>`
          : `<b>🏠 Virar tarefa no Governança</b><p class="muted">Cria a tarefa “Fazer as compras” na pilha de tarefas, com esta lista.</p>
          <button class="btn btn-pink wide" id="shopToTask" ${pend.length ? '' : 'disabled'}>🛒 Virar tarefa no Governança</button>`}
      </section>` : ''}
      <h3 class="shop-h">Para comprar <small class="muted">(${pend.length})</small></h3>
      <div class="shop-list">${pend.map(row).join('') || '<p class="muted center">A lista está vazia. Adicione itens acima.</p>'}</div>
      ${bought.length ? `<h3 class="shop-h">Comprados <small class="muted">(${bought.length})</small></h3><div class="shop-list">${bought.map(row).join('')}</div>
        <div class="actions"><button class="btn" id="shopClear">🧹 Limpar comprados</button></div>` : ''}
      ${pend.length ? '<div class="actions"><button class="btn" id="shopShare">📋 Compartilhar lista</button></div>' : ''}`;
    $('#shopAdd', m).onsubmit = e => {
      e.preventDefault();
      const nm = $('#shopName', m).value; if (!nm.trim()) return toast('Digite um item');
      const ok = addShopItem(nm, $('#shopQty', m).value, 'manual');
      syncShopTask(); save(); render(); toast(ok ? 'Item adicionado' : 'Esse item já está na lista');
      setTimeout(() => { const i = $('#shopName'); if (i) i.focus(); }, 50);
    };
    $$('[data-shop]', m).forEach(c => c.onchange = () => { const x = db.shopping.find(y => y.id === c.dataset.shop); if (!x) return; x.done = c.checked; x.doneAt = c.checked ? today() : null; syncShopTask(); save(); render(); });
    $$('[data-del]', m).forEach(b => b.onclick = () => { db.shopping = db.shopping.filter(y => y.id !== b.dataset.del); syncShopTask(); save(); render(); });
    const cl = $('#shopClear', m); if (cl) cl.onclick = () => { db.shopping = db.shopping.filter(y => !y.done); save(); render(); toast('Comprados removidos da lista'); };
    const sh = $('#shopShare', m); if (sh) sh.onclick = () => shareText('Lista de compras\n' + pend.map(x => `• ${x.name}${x.qty ? ' — ' + x.qty : ''}`).join('\n'));
    const tt = $('#shopToTask', m); if (tt) tt.onclick = () => {
      const td = today();
      db.gov.tasks.push({ id: uid('t'), title: 'Fazer as compras', icon: '🛒', cat: 'compras', who: 'ambos', repeat: { type: 'none' }, due: td, active: true, urgent: false, meal: null, notes: '', created: td, source: 'lista', shop: true });
      syncShopTask(); save(); render(); toast('Tarefa criada no Governança 🛒');
    };
    const gt = $('#shopGoTask', m); if (gt) gt.onclick = () => { switchModule('gov', 'right'); };
    $('#shopWeek', m).onclick = () => {
      const list = weekIngredients();
      if (!list.length) return toast(Object.keys(db.plan).length ? 'Os ingredientes do cardápio da semana já estão na lista' : 'Nenhum prato planejado nos próximos 7 dias');
      const sh2 = openSheet('Ingredientes da semana', `
        <p class="muted">Ingredientes dos pratos planejados de hoje até ${fmtShort(addDays(today(), 6))}. Desmarque o que já tem em casa.</p>
        <div class="stack">${list.map((x, i) => `<label class="opt"><input type="checkbox" data-wi="${i}" checked><span>${esc(x.name)} <small class="muted">· ${esc(x.dishes.slice(0, 3).join(', '))}${x.dishes.length > 3 ? '…' : ''}</small></span></label>`).join('')}</div>
        <div class="sheet-actions sticky-actions"><button class="btn" id="wiNo">Cancelar</button><button class="btn btn-pink" id="wiOk">Adicionar à lista</button></div>`);
      $('#wiNo', sh2.body).onclick = () => closeSheet();
      $('#wiOk', sh2.body).onclick = () => {
        let n = 0; $$('[data-wi]', sh2.body).forEach(c => { if (c.checked && addShopItem(list[+c.dataset.wi].name, '', 'cardapio')) n++; });
        syncShopTask(); save(); closeSheet(); render(); toast(n ? `${n} ingrediente(s) adicionado(s)` : 'Nada novo para adicionar');
      };
    };
  }

  function renderCadastro() {
    const m = $('#main');
    const schoolDays = Object.keys(db.school);
    const sd = schoolDays.filter(d => !db.school[d].holiday).sort();
    m.innerHTML = `
      ${syncSectionHTML()}
      <section class="cad">
        <h2 class="cad-h">👶 Filhos</h2>
        <div class="kids">${db.children.map(k => `
          <button class="kid" data-id="${esc(k.id)}" style="--kc:${safeColor(k.color)}">
            <span class="avatar">${esc(k.name[0] || '?')}</span>
            <span class="k-body"><b>${esc(k.name)}</b><small>${esc(ageText(k))}</small>
            <span class="k-al">${(k.allergies || []).length ? k.allergies.map(a => `<span class="tag tag-warn">⚠️ ${esc(a)}</span>`).join(' ') : '<small class="muted">Sem alergias cadastradas</small>'}</span>
            <small class="muted">${db.dishes.filter(d => d.likedBy.includes(k.id)).length} pratos favoritos</small></span>
          </button>`).join('') || '<p class="muted">Nenhuma criança cadastrada ainda.</p>'}</div>
        <button class="btn btn-pink wide" id="addK">+ Cadastrar criança</button>
      </section>

      <section class="cad">
        <h2 class="cad-h">📊 Pratos pela planilha Excel</h2>
        <p class="muted">Para incluir vários pratos de uma vez: baixe o modelo, preencha (no computador ou no celular) e envie de volta. ${db.dishes.length ? `Hoje há <b>${db.dishes.length}</b> prato(s) cadastrado(s).` : ''}</p>
        ${excelButtonsHTML()}
        <button class="btn wide" id="addD1">➕ Cadastrar um prato</button>
      </section>

      <section class="cad">
        <h2 class="cad-h">🏫 Cardápio da escola</h2>
        <p class="muted">Importe o PDF que a escola envia todo mês. ${sd.length ? `Importado: <b>${sd.length}</b> dia(s) de aula, de ${fmtShort(sd[0])} a ${fmtShort(sd[sd.length - 1])}.` : 'Nenhum cardápio importado ainda.'}</p>
        <label class="btn btn-pink wide file-btn">📄 Importar cardápio da escola (PDF)<input type="file" accept="application/pdf,.pdf" id="cadPdf"></label>
        <div class="excel-btns">
          <button class="btn" id="cadSchCfg">⚙️ Refeições na escola</button>
          <button class="btn" id="cadSchView" ${schoolDays.length ? '' : 'disabled'}>📋 Ver dias importados</button>
        </div>
        ${schoolDays.length ? '<button class="btn wide" id="cadSchDishes">🍽️ Adicionar pratos da escola à base</button>' : ''}
      </section>

      <section class="cad">
        <h2 class="cad-h">💾 Backup</h2>
        <p class="muted">Os dados ficam guardados neste aparelho. Gere um backup de vez em quando e use-o para levar o cardápio a outro celular.</p>
        <p class="muted">${db.meta.lastBackup ? 'Último backup: <b>' + sinceText(db.meta.lastBackup) + '</b>' : 'Nenhum backup gerado ainda.'}</p>
        ${isIOS && !isStandalone() ? '<p class="muted">📱 Você está no Safari. Os dados daqui ficam separados do app instalado pela Tela de Início — se já começou por aqui, gere um backup e importe no app instalado.</p>' : ''}
        <div class="excel-btns">
          <button class="btn btn-pink" id="exp">📤 Gerar backup deste aparelho</button>
          <button class="btn" id="imp">📥 Importar backup de outro aparelho</button>
        </div>
      </section>`;
    $$('.kid', m).forEach(b => b.onclick = () => editKid(b.dataset.id));
    $('#addK').onclick = () => editKid(null);
    bindSyncSection(m);
    $('#addD1').onclick = () => editDish(null);
    bindExcelButtons(m);
    $('#cadPdf').onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) importSchoolPDF(f); };
    $('#cadSchCfg').onclick = () => openSchoolConfig(null);
    $('#cadSchView').onclick = () => openSchool();
    const sdb = $('#cadSchDishes'); if (sdb) sdb.onclick = () => offerSchoolDishes(db.school);
    $('#exp').onclick = () => exportBackup();
    $('#imp').onclick = () => {
      const sh = openSheet('Importar backup', `<p class="muted">Escolha o arquivo de backup (.json) gerado no outro aparelho. Isso substitui os dados deste aparelho (os atuais ficam guardados para desfazer).</p>
        <label class="btn btn-pink wide file-btn">📂 Escolher arquivo de backup<input type="file" accept=".json,application/json,text/plain" id="impF"></label>
        <details><summary class="muted">Ou cole o texto do backup</summary><textarea id="impT" rows="6"></textarea><div class="sheet-actions"><button class="btn" id="impOk">Importar texto</button></div></details>
        ${hasPrev() ? '<div class="sheet-actions"><button class="btn" id="impUndo">↩️ Desfazer a última importação</button></div>' : ''}`);
      $('#impOk', sh.body).onclick = () => importData($('#impT', sh.body).value);
      $('#impF', sh.body).onchange = async e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) importData(await f.text()); };
      const u = $('#impUndo', sh.body); if (u) u.onclick = () => { restorePrev(); closeSheet(); render(); toast('Importação desfeita'); };
    };
  }
  function editKid(id) {
    const isNew = !id;
    const k = id ? Object.assign({}, kid(id)) : { id: uid('c'), name: '', birth: null, allergies: [], color: KID_COLORS[db.children.length % KID_COLORS.length] };
    const sh = openSheet(isNew ? 'Nova criança' : 'Editar ' + k.name, `
      <label class="field"><span>Nome</span><input id="kN" value="${esc(k.name)}"></label>
      <label class="field"><span>Data de nascimento</span><input id="kB" type="date" max="${today()}" value="${esc(k.birth || '')}"></label>
      <p class="muted" id="kAge">${esc(ageText(k))}</p>
      <label class="field"><span>Alergias / restrições (separe por vírgula)</span><input id="kL" value="${esc((k.allergies || []).join(', '))}" placeholder="ex.: amendoim, leite"></label>
      <div class="field"><span>Cor</span><div class="colors">${KID_COLORS.map(c => `<label class="color"><input type="radio" name="kc" value="${c}" ${k.color === c ? 'checked' : ''}><i style="background:${c}"></i></label>`).join('')}</div></div>
      ${isNew && db.dishes.length ? `<label class="check"><input type="checkbox" id="kAll" checked> Marcar como “gosta” em todos os pratos atuais${db.dishes.some(d => (d.pendingLikes || []).length) ? ' (os pratos da planilha com nomes na coluna “Quem gosta” seguem a planilha)' : ''}</label>` : ''}
      <div class="sheet-actions">${isNew ? '' : '<button class="btn btn-danger" id="kDel">Remover</button>'}<button class="btn btn-pink" id="kSave">Salvar</button></div>`);
    $('#kB', sh.body).onchange = e => { $('#kAge', sh.body).textContent = ageText({ birth: e.target.value || null, age: k.age }); };
    $('#kSave', sh.body).onclick = () => {
      k.name = $('#kN', sh.body).value.trim(); if (!k.name) return toast('Informe o nome');
      k.birth = isDate($('#kB', sh.body).value) && $('#kB', sh.body).value <= today() ? $('#kB', sh.body).value : null;
      if (k.birth) delete k.age;
      k.allergies = splitList($('#kL', sh.body).value);
      const c = $('input[name=kc]:checked', sh.body); if (c && KID_COLORS.includes(c.value)) k.color = c.value;
      if (isNew) {
        db.children.push(k); const all = $('#kAll', sh.body);
        const nk = norm(k.name);
        db.dishes.forEach(d => {
          const pend = (d.pendingLikes || []).includes(nk);
          if (pend) d.pendingLikes = d.pendingLikes.filter(x => x !== nk);
          const named = pend || (d.pendingLikes || []).length || d.likesExplicit;
          if ((pend || (all && all.checked && !named)) && !d.likedBy.includes(k.id)) d.likedBy.push(k.id);
        });
      }
      else { const ki = db.children.findIndex(x => x.id === k.id); if (ki < 0) db.children.push(k); else db.children[ki] = k; }
      save(); closeSheet(); render(); toast('Salvo');
    };
    const del = $('#kDel', sh.body);
    if (del) del.onclick = async () => {
      if (!(await askConfirm(`Remover ${k.name}?`, 'A criança sai dos pratos de que gosta e da configuração da escola.', 'Remover', true))) return;
      db.children = db.children.filter(x => x.id !== k.id); db.dishes.forEach(d => { d.likedBy = d.likedBy.filter(x => x !== k.id); if (d.variations) delete d.variations[k.id]; });
      if (db.schoolCfg && db.schoolCfg.kids) delete db.schoolCfg.kids[k.id];
      if (state.kid === k.id) state.kid = 'all';
      save(); closeSheet(); render();
    };
  }

  // ---------- Folhas (bottom sheets), toast, compartilhar ----------
  let current = null;
  function openSheet(title, html, cls = '') {
    closeSheet(true);
    const wrap = document.createElement('div'); wrap.className = 'sheet-wrap' + (isDesk() ? ' deskw ' + (state.module === 'gov' ? 'mod-gov' : 'mod-come') : '');
    const opener = document.activeElement; const hid = 'sh' + Date.now().toString(36);
    wrap.innerHTML = `<div class="sheet ${cls}" role="dialog" aria-modal="true" aria-labelledby="${hid}" tabindex="-1"><div class="sheet-head"><h2 class="title-outline" id="${hid}">${esc(title)}</h2><button class="x" aria-label="Fechar">✕</button></div><div class="sheet-body">${html}</div></div>`;
    document.body.appendChild(wrap);
    const appEl = $('#app'); if (appEl) appEl.setAttribute('inert', ''); // leitores de tela e Tab ficam só na folha
    requestAnimationFrame(() => { wrap.classList.add('open'); const sh = $('.sheet', wrap); if (sh && !wrap.contains(document.activeElement)) sh.focus({ preventScroll: true }); });
    const s = { wrap, body: $('.sheet-body', wrap), onClose: null, opener };
    $('.x', wrap).onclick = () => closeSheet();
    wrap.addEventListener('click', e => { if (e.target === wrap) closeSheet(); });
    current = s; return s;
  }
  function closeSheet(instant) {
    if (!current) return false;
    const s = current; current = null;
    if (instant) s.wrap.remove(); else { s.wrap.classList.remove('open'); setTimeout(() => s.wrap.remove(), 250); }
    const appEl = $('#app'); if (appEl) appEl.removeAttribute('inert');
    if (!instant && s.opener && s.opener.isConnected && typeof s.opener.focus === 'function') { try { s.opener.focus({ preventScroll: true }); } catch (e) { /* ok */ } }
    if (s.onClose) s.onClose();
    if (renderPending) { renderPending = false; setTimeout(render, instant ? 0 : 260); }
    return true;
  }
  // Teclado: Esc fecha a folha aberta; Tab não sai dela
  document.addEventListener('keydown', ev => {
    if (!current || document.querySelector('.ask-wrap')) return;
    if (ev.key === 'Escape') { ev.preventDefault(); closeSheet(); return; }
    if (ev.key !== 'Tab') return;
    const f = Array.from(current.wrap.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(x => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (ev.shiftKey && (document.activeElement === first || !current.wrap.contains(document.activeElement))) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  });
  // Confirmação no visual do app (o confirm() do sistema mostra o endereço da página no WebView/PWA)
  function askConfirm(title, text, okLabel, danger) {
    return new Promise(resolve => {
      const wrap = document.createElement('div'); wrap.className = 'ask-wrap'; wrap.setAttribute('role', 'alertdialog'); wrap.setAttribute('aria-modal', 'true');
      wrap.innerHTML = `<div class="ask"><h3>${esc(title)}</h3>${text ? `<p class="muted">${esc(text)}</p>` : ''}
        <div class="sheet-actions"><button class="btn" data-a="no">Cancelar</button><button class="btn ${danger ? 'btn-danger' : 'btn-pink'}" data-a="yes">${esc(okLabel || 'OK')}</button></div></div>`;
      const done = v => { wrap.remove(); document.removeEventListener('keydown', key); resolve(v); };
      const key = e => { if (e.key === 'Escape') done(false); };
      wrap.addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (a) done(a.dataset.a === 'yes'); else if (e.target === wrap) done(false); });
      document.addEventListener('keydown', key);
      document.body.appendChild(wrap);
      setTimeout(() => { const b = wrap.querySelector('[data-a="yes"]'); if (b) b.focus(); }, 30);
    });
  }
  window.__askConfirm = askConfirm;

  let tt;
  // Aviso curto; com action ({label, run}) mostra um botão (ex.: Desfazer) e fica mais tempo na tela
  function toast(msg, action) {
    let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.textContent = String(msg);
    t.classList.toggle('has-action', !!action);
    if (action) {
      const b = document.createElement('button'); b.className = 'toast-btn'; b.textContent = action.label;
      b.onclick = () => { t.classList.remove('show'); clearTimeout(tt); action.run(); };
      t.appendChild(b);
    }
    t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), action ? 6000 : 2600);
  }
  function shareText(text) {
    if (window.NativeHttp && window.NativeHttp.share) return window.NativeHttp.share(text);
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Copiado!'), () => toast('Não foi possível copiar'));
  }
  window.onAndroidBack = () => {
    if (current) { closeSheet(); return true; }
    if (state.module === 'gov' && window.Gov) return window.Gov.back();
    if (state.view !== 'agenda') { go('agenda'); return true; }
    if (window.Gov) { switchModule('gov', 'right'); return true; }
    return false;
  };

  // Deslizar para a esquerda/direita alterna entre Governança e Comelança
  (function swipe() {
    let x0 = null, y0 = 0, t0 = 0, ok = false;
    document.addEventListener('touchstart', ev => {
      const t = ev.touches[0]; if (!t || ev.touches.length > 1) { x0 = null; return; }
      ok = !current && !ev.target.closest('input, textarea, select, .sheet-wrap, .g-tornado, [data-noswipe]');
      x0 = t.clientX; y0 = t.clientY; t0 = Date.now();
    }, { passive: true });
    document.addEventListener('touchend', ev => {
      if (x0 === null || !ok || isDesk()) return; const t = ev.changedTouches[0]; if (!t) return;
      const dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if (Math.abs(dx) < 70 || Math.abs(dy) > 60 || Math.abs(dx) < Math.abs(dy) * 1.8 || Date.now() - t0 > 700) return;
      if (dx < 0 && state.module === 'gov') switchModule('come', 'left');
      else if (dx > 0 && state.module === 'come') switchModule('gov', 'right');
    }, { passive: true });
  })();

  // ---------- Planilha Excel: baixar modelo e importar pratos ----------
  const TEMPLATE_URL = 'templates/modelo-pratos-comelanca.xlsx';
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  let xlsxReady = null, nativeSaveLabel = 'Arquivo';
  function loadXlsxLib() {
    if (window.XLSX) return Promise.resolve();
    return xlsxReady = xlsxReady || new Promise((res, rej) => {
      const sc = document.createElement('script'); sc.src = 'vendor/xlsx.mini.min.js';
      sc.onload = () => res(); sc.onerror = () => { xlsxReady = null; rej(new Error('Não foi possível carregar o leitor de Excel')); };
      document.head.appendChild(sc);
    });
  }
  function bufToBase64(buf) {
    const b = new Uint8Array(buf); let out = '';
    for (let i = 0; i < b.length; i += 0x8000) out += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(out);
  }
  async function downloadTemplate() {
    const name = 'modelo-pratos-comelanca.xlsx';
    try {
      const r = await fetch(TEMPLATE_URL); if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = await r.arrayBuffer();
      if (window.NativeHttp && window.NativeHttp.saveBase64) { nativeSaveLabel = 'Modelo Excel'; window.NativeHttp.saveBase64(name, XLSX_MIME, bufToBase64(buf)); return; }
      const file = new File([buf], name, { type: XLSX_MIME });
      if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Modelo de pratos — Comelança' }); } catch (e) { /* cancelado */ }
        return;
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast('Modelo salvo em Downloads 📄');
    } catch (e) { toast('Não foi possível baixar o modelo'); }
  }

  const truthy = v => { const t = norm(String(v == null ? '' : v)); return !!t && !['nao', 'n', '0', '-', 'false', 'nunca'].includes(t); };
  function cellDate(v) {
    if (typeof v === 'number' && v > 20000 && v < 80000) { // número de série do Excel
      const d = new Date(Math.round((v - 25569) * 86400000));
      const s1 = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
      return isDate(s1) && s1 <= today() ? s1 : null;
    }
    const t = String(v == null ? '' : v).trim();
    let m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; const s1 = `${y}-${pad(+m[2])}-${pad(+m[1])}`; return isDate(s1) && s1 <= today() ? s1 : null; }
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m && isDate(m[0]) && m[0] <= today()) return m[0];
    return null;
  }
  const XCOLS = { name: /^(prato|nome)/, ing: /^ingrediente/, cafe: /^cafe/, lanche_manha: /^lanche (da )?manha/, almoco: /^almoco/,
    lanche_tarde: /^lanche (da )?tarde/, janta: /^jant/, likes: /^(quem gosta|gosta)/, last: /^ultima/, notes: /^obs/ };
  function findHeader(rows) {
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const idx = {};
      (rows[r] || []).forEach((v, i) => { const t = norm(String(v == null ? '' : v)); for (const k in XCOLS) if (idx[k] === undefined && XCOLS[k].test(t)) idx[k] = i; });
      if (idx.name !== undefined && SLOTS.some(s1 => idx[s1.key] !== undefined)) return { row: r, idx };
    }
    return null;
  }
  // "Elis, João" / "Todos" / vazio → ids das crianças; nomes ainda não cadastrados ficam pendentes
  function resolveLikes(raw) {
    const t = norm(raw);
    if (!t || /^(todos|todas|ambos|ambas|todo mundo)$/.test(t)) return { ids: db.children.map(k => k.id), pending: [], unknown: [], explicit: false };
    const names = String(raw).split(/\s*(?:,|;|\/|\be\b)\s*/i).map(x => x.trim()).filter(Boolean);
    const ids = [], unknown = [];
    names.forEach(n => { const k = db.children.find(c => norm(c.name) === norm(n)); if (k) { if (!ids.includes(k.id)) ids.push(k.id); } else unknown.push(n); });
    return { ids, pending: unknown.map(norm), unknown, explicit: true };
  }
  function parseDishWorkbook(wb) {
    for (const sn of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
      const h = findHeader(rows); if (!h) continue;
      const map = new Map(); const warnings = []; let examples = 0; const unknownNames = new Map();
      for (let r = h.row + 1; r < rows.length; r++) {
        const row = rows[r] || []; const get = k => h.idx[k] === undefined ? '' : row[h.idx[k]];
        const name = cleanDishName(String(get('name') == null ? '' : get('name'))).slice(0, 120);
        if (!name) continue;
        if (/^exemplo\b/.test(norm(name))) { examples++; continue; }
        const slots = SLOTS.map(x => x.key).filter(k => truthy(get(k)));
        if (!slots.length) { warnings.push(`Linha ${r + 1} — “${name}”: nenhuma refeição marcada com X (ignorado).`); continue; }
        const likes = resolveLikes(String(get('likes') == null ? '' : get('likes')));
        likes.unknown.forEach(u => { const nu = norm(u); if (!unknownNames.has(nu)) unknownNames.set(nu, { label: u, count: 0 }); unknownNames.get(nu).count++; });
        const rawLast = get('last'); const last = cellDate(rawLast);
        if (String(rawLast).trim() && !last) warnings.push(`Linha ${r + 1} — “${name}”: data “${rawLast}” não reconhecida (use dd/mm/aaaa).`);
        const key = norm(name); const cur = map.get(key);
        const ing = splitList(get('ing')).map(x => x.toLowerCase());
        const notes = String(get('notes') == null ? '' : get('notes')).trim().slice(0, 500);
        if (cur) { // linha repetida: junta as informações
          slots.forEach(x => { if (!cur.slots.includes(x)) cur.slots.push(x); });
          ing.forEach(x => { if (!cur.ingredients.includes(x)) cur.ingredients.push(x); });
          likes.ids.forEach(x => { if (!cur.likedBy.includes(x)) cur.likedBy.push(x); });
          likes.pending.forEach(x => { if (!cur.pendingLikes.includes(x)) cur.pendingLikes.push(x); });
          cur.likesExplicit = cur.likesExplicit && likes.explicit;
          if (notes && !cur.notes.includes(notes)) cur.notes = (cur.notes ? cur.notes + ' · ' : '') + notes;
          if (last && (!cur.lastServed || last > cur.lastServed)) cur.lastServed = last;
        } else map.set(key, { name, ingredients: ing, slots, likedBy: likes.ids.slice(), pendingLikes: likes.pending.slice(), likesExplicit: likes.explicit, notes, lastServed: last });
      }
      return { sheet: sn, dishes: Array.from(map.values()), warnings, examples, unknownNames };
    }
    return null;
  }
  // CSV: lido como texto (UTF-8, ou Windows-1252 do Excel antigo), sem converter datas nem números
  function decodeText(buf) {
    const u8 = new Uint8Array(buf);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^\uFEFF/, ''); }
    catch { return new TextDecoder('windows-1252').decode(u8); }
  }
  function parseCsv(text) {
    const first = (text.split(/\r?\n/).find(l => l.trim()) || '');
    let body = text;
    let sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
    const m = first.match(/^sep=(.)\s*$/i); if (m) { sep = m[1]; body = text.slice(text.indexOf(first) + first.length).replace(/^\r?\n/, ''); }
    if ((first.match(/\t/g) || []).length > (first.match(new RegExp('\\' + sep, 'g')) || []).length) sep = '\t';
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (q) { if (c === '"') { if (body[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
      if (c === '"' && cell === '') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && body[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  async function importExcel(file) {
    toast('Lendo a planilha…');
    let parsed;
    try {
      await loadXlsxLib();
      const buf = await file.arrayBuffer();
      const isCsv = /\.csv$/i.test(file.name || '') || /csv/.test(file.type || '');
      const wb = isCsv ? { SheetNames: ['CSV'], Sheets: { CSV: XLSX.utils.aoa_to_sheet(parseCsv(decodeText(buf))) } } : XLSX.read(buf, { type: 'array' });
      parsed = parseDishWorkbook(wb);
    } catch (e) { return toast('Não consegui ler esta planilha: ' + (e.message || e)); }
    if (!parsed) return toast('Não encontrei a coluna “Prato” e as colunas das refeições. Use o modelo do app.');
    if (!parsed.dishes.length) return toast('Nenhum prato preenchido na planilha (as linhas “Exemplo:” são ignoradas).');
    const existing = new Map(db.dishes.map(d => [norm(cleanDishName(d.name)), d]));
    const fresh = parsed.dishes.filter(d => !existing.has(norm(d.name)));
    const dup = parsed.dishes.filter(d => existing.has(norm(d.name)));
    const kidName = id => (kid(id) || {}).name || '';
    const sh = openSheet('Importar planilha', `
      <div class="card-plain found"><b>✅ Planilha lida!</b><br>${parsed.dishes.length} prato(s) encontrados${fresh.length !== parsed.dishes.length ? ` · ${fresh.length} novo(s)` : ''}.</div>
      ${!db.children.length ? '<div class="card-plain warnbox">👶 Nenhuma criança cadastrada ainda. Os nomes da coluna “Quem gosta” serão ligados às crianças quando você cadastrá-las em <b>Filhos</b>.</div>' : ''}
      ${db.children.length && parsed.unknownNames.size ? `<div class="card-plain whois"><b>👶 Quem é quem?</b>
        <p class="muted">Estes nomes da coluna “Quem gosta” não estão cadastrados em Filhos. Escolha a quem cada um se refere:</p>
        ${Array.from(parsed.unknownNames.entries()).map(([nu, u]) => `<label class="whois-row"><span>“${esc(u.label)}” <small class="muted">(${u.count} prato${u.count > 1 ? 's' : ''})</small></span>
          <select data-who="${esc(nu)}"><option value="">Ainda não cadastrada (ligar quando cadastrar)</option>${db.children.map(k => `<option value="${esc(k.id)}">${esc(k.name)}</option>`).join('')}<option value="*">Todas as crianças</option></select></label>`).join('')}</div>` : ''}
      ${parsed.warnings.length ? `<div class="card-plain warnbox"><b>⚠️ Confira:</b><ul>${parsed.warnings.slice(0, 30).map(w => `<li>${esc(w)}</li>`).join('')}${parsed.warnings.length > 30 ? `<li>… e mais ${parsed.warnings.length - 30}</li>` : ''}</ul></div>` : ''}
      <div class="xl-list">${parsed.dishes.map(d => `<div class="xl-row ${existing.has(norm(d.name)) ? 'dup' : ''}">
        <b>${esc(d.name)}</b>${existing.has(norm(d.name)) ? ' <span class="tag">já existe</span>' : ''}
        <span class="slot-dots">${SLOTS.map(x => `<i class="sd meal-${x.key} ${d.slots.includes(x.key) ? 'on' : ''}" title="${x.label}">${x.short[0]}</i>`).join('')}</span>
        <small class="muted">${esc([d.ingredients.join(', '), d.likedBy.length && db.children.length && d.likedBy.length < db.children.length ? 'Gosta: ' + d.likedBy.map(kidName).join(', ') : '', d.pendingLikes.length ? 'Gosta: ' + d.pendingLikes.join(', ') : ''].filter(Boolean).join(' · '))}</small></div>`).join('')}</div>
      ${dup.length ? `<label class="check"><input type="checkbox" id="xlUpd"> Atualizar os ${dup.length} prato(s) que já existem com os dados da planilha</label>` : ''}
      <div class="sheet-actions sticky-actions"><button class="btn" id="xlNo">Cancelar</button><button class="btn btn-pink" id="xlOk">Importar</button></div>`);
    const upd = $('#xlUpd', sh.body);
    const label = () => { const n = fresh.length + (upd && upd.checked ? dup.length : 0); $('#xlOk', sh.body).textContent = n ? `Importar ${n} prato${n > 1 ? 's' : ''}` : 'Nada para importar'; };
    if (upd) upd.onchange = label; label();
    $('#xlNo', sh.body).onclick = () => closeSheet();
    $('#xlOk', sh.body).onclick = () => {
      let added = 0, updated = 0;
      // aplica as escolhas de "Quem é quem?"
      const who = {}; $$('[data-who]', sh.body).forEach(sel => { if (sel.value) who[sel.dataset.who] = sel.value; });
      parsed.dishes.forEach(d => {
        d.pendingLikes = d.pendingLikes.filter(nu => {
          const v = who[nu]; if (!v) return true;
          (v === '*' ? db.children.map(k => k.id) : [v]).forEach(id => { if (!d.likedBy.includes(id)) d.likedBy.push(id); });
          return false;
        });
      });
      fresh.forEach(d => { db.dishes.push(Object.assign({ id: uid('d'), variations: {}, status: 'aprovado', source: 'planilha', url: '' }, d)); added++; });
      if (upd && upd.checked) dup.forEach(d => {
        const cur = existing.get(norm(d.name));
        Object.assign(cur, { ingredients: d.ingredients.length ? d.ingredients : cur.ingredients, slots: d.slots, likedBy: d.likedBy.length ? d.likedBy : cur.likedBy,
          notes: d.notes || cur.notes, lastServed: d.lastServed || cur.lastServed, pendingLikes: d.pendingLikes, likesExplicit: d.likesExplicit });
        updated++;
      });
      if (!added && !updated) return toast('Nada para importar');
      save(); closeSheet(); state.dishFilter = 'all'; render();
      toast(`${added} prato(s) importado(s)${updated ? `, ${updated} atualizado(s)` : ''} ✅`);
    };
  }
  // Botões "Baixar modelo Excel" / "Enviar Excel preenchido"
  const excelButtonsHTML = () => `<div class="excel-btns">
      <button class="btn" data-xl="tpl">📄 Baixar modelo Excel</button>
      <label class="btn btn-pink file-btn">📤 Enviar Excel preenchido<input type="file" data-xl="up" accept=".xlsx,.xls,.xlsm,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"></label>
    </div>`;
  function bindExcelButtons(root) {
    $$('[data-xl="tpl"]', root).forEach(b => b.onclick = () => downloadTemplate());
    $$('[data-xl="up"]', root).forEach(i => i.onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) importExcel(f); });
  }

  // ---------- Backup ----------
  const PREV_KEY = 'comelanca:prev';
  function sinceText(date) { const n = diffDays(date, today()); return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`; }
  function backupDue() {
    if (!db.dishes.length || !db.children.length) return false;
    const ref = db.meta.lastBackup || db.meta.created;
    return diffDays(ref, today()) >= (db.meta.lastBackup ? 30 : 14);
  }
  function hasPrev() { try { return !!localStorage.getItem(PREV_KEY); } catch (e) { return false; } }
  function restorePrev() {
    try { const p = JSON.parse(localStorage.getItem(PREV_KEY)); db = normalize(p); localStorage.removeItem(PREV_KEY); save(); } catch (e) { toast('Não foi possível desfazer'); }
  }
  async function importData(text) {
    let raw, next;
    try { raw = JSON.parse(text); next = normalize(raw); } catch (e) { return toast('Arquivo ou texto inválido'); }
    if (!next.dishes.length && !next.children.length && !next.gov.tasks.length) return toast('O backup não tem pratos, crianças nem tarefas');
    // backups antigos não têm tarefas nem lista de compras: mantém as atuais em vez de apagá-las
    const keptGov = !raw.gov, keptShop = !Array.isArray(raw.shopping);
    if (keptGov) next.gov = db.gov;
    if (keptShop) next.shopping = db.shopping;
    const synced = window.Sync && window.Sync.state.live;
    const ok = await askConfirm(`Importar ${next.children.length} criança(s), ${next.dishes.length} prato(s), ${Object.keys(next.plan).length} dia(s) de cardápio${keptGov ? '' : ` e ${next.gov.tasks.length} tarefa(s)`}?`,
      `Os dados atuais${synced ? ' — deste aparelho e do outro celular, pela sincronização —' : ''} serão substituídos.${keptGov || keptShop ? ' As tarefas e a lista de compras atuais são mantidas, porque o backup não as tem.' : ''} Dá para desfazer em Cadastro → Importar backup.`, 'Importar');
    if (!ok) return;
    try { localStorage.setItem(PREV_KEY, JSON.stringify(db)); } catch (e) { /* sem espaço para a cópia */ }
    db = next; save(); state.kid = 'all'; closeSheet(); render(); toast('Dados importados ✅');
  }
  function exportBackup() {
    const text = JSON.stringify(db); const name = `comelanca-backup-${today()}.json`;
    db.meta.lastBackup = today(); save();
    if (window.NativeHttp && window.NativeHttp.saveFile) { nativeSaveLabel = 'Backup'; window.NativeHttp.saveFile(name, text); return; }
    try {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: 'Backup Comelança' }).catch(() => {}); return; }
    } catch (e) { /* segue para download */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast('Backup salvo em Downloads');
  }
  window.__toast = msg => toast(String(msg));
  window.__onNativeFileSaved = ok => { toast(ok ? `${nativeSaveLabel} salvo ✅` : `${nativeSaveLabel} não foi salvo`); nativeSaveLabel = 'Arquivo'; };

  // Atualiza "hoje" se o app ficar aberto de um dia para o outro
  let lastToday = today();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    const t = today(); if (t === lastToday) return;
    if (state.date === lastToday) state.date = t;
    if (state.week === weekStart(lastToday)) state.week = weekStart(t);
    lastToday = t; if (!current) render();
  });

  // ---------- Sincronização entre aparelhos ----------
  let renderPending = false;
  const SYNC_LABEL = { off: 'Não sincronizado', unavailable: 'Indisponível', connecting: 'Conectando…', syncing: 'Enviando…', synced: 'Sincronizado', offline: 'Sem internet — salva no aparelho', error: 'Erro' };
  const SYNC_ICON = { off: '☁️', unavailable: '☁️', connecting: '⏳', syncing: '🔄', synced: '✅', offline: '📴', error: '⚠️' };
  function syncState() { return (window.Sync && window.Sync.state) || { status: 'unavailable' }; }
  function updateSyncDot() {
    const b = $('#syncDot'); if (!b) return; const st = syncState();
    b.textContent = SYNC_ICON[st.status] || '☁️';
    b.title = SYNC_LABEL[st.status] || '';
    b.setAttribute('aria-label', 'Sincronização: ' + (SYNC_LABEL[st.status] || 'desligada'));
    b.className = 'sync-dot st-' + st.status;
  }
  function syncSectionHTML() {
    const st = syncState();
    if (st.status === 'unavailable') return '';
    if (!st.user) return `<section class="cad sync-cad">
        <h2 class="cad-h">☁️ Sincronização</h2>
        <p class="muted">Entre com a sua conta para manter este aparelho igual ao do outro celular. Os dados continuam funcionando sem internet.</p>
        <form id="syncForm" class="sync-form" autocomplete="on">
          <label class="field"><span>E-mail</span><input id="sEmail" type="email" autocomplete="username" inputmode="email" required></label>
          <label class="field"><span>Senha</span><input id="sPass" type="password" autocomplete="current-password" required></label>
          <button class="btn btn-pink wide" id="sGo" type="submit">Entrar e sincronizar</button>
          <button class="btn wide" id="sReset" type="button">Esqueci a senha</button>
        </form></section>`;
    return `<section class="cad sync-cad">
        <h2 class="cad-h">☁️ Sincronização</h2>
        <p><b>${SYNC_ICON[st.status] || ''} ${esc(SYNC_LABEL[st.status] || '')}</b></p>
        <p class="muted">Conectado como <b>${esc(st.user.email || '')}</b>. As mudanças aparecem no outro celular em poucos segundos.</p>
        ${st.error ? `<p class="warn">${esc(st.error)}</p>` : ''}
        <button class="btn wide" id="sOut">Sair desta conta</button></section>`;
  }
  function bindSyncSection(m) {
    const f = $('#syncForm', m);
    if (f) f.onsubmit = async e => {
      e.preventDefault();
      const btn = $('#sGo', m); btn.disabled = true; btn.textContent = 'Entrando…';
      try { await window.Sync.signIn($('#sEmail', m).value, $('#sPass', m).value); toast('Conectado ☁️'); }
      catch (err) { toast(err.message); btn.disabled = false; btn.textContent = 'Entrar e sincronizar'; }
    };
    const r = $('#sReset', m);
    if (r) r.onclick = async () => {
      const em = $('#sEmail', m).value.trim(); if (!em) return toast('Digite o seu e-mail acima');
      try { await window.Sync.resetPassword(em); toast('Enviamos um e-mail para redefinir a senha'); } catch (err) { toast(err.message); }
    };
    const o = $('#sOut', m);
    if (o) o.onclick = async () => {
      if (!(await askConfirm('Sair desta conta?', 'Os dados continuam neste aparelho, mas param de sincronizar.', 'Sair'))) return;
      await window.Sync.signOut(); toast('Você saiu da conta'); render();
    };
  }
  // Dados novos vindos do outro aparelho
  function applyRemoteDb(next) {
    try {
      db = normalize(Object.assign({}, next, { meta: db.meta }));
      eatIdx = null;
      try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* ok */ }
      if (window.Reminders) window.Reminders.refresh();
      if (current) renderPending = true; else render();
    } catch (e) { console.error(e); }
  }
  // Android: avisa quando há um APK mais novo no GitHub (uma vez por dia; lembra a versão já dispensada)
  function checkApkUpdate() {
    if (!window.NativeHttp || typeof NativeHttp.version !== 'function') return;
    const cur = String(NativeHttp.version() || ''); if (!/^\d+\.\d+/.test(cur)) return;
    const K = 'lembranca:apkCheck'; let st = {}; try { st = JSON.parse(localStorage.getItem(K) || '{}'); } catch (e) { /* ok */ }
    const td = today(); if (st.day === td) return;
    const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
    setTimeout(() => fetch('https://api.github.com/repos/arqatmendes/comelanca/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
      .then(r => r.ok ? r.json() : null).then(j => {
        try { localStorage.setItem(K, JSON.stringify(Object.assign(st, { day: td }))); } catch (e) { /* ok */ }
        if (!j || !/^android-v/.test(j.tag_name || '')) return;
        const v = j.tag_name.replace(/^android-v/, ''); const asset = (j.assets || []).find(a => /\.apk$/i.test(a.name));
        if (!asset || !newer(v, cur) || st.skip === v) return;
        toast(`📲 Nova versão do app (${v}) disponível`, { label: 'Baixar', run: () => { try { localStorage.setItem(K, JSON.stringify(Object.assign(st, { skip: v }))); } catch (e) { /* ok */ } location.href = asset.browser_download_url; } });
      }).catch(() => null), 4000);
  }
  // Primeiro login num aparelho que já tinha dados diferentes da nuvem
  function askFirstSync(info, done) {
    const fmt = c => `${c.kids} criança(s), ${c.dishes} prato(s), ${c.days} dia(s) de cardápio, ${c.tasks || 0} tarefa(s)`;
    const sh = openSheet('Sincronizar dados', `
      <p>Este aparelho e a nuvem têm dados diferentes. Qual deve valer?</p>
      <div class="card-plain"><b>☁️ Nuvem</b><br><span class="muted">${fmt(info.cloud)}</span></div>
      <div class="card-plain"><b>📱 Este aparelho</b><br><span class="muted">${fmt(info.local)}</span></div>
      <p class="muted">A versão que não for escolhida fica guardada neste aparelho para desfazer (Cadastro → Importar backup → Desfazer).</p>
      <div class="stack">
        <button class="btn btn-pink" id="fsCloud">Usar os dados da nuvem</button>
        <button class="btn" id="fsLocal">Enviar os deste aparelho (substitui a nuvem)</button>
      </div>`);
    let chosen = false;
    const pick = c => {
      chosen = true;
      if (c === 'cloud') { try { localStorage.setItem(PREV_KEY, JSON.stringify(db)); } catch (e) { /* ok */ } } // a da nuvem é guardada pela sincronização (savePrev)
      closeSheet(); done(c);
    };
    $('#fsCloud', sh.body).onclick = () => pick('cloud');
    $('#fsLocal', sh.body).onclick = async () => { if (await askConfirm('Substituir os dados da nuvem pelos deste aparelho?', 'O outro celular também vai receber esta versão. A versão da nuvem fica guardada neste aparelho para desfazer.', 'Substituir', true)) pick('local'); };
    sh.onClose = () => { if (!chosen) setTimeout(() => askFirstSync(info, done), 300); }; // a escolha é obrigatória
  }

  // Texto do que está planejado numa refeição (usado nos cards de cozinha do Governança)
  function mealText(date, slotKey) {
    const c = cell(date, slotKey); const names = c ? c.items.map(id => dish(id)).filter(Boolean).map(d => d.name) : [];
    const si = schoolInfo(date, slotKey, db.children);
    if (si && si.all && !names.length) return 'na escola (' + si.text + ')';
    return names.join(' + ');
  }
  function openMeal(date, slotKey) {
    state.module = 'come'; state.view = 'agenda'; setAgendaMode('dia'); state.date = date; render();
    const app = $('#app'); app.classList.remove('slide-left', 'slide-right'); void app.offsetWidth; app.classList.add('slide-left');
    setTimeout(() => { const el = $('.meal-' + slotKey + '.meal'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); } }, 120);
  }
  const GAPI = { get db() { return db; }, save, render, openAccount() { state.module = 'come'; go('cadastro'); }, signedIn: () => !!syncState().user, toast, openSheet, closeSheet, esc, mealText, openMeal, shopText, shopDone, shopUndo, openShopping };

  // API exposta à aba de receitas
  const API = {
    get db() { return db; }, save, toast, openSheet, closeSheet, editDish, esc, norm, activeKids, SLOTS, safeUrl, textAllergyHits,
    addDish(preset) { editDish(null, preset); }
  };

  // ---------- Início ----------
  if (window.Gov) window.Gov.attach(GAPI);
  if (window.Reminders) window.Reminders.attach({ tasks: () => db.gov.tasks });
  // Notificação tocada com o app já aberto (iPhone): vai para as tarefas
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => { if (ev.data === 'openGov' && state.module !== 'gov') { state.module = 'gov'; render(); } });
  checkApkUpdate();
  load();
  render();
  if (window.Sync) {
    window.Sync.onChange(() => { updateSyncDot(); if (state.view === 'cadastro' && !current && !(document.activeElement && /^(sEmail|sPass)$/.test(document.activeElement.id))) render(); });
    window.Sync.attach({
      getDb: () => db, applyRemote: applyRemoteDb, toast, askFirstSync,
      // espera para aplicar mudanças remotas: janela aberta, animação, ou alguém digitando num campo
      busy: () => !!current || !!document.querySelector('.ask-wrap') || !!(window.Gov && window.Gov.busy) ||
        (() => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.closest('#app') && a.value && !document.hidden); })(),
      savePrev: cloud => { try { localStorage.setItem(PREV_KEY, JSON.stringify(normalize(cloud))); } catch (e) { /* ok */ } }
    });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // Abertura: tornado de cards e depois a pilha de tarefas
  (function opening() {
    const sp = $('#splash');
    const done = () => { if (sp) { sp.classList.add('hide'); setTimeout(() => sp.remove(), 400); } };
    if (window.Gov) window.Gov.tornado({ splash: true, duration: 1800 }).then(() => {}); else setTimeout(done, 900);
    if (window.Gov) setTimeout(done, 120); // o tornado cobre a tela; o fundo da abertura pode sair
  })();
})();
