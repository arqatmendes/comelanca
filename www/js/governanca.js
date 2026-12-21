/* Governança — tarefas da casa: pilha de urgência, carimbo CHECK, tornado, concluídas e gestão */
(function () {
  'use strict';

  // ---------- Utilidades ----------
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
  const today = () => iso(new Date());
  const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
  const weekStart = s => { const d = parseISO(s); d.setDate(d.getDate() - d.getDay()); return iso(d); };
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseISO(s).getTime());
  const arr = v => Array.isArray(v) ? v : [];
  const str = (v, max = 200) => typeof v === 'string' ? v.slice(0, max) : (typeof v === 'number' && isFinite(v) ? String(v) : '');
  const okId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v);
  const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const DOW3 = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
  const DOW = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const fmtShort = s => { const d = parseISO(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
  const hhmm = isoStr => { const d = new Date(isoStr); return isNaN(d) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

  // ---------- Catálogos ----------
  const PEOPLE = ['ele', 'ela'];
  const CATS = {
    limpeza: { label: 'Limpeza', icon: '🧹' }, cozinha: { label: 'Cozinha', icon: '🍳' }, compras: { label: 'Compras', icon: '🛒' },
    roupa: { label: 'Roupas', icon: '🧺' }, jardim: { label: 'Plantas e jardim', icon: '🪴' }, criancas: { label: 'Crianças', icon: '🧸' },
    casa: { label: 'Contas e manutenção', icon: '🔧' }, outros: { label: 'Outros', icon: '⚙️' }
  };
  const ICONS = ['🧹', '🧽', '🍽️', '🍳', '🥪', '🛒', '🧺', '👕', '🛏️', '🚽', '🗑️', '🪴', '🐶', '🧸', '🎒', '🧾', '💡', '🔧', '🚗', '📦', '⚡', '🏠'];
  const SLOT_LABEL = { cafe: 'Café da manhã', lanche_manha: 'Lanche da manhã', almoco: 'Almoço', lanche_tarde: 'Lanche da tarde', janta: 'Janta' };
  const SUGGESTED = [
    { title: 'Lavar a louça', icon: '🍽️', cat: 'cozinha', who: 'ambos', repeat: { type: 'daily' } },
    { title: 'Preparar o café da manhã', icon: '🍳', cat: 'cozinha', who: 'ambos', repeat: { type: 'daily' }, meal: 'cafe' },
    { title: 'Preparar o almoço', icon: '🍳', cat: 'cozinha', who: 'ambos', repeat: { type: 'weekly', days: [0, 6] }, meal: 'almoco' },
    { title: 'Preparar a janta', icon: '🍳', cat: 'cozinha', who: 'ambos', repeat: { type: 'daily' }, meal: 'janta' },
    { title: 'Preparar a lancheira', icon: '🎒', cat: 'criancas', who: 'ambos', repeat: { type: 'weekly', days: [1, 2, 3, 4, 5] }, meal: 'lanche_tarde' },
    { title: 'Tirar o lixo', icon: '🗑️', cat: 'limpeza', who: 'ele', repeat: { type: 'interval', every: 2 } },
    { title: 'Limpar os banheiros', icon: '🚽', cat: 'limpeza', who: 'ambos', repeat: { type: 'weekly', days: [6] } },
    { title: 'Aspirar a casa', icon: '🧹', cat: 'limpeza', who: 'ambos', repeat: { type: 'weekly', days: [3, 6] } },
    { title: 'Lavar roupa', icon: '🧺', cat: 'roupa', who: 'ambos', repeat: { type: 'weekly', days: [1, 4] } },
    { title: 'Trocar a roupa de cama', icon: '🛏️', cat: 'roupa', who: 'ambos', repeat: { type: 'interval', every: 14 } },
    { title: 'Regar as plantas', icon: '🪴', cat: 'jardim', who: 'ambos', repeat: { type: 'interval', every: 3 } },
    { title: 'Compras do mês', icon: '🛒', cat: 'compras', who: 'ambos', repeat: { type: 'monthly', dom: 5 } },
    { title: 'Pagar as contas', icon: '🧾', cat: 'casa', who: 'ambos', repeat: { type: 'monthly', dom: 10 } }
  ];

  // ---------- Dados ----------
  function normRepeat(r) {
    r = r && typeof r === 'object' ? r : {};
    const type = ['none', 'daily', 'weekly', 'interval', 'monthly'].includes(r.type) ? r.type : 'none';
    const out = { type };
    if (type === 'weekly') { out.days = Array.from(new Set(arr(r.days).map(Number).filter(n => n >= 0 && n <= 6))).sort(); if (!out.days.length) out.days = [new Date().getDay()]; }
    if (type === 'interval') out.every = Math.max(1, Math.min(365, Math.round(+r.every) || 1));
    if (type === 'monthly') out.dom = Math.max(1, Math.min(31, Math.round(+r.dom) || 1));
    return out;
  }
  function normalize(g) {
    g = g && typeof g === 'object' ? g : {};
    const p = g.people && typeof g.people === 'object' ? g.people : {};
    const out = { people: { ele: { name: str(p.ele && p.ele.name, 30).trim() || 'André' }, ela: { name: str(p.ela && p.ela.name, 30).trim() || 'Fernanda' } }, tasks: [], done: [] };
    const ids = new Set();
    for (const t of arr(g.tasks)) {
      if (!t || typeof t !== 'object' || !okId(t.id) || ids.has(t.id)) continue;
      const title = str(t.title, 100).trim(); if (!title) continue;
      ids.add(t.id);
      out.tasks.push({
        id: t.id, title, icon: str(t.icon, 8) || '✅', cat: CATS[t.cat] ? t.cat : 'outros', who: ['ele', 'ela', 'ambos'].includes(t.who) ? t.who : 'ambos',
        repeat: normRepeat(t.repeat), due: isDate(t.due) ? t.due : null, active: t.active !== false, urgent: t.urgent === true,
        meal: SLOT_LABEL[t.meal] ? t.meal : null, notes: str(t.notes, 300), created: isDate(t.created) ? t.created : today(), source: str(t.source, 30),
        shop: t.shop === true
      });
    }
    const dids = new Set();
    for (const d of arr(g.done)) {
      if (!d || typeof d !== 'object' || !okId(d.id) || dids.has(d.id) || !PEOPLE.includes(d.by) || !isDate(d.date)) continue;
      dids.add(d.id);
      out.done.push({ id: d.id, taskId: okId(d.taskId) ? d.taskId : '', title: str(d.title, 100), icon: str(d.icon, 8), cat: CATS[d.cat] ? d.cat : 'outros', by: d.by,
        at: str(d.at, 40), date: d.date, prevDue: isDate(d.prevDue) ? d.prevDue : null, prevActive: d.prevActive !== false, prevUrgent: d.prevUrgent === true,
        shopIds: arr(d.shopIds).filter(okId).slice(0, 300) });
    }
    out.done.sort((a, b) => (a.at < b.at ? -1 : 1));
    return out;
  }

  // ---------- Recorrência e urgência ----------
  function nextDue(t, from) {
    const r = t.repeat;
    if (r.type === 'daily') return addDays(from, 1);
    if (r.type === 'interval') return addDays(from, r.every);
    if (r.type === 'weekly') { for (let i = 1; i <= 7; i++) { const d = addDays(from, i); if (r.days.includes(parseISO(d).getDay())) return d; } return addDays(from, 7); }
    if (r.type === 'monthly') {
      const f = parseISO(from); let y = f.getFullYear(), m = f.getMonth();
      const make = (yy, mm) => { const last = new Date(yy, mm + 1, 0).getDate(); return iso(new Date(yy, mm, Math.min(r.dom, last))); };
      let c = make(y, m); if (c <= from) { m++; if (m > 11) { m = 0; y++; } c = make(y, m); }
      return c;
    }
    return null;
  }
  // Primeira data de uma tarefa recorrente: hoje, se hoje for um dia previsto
  function firstDue(t, from) {
    const r = t.repeat;
    if (r.type === 'weekly' && !r.days.includes(parseISO(from).getDay())) return nextDue(t, from);
    if (r.type === 'monthly' && parseISO(from).getDate() !== Math.min(r.dom, new Date(parseISO(from).getFullYear(), parseISO(from).getMonth() + 1, 0).getDate())) return nextDue(t, from);
    return r.type === 'none' ? null : from;
  }
  function level(t, td) {
    if (!t.active) return null;
    if (t.urgent || (t.due && t.due < td)) return 'urgente';
    if (t.due === td) return 'hoje';
    if (!t.due || t.due <= addDays(td, 6)) return 'semana';
    return 'depois';
  }
  const LEVELS = { urgente: { label: 'URGENTE' }, hoje: { label: 'HOJE' }, semana: { label: 'SEMANA' }, depois: { label: 'PRÓXIMAS' } };
  function repeatLabel(r) {
    if (r.type === 'daily') return 'Todo dia';
    if (r.type === 'interval') return r.every === 1 ? 'Todo dia' : `A cada ${r.every} dias`;
    if (r.type === 'weekly') return r.days.length === 7 ? 'Todo dia' : (r.days.length === 5 && !r.days.includes(0) && !r.days.includes(6) ? 'Dias úteis' : r.days.map(d => DOW3[d].toLowerCase()).join(', '));
    if (r.type === 'monthly') return `Todo dia ${r.dom}`;
    return 'Única';
  }
  function dueLabel(t, td) {
    if (!t.due) return 'sem prazo';
    const n = diffDays(td, t.due);
    if (n < 0) return n === -1 ? 'atrasada desde ontem' : `atrasada há ${-n} dias`;
    if (n === 0) return 'hoje';
    if (n === 1) return 'amanhã';
    if (n < 7) return `${DOW[parseISO(t.due).getDay()]}, ${fmtShort(t.due)}`;
    return fmtShort(t.due);
  }

  // ---------- Ilustrações (mascotes, carimbo) ----------
  const INK = '#1E293B';
  const ART = {
    robo: `<svg viewBox="0 0 64 64" aria-hidden="true"><line x1="32" y1="4" x2="32" y2="12" stroke="${INK}" stroke-width="2.5"/><circle cx="32" cy="5" r="3.5" fill="#FF6B6B" stroke="${INK}" stroke-width="2"/>
      <rect x="10" y="12" width="44" height="38" rx="14" fill="#14B8A6" stroke="${INK}" stroke-width="2.5"/><rect x="5" y="25" width="7" height="14" rx="3" fill="#FF6B6B" stroke="${INK}" stroke-width="2"/><rect x="52" y="25" width="7" height="14" rx="3" fill="#FF6B6B" stroke="${INK}" stroke-width="2"/>
      <rect x="16" y="19" width="32" height="24" rx="10" fill="#F1F5F9" stroke="${INK}" stroke-width="2"/><circle cx="25" cy="30" r="3.2" fill="${INK}"/><circle cx="39" cy="30" r="3.2" fill="${INK}"/>
      <path d="M26 37 q6 5 12 0" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M24 52 l8 6 8 -6z" fill="${INK}"/></svg>`,
    maid: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M10 34 q-2 -24 22 -26 q24 2 22 26 q0 10 -6 14 l-32 0 q-6 -4 -6 -14z" fill="#14B8A6" stroke="${INK}" stroke-width="2.5"/>
      <path d="M17 13 q15 -9 30 0 l-3 6 q-12 -5 -24 0z" fill="#fff" stroke="${INK}" stroke-width="2"/><ellipse cx="32" cy="35" rx="15" ry="16" fill="#FDE7DA" stroke="${INK}" stroke-width="2.4"/>
      <path d="M17 30 q8 -12 22 -10 q-6 3 -8 7 q8 -5 16 2 q-2 -12 -15 -13 q-12 1 -15 14z" fill="#14B8A6" stroke="${INK}" stroke-width="2"/>
      <circle cx="26" cy="35" r="2.6" fill="${INK}"/><circle cx="38" cy="35" r="2.6" fill="${INK}"/><circle cx="21.5" cy="40" r="2.6" fill="#FF6B6B" opacity=".55"/><circle cx="42.5" cy="40" r="2.6" fill="#FF6B6B" opacity=".55"/>
      <path d="M28 43 q4 3 8 0" fill="#FF6B6B" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="36" r="4" fill="#FF6B6B" stroke="${INK}" stroke-width="2"/><circle cx="52" cy="36" r="4" fill="#FF6B6B" stroke="${INK}" stroke-width="2"/></svg>`,
    stamp: `<span class="g-stamp"><span>CHECK</span><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`
  };
  const mascot = who => who === 'ela' ? ART.maid : ART.robo;

  // ---------- Animação: tornado de cards ----------
  function tornado(opts) {
    opts = opts || {};
    return new Promise(resolve => {
      const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      const ov = document.createElement('div');
      ov.className = 'g-tornado' + (opts.splash ? ' splash' : '');
      const rings = Array.from({ length: 9 }, (_, i) => { const y = 40 + i * 30, rx = 150 - i * 14, ry = 16 - i * 0.9; return `<ellipse class="ring" style="--d:${(i * 0.07).toFixed(2)}s" cx="200" cy="${y}" rx="${rx}" ry="${ry}"/>`; }).join('');
      ov.innerHTML = `<div class="g-tor-stage"><svg class="g-funnel" viewBox="0 0 400 330" aria-hidden="true">${rings}</svg><div class="g-papers"></div>
        ${opts.splash ? `<div class="g-splash-word"><b>LEMBRANÇA</b><small>Comelança • Governança</small></div>` : ''}</div>`;
      document.body.appendChild(ov);
      const box = ov.querySelector('.g-papers');
      const colors = ['#ffffff', '#FFE4E4', '#FFF4D6', '#DDF5F1', '#ffffff', '#F1F5F9'];
      const N = reduce ? 0 : 14;
      const papers = Array.from({ length: N }, (_, i) => {
        const el = document.createElement('i'); el.className = 'g-paper'; el.style.background = colors[i % colors.length];
        box.appendChild(el);
        return { el, phase: Math.random() * Math.PI * 2, rise: 0.15 + Math.random() * 0.85, speed: 5 + Math.random() * 3, delay: Math.random() * 0.25 };
      });
      const sparkles = Array.from({ length: reduce ? 0 : 6 }, () => { const s = document.createElement('i'); s.className = 'g-spark'; s.textContent = '✦'; s.style.left = (10 + Math.random() * 80) + '%'; s.style.top = (8 + Math.random() * 70) + '%'; s.style.animationDelay = (Math.random() * 0.8).toFixed(2) + 's'; box.appendChild(s); return s; });
      const dur = reduce ? 500 : (opts.duration || 1700);
      const t0 = performance.now();
      const W = () => box.clientWidth || 300, H = () => box.clientHeight || 300;
      function frame(now) {
        const t = Math.min(1, (now - t0) / dur);
        const w = W(), h = H();
        papers.forEach(p => {
          const k = Math.max(0, Math.min(1, (t - p.delay) / (1 - p.delay)));
          const y = Math.min(1, p.rise * 0.4 + k * 0.9);         // 0 = base do funil, 1 = topo
          const r = (0.06 + y * 0.38) * w;                        // funil mais largo em cima
          const a = p.phase + k * p.speed * Math.PI;
          const depth = Math.sin(a);
          const x = w / 2 + Math.cos(a) * r;
          const yy = h * (0.88 - y * 0.78) + depth * r * 0.12;
          const sc = 0.75 + (depth + 1) * 0.25;
          const fade = t > 0.82 ? Math.max(0, 1 - (t - 0.82) / 0.18) : 1;
          p.el.style.transform = `translate(${x - 14}px, ${yy - 18}px) rotate(${(a * 57) % 360}deg) scale(${sc})`;
          p.el.style.zIndex = depth > 0 ? 3 : 1;
          p.el.style.opacity = fade;
        });
        if (t < 1) requestAnimationFrame(frame);
        else { ov.classList.add('out'); setTimeout(() => { ov.remove(); resolve(); }, 320); }
      }
      requestAnimationFrame(frame);
      sparkles.length; // ok
    });
  }

  // ---------- Módulo (telas) ----------
  let A = null;              // API do app (db, save, render, openSheet...)
  const st = { view: 'tarefas', period: 'dia', showLater: false, busy: false };
  const TABS = [
    { key: 'tarefas', label: 'Tarefas', icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>' },
    { key: 'feitas', label: 'Concluídas', icon: '<path d="M5 18h14M6 14h12M7 10h10"/><path d="M9 6h6"/>' },
    { key: 'gestao', label: 'Gestão', icon: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M5.2 18.8l2.1-2.1M16.7 7.3l2.1-2.1"/>' }
  ];
  const TITLES = { tarefas: 'Tarefas', feitas: 'Concluídas', gestao: 'Gestão' };
  const G = () => A.db.gov;
  const pname = who => who === 'ambos' ? 'Ambos' : (G().people[who] || {}).name || (who === 'ele' ? 'André' : 'Fernanda');
  const badge = who => `<span class="g-badge b-${who}">${who === 'ele' ? 'Ele ♂' : who === 'ela' ? 'Ela ♀' : 'Ambos'}</span>`;
  const e = s => A.esc(s);

  function go(view) { st.view = view; A.render(); window.scrollTo(0, 0); }

  function render(main) {
    ({ tarefas: renderTasks, feitas: renderDone, gestao: renderManage })[st.view](main);
  }

  // ----- Tarefas -----
  function renderTasks(m) {
    const td = today(); const g = G();
    const pend = g.tasks.filter(t => t.active).map(t => ({ t, lv: level(t, td) }));
    const order = { urgente: 0, hoje: 1, semana: 2, depois: 3 };
    pend.sort((a, b) => order[a.lv] - order[b.lv] || ((a.t.due || '9999') < (b.t.due || '9999') ? -1 : (a.t.due || '9999') > (b.t.due || '9999') ? 1 : 0) || a.t.title.localeCompare(b.t.title));
    const doneToday = g.done.filter(d => d.date === td);
    const visible = pend.filter(x => x.lv !== 'depois'); const later = pend.filter(x => x.lv === 'depois');
    const counts = { urgente: 0, hoje: 0, semana: 0 }; visible.forEach(x => counts[x.lv]++);
    m.innerHTML = `
      <div class="g-summary">
        <span class="g-chip c-urgente">${counts.urgente} urgente${counts.urgente === 1 ? '' : 's'}</span>
        <span class="g-chip c-hoje">${counts.hoje} hoje</span>
        <span class="g-chip c-feitas" id="gToDone">✔ ${doneToday.length} feita${doneToday.length === 1 ? '' : 's'} hoje</span>
      </div>
      ${!g.tasks.length ? `<section class="g-empty">${ART.robo}${ART.maid}<h3>Bem-vindos ao Governança!</h3>
          <p class="muted">Cadastre as tarefas da casa e marque quem fez cada uma.</p>
          <button class="btn btn-pink wide" id="gSuggest">✨ Adicionar tarefas sugeridas</button><button class="btn wide" id="gNew">➕ Criar uma tarefa</button></section>`
        : !visible.length ? `<section class="g-empty">${ART.robo}${ART.maid}<h3>Tudo em dia! 🎉</h3><p class="muted">Nenhuma tarefa para esta semana.</p></section>` : ''}
      <div class="g-stack">${visible.map(x => card(x.t, x.lv, td)).join('')}</div>
      ${later.length ? `<button class="g-later-btn" id="gLater">${st.showLater ? '▾' : '▸'} Próximas (${later.length})</button>
        ${st.showLater ? `<div class="g-stack later">${later.map(x => card(x.t, x.lv, td)).join('')}</div>` : ''}` : ''}
      ${g.tasks.length ? '<button class="fab g-fab" id="gAdd" aria-label="Nova tarefa">+</button>' : ''}`;
    $$('.g-card', m).forEach(c => c.onclick = ev => {
      if (ev.target.closest('[data-meal]') || ev.target.closest('[data-shoplist]')) return;
      if (ev.target.closest('[data-edit]')) { editTask(c.dataset.id); return; }
      askWho(c.dataset.id, c);
    });
    $$('[data-meal]', m).forEach(b => b.onclick = ev => { ev.stopPropagation(); const t = byId(b.dataset.meal); if (t) A.openMeal(today(), t.meal); });
    $$('[data-shoplist]', m).forEach(b => b.onclick = ev => { ev.stopPropagation(); A.openShopping(); });
    const gl = $('#gLater', m); if (gl) gl.onclick = () => { st.showLater = !st.showLater; A.render(); };
    const gs = $('#gSuggest', m); if (gs) gs.onclick = () => openSuggestions();
    const gn = $('#gNew', m); if (gn) gn.onclick = () => editTask(null);
    const ga = $('#gAdd', m); if (ga) ga.onclick = () => editTask(null);
    $('#gToDone', m).onclick = () => { st.period = 'dia'; go('feitas'); };
  }
  function card(t, lv, td) {
    const meal = t.meal ? A.mealText(td, t.meal) : null;
    return `<div class="g-card lv-${lv}" data-id="${e(t.id)}" role="button" tabindex="0">
      <div class="g-card-top"><span class="g-pill p-${lv}">${LEVELS[lv].label}</span><span class="g-when">${e(dueLabel(t, td))}</span>
        <button class="g-edit" data-edit="1" aria-label="Editar tarefa">✎</button></div>
      <div class="g-title"><span class="g-ico">${e(t.icon)}</span>${e(t.title)}</div>
      <div class="g-meta"><span>${t.repeat.type === 'none' ? '• Única' : '↻ ' + e(repeatLabel(t.repeat))}</span>${badge(t.who)}</div>
      ${t.meal ? `<button class="g-meal" data-meal="${e(t.id)}">🍽️ ${e(SLOT_LABEL[t.meal])}: ${e(meal || 'nada planejado')} <b>Ver no Comelança ›</b></button>` : ''}
      ${t.shop ? (() => { const sh = A.shopText(); return `<button class="g-meal" data-shoplist="1">🛒 ${sh.count ? `${sh.count} ${sh.count === 1 ? 'item' : 'itens'}: ${e(sh.preview)}` : 'lista vazia'} <b>Ver lista ›</b></button>`; })() : ''}
    </div>`;
  }
  const byId = id => G().tasks.find(t => t.id === id);

  // Quem fez? → carimbo CHECK → tornado → Concluídas
  function askWho(id, cardEl) {
    const t = byId(id); if (!t || st.busy) return;
    const g = G();
    const sh = A.openSheet('Quem fez?', `
      <p class="g-who-task"><span class="g-ico">${e(t.icon)}</span> ${e(t.title)}</p>
      <div class="g-who">${PEOPLE.map(p => `<button class="g-who-b who-${p} ${t.who === p ? 'pref' : ''}" data-who="${p}">${mascot(p)}<b>${e(g.people[p].name)}</b>${badge(p)}</button>`).join('')}</div>
      <div class="g-skip">${t.repeat.type !== 'none' ? '<button class="btn" data-skip="pular">⏭ Pular desta vez</button>' : ''}<button class="btn" data-skip="adiar">📅 Adiar para amanhã</button></div>`, 'g-sheet');
    $$('[data-who]', sh.body).forEach(b => b.onclick = () => { A.closeSheet(true); complete(t.id, b.dataset.who, cardEl); });
    $$('[data-skip]', sh.body).forEach(b => b.onclick = () => { A.closeSheet(); skip(t.id, b.dataset.skip); });
  }
  // Conclui buscando a tarefa de novo pelo id (os dados podem ter sido atualizados pela sincronização)
  async function complete(id, who, cardEl) {
    st.busy = true;
    try {
      if (cardEl && document.body.contains(cardEl)) {
        cardEl.insertAdjacentHTML('beforeend', ART.stamp); cardEl.classList.add('stamped');
        await new Promise(r => setTimeout(r, 650));
      }
      const t = byId(id);
      if (!t) { A.toast('Esta tarefa foi removida no outro aparelho'); A.render(); return; }
      const td = today();
      const rec = { id: uid('k'), taskId: t.id, title: t.title, icon: t.icon, cat: t.cat, by: who, at: new Date().toISOString(), date: td, prevDue: t.due, prevActive: t.active, prevUrgent: t.urgent === true };
      if (t.shop) { rec.shopIds = A.shopDone(); }
      G().done.push(rec);
      if (t.repeat.type === 'none') { t.active = false; t.urgent = false; }
      else { const base = t.due && t.due > td ? t.due : td; t.due = nextDue(t, base); t.urgent = false; }
      A.save();
      const stay = afterDone() === 'pilha';
      if (!stay) await tornado();
      st.period = 'dia'; st.lastId = rec.id;
      if (stay) A.render(); else go('feitas');
      const nShop = (rec.shopIds || []).length;
      A.toast(`✔ ${t.title} — ${G().people[who].name}${nShop ? ` · 🛒 ${nShop} comprado${nShop === 1 ? '' : 's'}` : ''}`, { label: 'Desfazer', run: () => undo(rec.id, true) });
    } finally { st.busy = false; }
  }
  // Pular esta vez (recorrente) ou adiar para amanhã, sem registrar conclusão
  function skip(id, mode) {
    const t = byId(id); if (!t) return;
    const td = today(); const before = { due: t.due, urgent: t.urgent };
    if (mode === 'pular' && t.repeat.type !== 'none') t.due = nextDue(t, t.due && t.due > td ? t.due : td);
    else t.due = addDays(t.due && t.due > td ? t.due : td, 1);
    t.urgent = false;
    A.save(); A.render();
    A.toast(mode === 'pular' ? `⏭ ${t.title}: próxima vez ${dueLabel(t, td)}` : `📅 ${t.title}: adiada para ${dueLabel(t, td)}`, {
      label: 'Desfazer', run: () => { const x = byId(id); if (x) { x.due = before.due; x.urgent = before.urgent; A.save(); A.render(); } }
    });
  }
  const AFTER_KEY = 'lembranca:afterDone';
  const afterDone = () => { try { return localStorage.getItem(AFTER_KEY) === 'pilha' ? 'pilha' : 'feitas'; } catch (e) { return 'feitas'; } };

  // ----- Concluídas -----
  function renderDone(m) {
    const td = today(); const g = G();
    const ws = weekStart(td);
    const inPeriod = d => st.period === 'dia' ? d.date === td : st.period === 'semana' ? d.date >= ws && d.date <= td : true;
    const list = g.done.filter(inPeriod).slice().sort((a, b) => (a.at < b.at ? 1 : -1));
    const n = { ele: list.filter(d => d.by === 'ele').length, ela: list.filter(d => d.by === 'ela').length };
    const periodTxt = { dia: 'hoje', semana: 'nesta semana', tudo: 'desde o início' }[st.period];
    const lead = n.ele === n.ela ? (n.ele ? 'Empate! Trabalho em equipe 🤝' : '') : `${e(g.people[n.ele > n.ela ? 'ele' : 'ela'].name)} lidera ${periodTxt} 💪`;
    const pile = who => { const k = Math.min(n[who], 10); return `<div class="g-pile">
        <div class="g-sheets">${Array.from({ length: Math.max(k, 1) }, (_, i) => `<i class="${k ? '' : 'ghost'}" style="--i:${i}"></i>`).join('')}${k ? ART.stamp : ''}</div>
        <span class="g-ava who-${who}">${mascot(who)}</span>
        <b class="g-count">${n[who]}</b><span>Concluída${n[who] === 1 ? '' : 's'} por ${e(g.people[who].name)}</span></div>`; };
    let lastDate = '';
    m.innerHTML = `
      <div class="seg seg3" role="tablist">${['dia', 'semana', 'tudo'].map(p => `<button class="seg-b ${st.period === p ? 'on' : ''}" data-p="${p}">${{ dia: 'Dia', semana: 'Semana', tudo: 'Tudo' }[p]}</button>`).join('')}</div>
      <section class="g-piles">${pile('ele')}${pile('ela')}</section>
      ${lead ? `<p class="g-lead">${lead}</p>` : ''}
      <div class="g-done-list">${list.map(d => {
        const head = st.period !== 'dia' && d.date !== lastDate ? `<h4>${d.date === td ? 'Hoje' : d.date === addDays(td, -1) ? 'Ontem' : DOW3[parseISO(d.date).getDay()] + ' ' + fmtShort(d.date)}</h4>` : '';
        lastDate = d.date;
        return `${head}<div class="g-done ${d.id === st.lastId ? 'fresh' : ''}"><span class="g-ico">${e(d.icon || '✅')}</span><span class="g-dt"><b>${e(d.title)}</b><small>${hhmm(d.at)} · ${e(g.people[d.by].name)}</small></span>${badge(d.by)}<button class="g-undo" data-undo="${e(d.id)}" aria-label="Desfazer">↶</button></div>`;
      }).join('') || `<p class="muted center">Nenhuma tarefa concluída ${periodTxt}.</p>`}</div>`;
    st.lastId = null;
    $$('[data-p]', m).forEach(b => b.onclick = () => { st.period = b.dataset.p; A.render(); });
    $$('[data-undo]', m).forEach(b => b.onclick = () => undo(b.dataset.undo));
  }
  async function undo(id, noAsk) {
    const g = G(); const d = g.done.find(x => x.id === id); if (!d) return;
    if (!noAsk && !(await window.__askConfirm(`Desfazer “${d.title}”?`, `Conclusão de ${g.people[d.by].name}.`, 'Desfazer'))) return;
    const t = byId(d.taskId);
    const later = g.done.filter(x => x.taskId === d.taskId && x.at > d.at).length;
    if (t && !later) { t.due = d.prevDue; t.active = d.prevActive; t.urgent = d.prevUrgent === true; }
    if (d.shopIds && d.shopIds.length) A.shopUndo(d.shopIds);
    G().done = G().done.filter(x => x.id !== id);
    A.save(); A.render(); A.toast('Conclusão desfeita');
  }

  // ----- Gestão -----
  function renderManage(m) {
    const g = G(); const td = today();
    const rec = g.tasks.filter(t => t.active && t.repeat.type !== 'none');
    const once = g.tasks.filter(t => t.active && t.repeat.type === 'none');
    const off = g.tasks.filter(t => !t.active);
    const row = t => `<button class="g-row" data-id="${e(t.id)}"><span class="g-ico">${e(t.icon)}</span><span class="g-dt"><b>${e(t.title)}</b>
      <small>${t.repeat.type === 'none' ? (t.active ? 'Única · ' + e(dueLabel(t, td)) : 'Concluída / pausada') : '↻ ' + e(repeatLabel(t.repeat)) + (t.active ? ' · próxima: ' + e(dueLabel(t, td)) : ' · pausada')}${t.meal ? ' · 🍽️ ' + e(SLOT_LABEL[t.meal]) : ''}</small></span>${badge(t.who)}</button>`;
    m.innerHTML = `
      <section class="g-box"><h3>👫 Quem faz</h3>
        <div class="g-people">${PEOPLE.map(p => `<button class="g-person" data-person="${p}">${mascot(p)}<b>${e(g.people[p].name)}</b>${badge(p)}<small>✎ mudar nome</small></button>`).join('')}</div></section>
      <div class="excel-btns"><button class="btn btn-pink" id="gNew2">➕ Nova tarefa</button><button class="btn" id="gSug2">✨ Sugeridas</button></div>
      <section class="g-box"><h3>✔ Depois de concluir uma tarefa</h3>
        <div class="seg"><button class="seg-b ${afterDone() === 'feitas' ? 'on' : ''}" data-after="feitas">Tornado → Concluídas</button><button class="seg-b ${afterDone() === 'pilha' ? 'on' : ''}" data-after="pilha">Continuar na pilha</button></div>
        <p class="muted">“Continuar na pilha” é mais rápido para marcar várias tarefas seguidas.</p></section>
      <section class="g-box"><h3>↻ Recorrentes <small class="muted">(${rec.length})</small></h3>${rec.map(row).join('') || '<p class="muted">Nenhuma tarefa recorrente.</p>'}</section>
      <section class="g-box"><h3>• Únicas pendentes <small class="muted">(${once.length})</small></h3>${once.map(row).join('') || '<p class="muted">Nenhuma.</p>'}</section>
      ${off.length ? `<section class="g-box"><h3>⏸ Concluídas e pausadas <small class="muted">(${off.length})</small></h3>${off.map(row).join('')}</section>` : ''}`;
    $$('.g-row', m).forEach(b => b.onclick = () => editTask(b.dataset.id));
    $('#gNew2', m).onclick = () => editTask(null);
    $$('[data-after]', m).forEach(b => b.onclick = () => { try { localStorage.setItem(AFTER_KEY, b.dataset.after); } catch (e) { /* ok */ } A.render(); });
    $('#gSug2', m).onclick = () => openSuggestions();
    $$('[data-person]', m).forEach(b => b.onclick = () => {
      const p = b.dataset.person; const nv = prompt(`Nome de quem é “${p === 'ele' ? 'Ele' : 'Ela'}”:`, g.people[p].name);
      if (nv && nv.trim()) { g.people[p].name = nv.trim().slice(0, 30); A.save(); A.render(); }
    });
  }

  function editTask(id, preset) {
    const isNew = !id;
    const g = G(); const td = today();
    const t = id ? JSON.parse(JSON.stringify(byId(id))) : Object.assign({ id: uid('t'), title: '', icon: '🧹', cat: 'limpeza', who: 'ambos', repeat: { type: 'none' }, due: td, active: true, urgent: false, meal: null, notes: '', created: td }, preset || {});
    if (!t) return;
    t.repeat = normRepeat(t.repeat);
    const sh = A.openSheet(isNew ? 'Nova tarefa' : 'Editar tarefa', `
      <label class="field"><span>O que fazer</span><input id="tT" value="${e(t.title)}" placeholder="ex.: Lavar a louça" maxlength="100"></label>
      <div class="field"><span>Ícone</span><div class="g-icons">${ICONS.map(i => `<label><input type="radio" name="ti" value="${i}" ${t.icon === i ? 'checked' : ''}><i>${i}</i></label>`).join('')}</div></div>
      <label class="field"><span>Categoria</span><select id="tC">${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${t.cat === k ? 'selected' : ''}>${c.icon} ${c.label}</option>`).join('')}</select></label>
      <div class="field"><span>Quem costuma fazer</span><div class="chips">${['ele', 'ela', 'ambos'].map(w => `<label class="chip"><input type="radio" name="tw" value="${w}" ${t.who === w ? 'checked' : ''}>${w === 'ambos' ? 'Ambos' : e(g.people[w].name)}</label>`).join('')}</div></div>
      <label class="field"><span>Repetição</span><select id="tR">
        <option value="none" ${t.repeat.type === 'none' ? 'selected' : ''}>Não repete (tarefa única)</option>
        <option value="daily" ${t.repeat.type === 'daily' ? 'selected' : ''}>Todo dia</option>
        <option value="weekly" ${t.repeat.type === 'weekly' ? 'selected' : ''}>Em dias da semana…</option>
        <option value="interval" ${t.repeat.type === 'interval' ? 'selected' : ''}>A cada N dias…</option>
        <option value="monthly" ${t.repeat.type === 'monthly' ? 'selected' : ''}>Todo mês…</option></select></label>
      <div class="field" id="tRW"><span>Dias</span><div class="chips">${DOW3.map((d, i) => `<label class="chip"><input type="checkbox" name="tdw" value="${i}" ${(t.repeat.days || []).includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
      <label class="field" id="tRI"><span>A cada quantos dias</span><input id="tEv" type="number" min="1" max="365" inputmode="numeric" value="${t.repeat.every || 2}"></label>
      <label class="field" id="tRM"><span>Dia do mês</span><input id="tDom" type="number" min="1" max="31" inputmode="numeric" value="${t.repeat.dom || parseISO(td).getDate()}"></label>
      <label class="field"><span id="tDL">${t.repeat.type === 'none' ? 'Prazo (opcional)' : 'Próxima vez'}</span><input id="tD" type="date" value="${e(t.due || '')}"></label>
      <label class="field" id="tMF"><span>Atalho para o Comelança (refeição)</span><select id="tM"><option value="">Nenhum</option>${Object.entries(SLOT_LABEL).map(([k, l]) => `<option value="${k}" ${t.meal === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" id="tU" ${t.urgent ? 'checked' : ''}> 🔴 Marcar como urgente</label>
      ${isNew ? '' : `<label class="check"><input type="checkbox" id="tA" ${t.active ? '' : 'checked'}> ⏸ Pausar (sai da pilha de tarefas)</label>`}
      <label class="field"><span>Observações</span><textarea id="tN" rows="2">${e(t.notes)}</textarea></label>
      <div class="sheet-actions">${isNew ? '' : '<button class="btn btn-danger" id="tDel">Excluir</button>'}<button class="btn btn-pink" id="tSave">Salvar</button></div>`, 'g-sheet');
    const $s = q => sh.body.querySelector(q);
    const sync = () => {
      const r = $s('#tR').value;
      $s('#tRW').style.display = r === 'weekly' ? '' : 'none'; $s('#tRI').style.display = r === 'interval' ? '' : 'none'; $s('#tRM').style.display = r === 'monthly' ? '' : 'none';
      $s('#tDL').textContent = r === 'none' ? 'Prazo (opcional)' : 'Próxima vez';
      $s('#tMF').style.display = $s('#tC').value === 'cozinha' || $s('#tC').value === 'criancas' || $s('#tM').value ? '' : 'none';
    };
    // Numa tarefa nova, a primeira data acompanha a repetição escolhida (até a pessoa mexer na data)
    let dueTouched = !isNew;
    $s('#tD').addEventListener('input', () => { dueTouched = true; });
    const autoDue = () => { if (dueTouched) return; const tmp = { repeat: readRepeat() }; $s('#tD').value = tmp.repeat.type === 'none' ? td : (firstDue(tmp, td) || td); };
    $s('#tR').onchange = () => { autoDue(); sync(); };
    $$('input[name=tdw]', sh.body).forEach(i => i.addEventListener('change', autoDue));
    $s('#tEv').addEventListener('input', autoDue); $s('#tDom').addEventListener('input', autoDue);
    $s('#tC').onchange = () => { const c = $s('#tC').value; const ic = CATS[c].icon; const cur = sh.body.querySelector('input[name=ti]:checked'); if (isNew && (!cur || Object.values(CATS).some(x => x.icon === cur.value))) { const r = sh.body.querySelector(`input[name=ti][value="${ic}"]`); if (r) r.checked = true; } sync(); };
    function readRepeat() {
      const type = $s('#tR').value;
      return normRepeat({ type, days: $$('input[name=tdw]:checked', sh.body).map(i => +i.value), every: +$s('#tEv').value, dom: +$s('#tDom').value });
    }
    sync();
    $s('#tSave').onclick = () => {
      t.title = $s('#tT').value.trim(); if (!t.title) return A.toast('Escreva o que fazer');
      const ic = sh.body.querySelector('input[name=ti]:checked'); if (ic) t.icon = ic.value;
      t.cat = $s('#tC').value; t.who = (sh.body.querySelector('input[name=tw]:checked') || {}).value || 'ambos';
      t.repeat = readRepeat();
      const dv = $s('#tD').value; t.due = isDate(dv) ? dv : (t.repeat.type === 'none' ? null : firstDue(t, td));
      t.meal = $s('#tM').value || null; t.urgent = $s('#tU').checked; t.notes = $s('#tN').value.trim().slice(0, 300);
      const pa = $s('#tA'); if (pa) { const wasActive = t.active; t.active = !pa.checked; if (!wasActive && t.active && t.repeat.type !== 'none' && (!t.due || t.due < td)) t.due = td; }
      const gg = G(); const ti = gg.tasks.findIndex(x => x.id === t.id);
      if (isNew || ti < 0) gg.tasks.push(t); else gg.tasks[ti] = t;
      A.save(); A.closeSheet(); A.render(); A.toast(isNew ? 'Tarefa criada ✅' : 'Tarefa salva');
    };
    const del = $s('#tDel');
    if (del) del.onclick = async () => {
      if (!(await window.__askConfirm(`Excluir “${t.title}”?`, 'O histórico de conclusões continua guardado.', 'Excluir', true))) return;
      G().tasks = G().tasks.filter(x => x.id !== t.id); A.save(); A.closeSheet(); A.render();
    };
  }

  function openSuggestions() {
    const g = G(); const td = today();
    const have = new Set(g.tasks.map(t => t.title.toLowerCase()));
    const list = SUGGESTED.filter(s => !have.has(s.title.toLowerCase()));
    if (!list.length) return A.toast('Todas as sugestões já foram adicionadas');
    const sh = A.openSheet('Tarefas sugeridas', `
      <p class="muted">Marque as que fazem sentido para a casa de vocês. Depois dá para ajustar dias, quem faz e tudo mais em Gestão.</p>
      <div class="stack">${list.map((s, i) => `<label class="opt"><input type="checkbox" data-s="${i}" checked><span>${s.icon} ${e(s.title)} <small class="muted">· ${e(repeatLabel(normRepeat(s.repeat)))}${s.meal ? ' · 🍽️ atalho Comelança' : ''}</small></span></label>`).join('')}</div>
      <div class="sheet-actions sticky-actions"><button class="btn" id="sgNo">Cancelar</button><button class="btn btn-pink" id="sgOk">Adicionar</button></div>`, 'g-sheet');
    $('#sgNo', sh.body).onclick = () => A.closeSheet();
    $('#sgOk', sh.body).onclick = () => {
      const chosen = $$('[data-s]', sh.body).filter(b => b.checked).map(b => list[+b.dataset.s]);
      if (!chosen.length) return A.toast('Marque pelo menos uma');
      chosen.forEach(s => { const t = { id: uid('t'), title: s.title, icon: s.icon, cat: s.cat, who: s.who, repeat: normRepeat(s.repeat), active: true, urgent: false, meal: s.meal || null, notes: '', created: td, source: 'sugestao' }; t.due = firstDue(t, td); g.tasks.push(t); });
      A.save(); A.closeSheet(); st.view = 'tarefas'; A.render(); A.toast(`${chosen.length} tarefa(s) adicionada(s) ✅`);
    };
  }

  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const $ = (s, r) => (r || document).querySelector(s);

  window.Gov = {
    TABS, normalize, tornado, nextDue, firstDue, level,
    get busy() { return st.busy; },
    attach(api) { A = api; },
    get view() { return st.view; },
    title() { return TITLES[st.view]; },
    go, render,
    back() { if (st.view !== 'tarefas') { go('tarefas'); return true; } return false; }
  };
})();
