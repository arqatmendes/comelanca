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
  const isDate = s => window.LembrancaRules.isDate(s);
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
  const normRepeat = r => window.LembrancaRules.normRepeat(r, today());
  const R0 = window.LembrancaRules;
  function normalize(g) {
    g = g && typeof g === 'object' ? g : {};
    const p = g.people && typeof g.people === 'object' ? g.people : {};
    const out = { people: { ele: { name: str(p.ele && p.ele.name, 30).trim() || 'André' }, ela: { name: str(p.ela && p.ela.name, 30).trim() || 'Fernanda' } }, tasks: [], done: [] };
    const ids = new Set();
    for (const t of arr(g.tasks)) {
      if (!t || typeof t !== 'object' || !okId(t.id) || ids.has(t.id)) continue;
      const title = str(t.title, 100).trim(); if (!title) continue;
      ids.add(t.id);
      out.tasks.push(R0.keepExtra(t, {
        id: t.id, title, icon: window.LembrancaRules.clip(str(t.icon, 32), 4) || '✅', cat: CATS[t.cat] ? t.cat : 'outros', who: ['ele', 'ela', 'ambos'].includes(t.who) ? t.who : 'ambos',
        repeat: normRepeat(t.repeat), due: isDate(t.due) ? t.due : null, active: t.active !== false, urgent: t.urgent === true,
        meal: SLOT_LABEL[t.meal] ? t.meal : null, notes: str(t.notes, 300), created: isDate(t.created) ? t.created : today(), source: str(t.source, 30)
      }));
    }
    const dids = new Set();
    for (const d of arr(g.done)) {
      if (!d || typeof d !== 'object' || !okId(d.id) || dids.has(d.id) || !PEOPLE.includes(d.by) || !isDate(d.date)) continue;
      dids.add(d.id);
      out.done.push(R0.keepExtra(d, { id: d.id, taskId: okId(d.taskId) ? d.taskId : '', title: str(d.title, 100), icon: window.LembrancaRules.clip(str(d.icon, 32), 4), cat: CATS[d.cat] ? d.cat : 'outros', by: d.by,
        at: str(d.at, 40), date: d.date, prevDue: isDate(d.prevDue) ? d.prevDue : null, prevActive: d.prevActive !== false, prevUrgent: d.prevUrgent === true,
        shopIds: arr(d.shopIds).filter(okId).slice(0, 300) }));
    }
    out.done.sort((a, b) => (a.at < b.at ? -1 : 1));
    // Listas de compras (qualquer tipo de item) e seus itens; cada lista pode estar vinculada a uma tarefa
    out.lists = []; out.items = [];
    const lids = new Set();
    for (const l of arr(g.lists)) {
      if (!l || typeof l !== 'object' || !okId(l.id) || lids.has(l.id)) continue;
      const name = str(l.name, 60).trim(); if (!name) continue;
      lids.add(l.id);
      out.lists.push(R0.keepExtra(l, { id: l.id, name, icon: window.LembrancaRules.clip(str(l.icon, 32), 4) || '🛒', taskId: okId(l.taskId) ? l.taskId : '', created: isDate(l.created) ? l.created : today() }, ['kind']));
    }
    const iids = new Set();
    for (const it of arr(g.items)) {
      if (!it || typeof it !== 'object' || !okId(it.id) || iids.has(it.id) || !lids.has(it.list)) continue;
      const name = str(it.name, 80).trim(); if (!name) continue;
      iids.add(it.id);
      out.items.push(R0.keepExtra(it, { id: it.id, list: it.list, name, qty: str(it.qty, 30).trim(), done: it.done === true, doneAt: isDate(it.doneAt) ? it.doneAt : null,
        added: isDate(it.added) ? it.added : today(), source: it.source === 'cardapio' ? 'cardapio' : 'manual' }, ['kind']));
    }
    return out;
  }

  // ---------- Recorrência e urgência: regras compartilhadas com o conector do Claude (www/js/rules.js) ----------
  const R = window.LembrancaRules;
  const nextDue = (t, from) => R.nextDue(t.repeat, from);
  const firstDue = (t, from) => R.firstDue(t.repeat, from);
  const level = (t, td) => R.level(t, td);
  const repeatLabel = r => R.repeatLabel(r);
  const dueLabel = (t, td) => R.dueLabel(t, td);
  const LEVELS = { urgente: { label: 'URGENTE' }, hoje: { label: 'HOJE' }, semana: { label: 'SEMANA' }, depois: { label: 'PRÓXIMAS' } };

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
  const st = { view: 'tarefas', period: 'dia', showLater: false, busy: false, list: null };
  const TABS = [
    { key: 'tarefas', label: 'Tarefas', icon: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>' },
    { key: 'compras', label: 'Compras', icon: '<path d="M3 4h2.5l2.2 11h10.6L20.5 7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>' },
    { key: 'feitas', label: 'Concluídas', icon: '<path d="M5 18h14M6 14h12M7 10h10"/><path d="M9 6h6"/>' },
    { key: 'gestao', label: 'Gestão', icon: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M5.2 18.8l2.1-2.1M16.7 7.3l2.1-2.1"/>' }
  ];
  const TITLES = { tarefas: 'Tarefas', compras: 'Compras', feitas: 'Concluídas', gestao: 'Gestão' };
  const G = () => A.db.gov;
  const pname = who => who === 'ambos' ? 'Ambos' : (G().people[who] || {}).name || (who === 'ele' ? 'André' : 'Fernanda');
  const badge = who => `<span class="g-badge b-${who}">${who === 'ele' ? 'Ele ♂' : who === 'ela' ? 'Ela ♀' : 'Ambos'}</span>`;
  const e = s => A.esc(s);

  function go(view, listId) { st.view = view; st.list = listId || null; A.render(); window.scrollTo(0, 0); const pg = document.getElementById('paneGov'); if (pg) pg.scrollTop = 0; }

  function render(main) {
    ({ tarefas: renderTasks, compras: renderShop, feitas: renderDone, gestao: renderManage })[st.view](main);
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
        <button class="g-chip c-feitas" id="gToDone">✔ ${doneToday.length} feita${doneToday.length === 1 ? '' : 's'} hoje</button>
      </div>
      ${!g.tasks.length ? `<section class="g-empty">${ART.robo}${ART.maid}<h3>Bem-vindos ao Governança!</h3>
          <p class="muted">Cadastre as tarefas da casa e marque quem fez cada uma.</p>
          <button class="btn btn-pink wide" id="gSuggest">✨ Adicionar tarefas sugeridas</button><button class="btn wide" id="gNew">➕ Criar uma tarefa</button>${A.signedIn() ? '' : '<button class="btn wide" id="gLogin">☁️ Entrar na conta da família</button>'}</section>`
        : !visible.length ? `<section class="g-empty">${ART.robo}${ART.maid}<h3>Tudo em dia! 🎉</h3><p class="muted">Nenhuma tarefa para esta semana.</p></section>` : ''}
      <div class="g-stack">${visible.map(x => card(x.t, x.lv, td)).join('')}</div>
      ${later.length ? `<button class="g-later-btn" id="gLater">${st.showLater ? '▾' : '▸'} Próximas (${later.length})</button>
        ${st.showLater ? `<div class="g-stack later">${later.map(x => card(x.t, x.lv, td)).join('')}</div>` : ''}` : ''}
      ${g.tasks.length ? '<button class="fab g-fab" id="gAdd" aria-label="Nova tarefa">+</button>' : ''}`;
    $$('.g-card', m).forEach(c => {
      c.onclick = ev => {
        if (ev.target.closest('[data-meal]') || ev.target.closest('[data-list]')) return;
        if (ev.target.closest('[data-edit]')) { editTask(c.dataset.id); return; }
        askWho(c.dataset.id, c);
      };
      c.onkeydown = ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === c) { ev.preventDefault(); askWho(c.dataset.id, c); } };
    });
    $$('[data-meal]', m).forEach(b => b.onclick = ev => { ev.stopPropagation(); const t = byId(b.dataset.meal); if (t) A.openMeal(today(), t.meal); });
    $$('[data-list]', m).forEach(b => b.onclick = ev => { ev.stopPropagation(); go('compras', b.dataset.list); });
    const gl = $('#gLater', m); if (gl) gl.onclick = () => { st.showLater = !st.showLater; A.render(); };
    const gs = $('#gSuggest', m); if (gs) gs.onclick = () => openSuggestions();
    const gli = $('#gLogin', m); if (gli) gli.onclick = () => A.openAccount();
    const gn = $('#gNew', m); if (gn) gn.onclick = () => editTask(null);
    const ga = $('#gAdd', m); if (ga) ga.onclick = () => editTask(null);
    $('#gToDone', m).onclick = () => { st.period = 'dia'; go('feitas'); };
  }
  function card(t, lv, td) {
    const meal = t.meal ? A.mealText(td, t.meal) : null;
    return `<div class="g-card lv-${lv}" data-id="${e(t.id)}" role="button" tabindex="0">
      <div class="g-card-top"><span class="g-pill p-${lv}">${LEVELS[lv].label}</span>${lv === 'hoje' && t.due === td ? '' : `<span class="g-when">${e(dueLabel(t, td))}</span>`}
        <button class="g-edit" data-edit="1" aria-label="Editar tarefa">✎</button></div>
      <div class="g-title"><span class="g-ico">${e(t.icon)}</span>${e(t.title)}</div>
      <div class="g-meta"><span>${t.repeat.type === 'none' ? '• Única' : '↻ ' + e(repeatLabel(t.repeat))}</span>${badge(t.who)}</div>
      ${t.meal ? `<button class="g-meal" data-meal="${e(t.id)}">🍽️ ${e(SLOT_LABEL[t.meal])}: ${e(meal || 'nada planejado')} <b>Ver no Comelança ›</b></button>` : ''}
      ${listsOf(t.id).map(l => { const p = pendingOf(l.id); return `<button class="g-meal g-listlink" data-list="${e(l.id)}">${e(l.icon)} ${e(l.name)}: ${p.length ? `${p.length} ${p.length === 1 ? 'item' : 'itens'} — ${e(preview(p))}` : 'nada pendente'} <b>Ver lista ›</b></button>`; }).join('')}
    </div>`;
  }
  // ---------- Lembrete diário (cada aparelho liga o seu) ----------
  function remindBox() {
    const Rm = window.Reminders; if (!Rm) return '';
    const c = Rm.cfg(); const why = Rm.unavailableText();
    const hours = Array.from({ length: 18 }, (_, i) => i + 5).map(h => `<option value="${h}" ${h === c.hour ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('');
    return `<section class="g-box" id="gRemind"><h3>🔔 Lembrete diário</h3>
      ${why ? `<p class="muted">${e(why)}</p>` : `<p class="muted">Uma notificação por dia neste celular com as tarefas urgentes e de hoje.</p>
      <div class="g-remind"><label for="gRemHour">Horário</label><select id="gRemHour">${hours}</select>
        <button class="btn ${c.on ? '' : 'btn-pink'}" id="gRemToggle" aria-pressed="${c.on}">${c.on ? 'Desligar' : 'Ligar lembrete'}</button></div>
      ${c.on ? `<p class="muted">✅ Ligado: todos os dias às ${String(c.hour).padStart(2, '0')}h (só quando houver tarefa).</p>` : ''}`}</section>`;
  }
  function bindRemind(m) {
    const Rm = window.Reminders; const tg = $('#gRemToggle', m), hr = $('#gRemHour', m); if (!Rm || !tg) return;
    const run = async on => {
      tg.disabled = true;
      try { if (on) { await Rm.enable(Number(hr.value)); A.toast('🔔 Lembrete diário ligado'); } else { await Rm.disable(); A.toast('Lembrete desligado'); } }
      catch (err) { A.toast(err.message || String(err)); }
      A.render();
    };
    tg.onclick = () => run(!Rm.cfg().on);
    hr.onchange = () => { if (Rm.cfg().on) run(true); };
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
      const bought = [];
      listsOf(t.id).forEach(l => pendingOf(l.id).forEach(x => { x.done = true; x.doneAt = td; bought.push(x.id); }));
      if (bought.length) rec.shopIds = bought;
      G().done.push(rec);
      if (t.repeat.type === 'none') { t.active = false; t.urgent = false; }
      else { t.due = R.dueAfterDone(t.repeat, t.due, td); t.urgent = false; }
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
    if (d.shopIds && d.shopIds.length) { const ids = new Set(d.shopIds); (G().items || []).forEach(x => { if (ids.has(x.id)) { x.done = false; x.doneAt = null; } }); }
    G().done = G().done.filter(x => x.id !== id);
    A.save(); A.render(); A.toast('Conclusão desfeita');
  }

  // ----- Compras: listas (de qualquer coisa) que podem ser vinculadas a uma tarefa -----
  const LIST_ICONS = ['🛒', '🥦', '🍎', '🥩', '🍞', '💊', '🧴', '🧻', '🧽', '🏠', '🔧', '💡', '🎁', '🧸', '👕', '🎒', '🐶', '📦', '✏️', '🎉'];
  const listById = id => (G().lists || []).find(l => l.id === id);
  const itemsOf = listId => (G().items || []).filter(x => x.list === listId);
  const pendingOf = listId => itemsOf(listId).filter(x => !x.done);
  // Lista só se vincula a tarefa da categoria Compras (vínculos antigos com outras categorias são ignorados)
  const isShopTask = t => !!t && t.cat === 'compras';
  const listsOf = taskId => isShopTask(byId(taskId)) ? (G().lists || []).filter(l => l.taskId && l.taskId === taskId) : [];
  const preview = items => items.slice(0, 4).map(x => x.name).join(', ') + (items.length > 4 ? '…' : '');
  const nItens = n => `${n} ${n === 1 ? 'item' : 'itens'}`;
  const dueFull = (t, td) => { const l = dueLabel(t, td); return t.due && (l === 'hoje' || l === 'amanhã' || l.startsWith('atrasada')) ? `${l} (${fmtShort(t.due)})` : l; };
  function linkedTaskHTML(l, td) {
    const t = l.taskId ? byId(l.taskId) : null;
    if (t && t.active && isShopTask(t)) return `<button class="g-link" data-task="${e(t.id)}"><span class="g-pill p-${level(t, td)}">📅 ${e(dueFull(t, td))}</span><span class="g-link-t">${e(t.icon)} ${e(t.title)}</span><b>›</b></button>`;
    return `${t && !isShopTask(t) ? `<p class="muted g-link-old">“${e(t.title)}” não é uma tarefa de compras.</p>` : t ? `<p class="muted g-link-old">✔ “${e(t.title)}” já foi concluída.</p>` : ''}<button class="btn g-link-btn" data-link="${e(l.id)}">🔗 Vincular a uma tarefa</button>`;
  }
  function renderShop(m) {
    const l = st.list && listById(st.list);
    if (l) return renderList(m, l);
    st.list = null;
    const td = today(); const lists = G().lists || [];
    m.innerHTML = `
      <p class="muted g-shop-intro">Listas de compras de qualquer coisa — mercado, farmácia, casa, escola. Vincule uma lista a uma tarefa: a data aparece aqui e a lista aparece no card da tarefa.</p>
      ${lists.length ? `<div class="g-lists">${lists.map(x => {
        const p = pendingOf(x.id); const all = itemsOf(x.id).length;
        return `<div class="g-lcard" data-open="${e(x.id)}">
          <button class="g-lc-open" data-openb="${e(x.id)}"><span class="g-lc-top"><span class="g-ico" aria-hidden="true">${e(x.icon)}</span><b>${e(x.name)}</b><span class="g-lc-n">${p.length ? nItens(p.length) : all ? 'tudo comprado ✔' : 'vazia'}</span></span>
          ${p.length ? `<span class="g-lc-prev">${e(preview(p))}</span>` : ''}</button>
          ${linkedTaskHTML(x, td)}</div>`;
      }).join('')}</div>`
        : `<section class="g-empty"><h3>Nenhuma lista ainda</h3><p class="muted">Crie a primeira lista — por exemplo “Mercado” ou “Farmácia”.</p><button class="btn btn-pink wide" id="lFirst">➕ Criar uma lista</button></section>`}
      <button class="btn wide g-import" id="lImport">📥 Importar lista (colar texto ou arquivo)</button>
      ${lists.length ? '<button class="fab g-fab" id="lAdd" aria-label="Nova lista">+</button>' : ''}`;
    $$('.g-lcard', m).forEach(c => { c.onclick = ev => { if (ev.target.closest('[data-link]') || ev.target.closest('[data-task]')) return; go('compras', c.dataset.open); }; });
    bindLinkButtons(m);
    const lf = $('#lFirst', m); if (lf) lf.onclick = () => editList(null);
    $('#lImport', m).onclick = () => openImport(null);
    const la = $('#lAdd', m); if (la) la.onclick = () => editList(null);
  }
  function bindLinkButtons(m) {
    $$('[data-link]', m).forEach(b => b.onclick = ev => { ev.stopPropagation(); openLink(b.dataset.link); });
    $$('[data-task]', m).forEach(b => b.onclick = ev => { ev.stopPropagation(); showTask(b.dataset.task); });
  }
  // Vai para a pilha de tarefas e destaca a tarefa
  function showTask(id) {
    const t = byId(id); if (!t) return;
    if (level(t, today()) === 'depois') st.showLater = true;
    go('tarefas');
    setTimeout(() => {
      const c = document.querySelector(`.g-card[data-id="${CSS.escape(id)}"]`);
      if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1600); }
    }, 80);
  }
  function addItem(listId, name, qty, source) {
    name = String(name || '').trim().slice(0, 80); if (!name) return false;
    const ex = pendingOf(listId).find(x => A.norm(x.name) === A.norm(name));
    if (ex) { if (qty) ex.qty = String(qty).trim().slice(0, 30); return false; }
    G().items.push({ id: uid('i'), list: listId, name: name[0].toUpperCase() + name.slice(1), qty: String(qty || '').trim().slice(0, 30), done: false, doneAt: null, added: today(), source: source || 'manual' });
    return true;
  }
  function renderList(m, l) {
    const td = today(); const id = l.id;
    const pend = pendingOf(id); const bought = itemsOf(id).filter(x => x.done);
    const row = x => `<div class="shop-row ${x.done ? 'done' : ''}">
        <label class="shop-check"><input type="checkbox" data-item="${e(x.id)}" ${x.done ? 'checked' : ''} aria-label="${x.done ? 'Desmarcar' : 'Marcar'} ${e(x.name)}"><i></i></label>
        <span class="shop-name"><b>${e(x.name)}</b>${x.qty ? ` <small>${e(x.qty)}</small>` : ''}${x.source === 'cardapio' ? ' <small class="tag">cardápio</small>' : ''}</span>
        <button class="x" data-del="${e(x.id)}" aria-label="Remover ${e(x.name)}">✕</button></div>`;
    m.innerHTML = `
      <button class="g-back" id="lBack">‹ Todas as listas</button>
      <div class="g-lhead"><span class="g-ico">${e(l.icon)}</span><h2>${e(l.name)}</h2><button class="g-edit" id="lEdit" aria-label="Renomear lista">✎</button></div>
      <section class="g-box g-linkbox"><h3>🔗 Tarefa vinculada</h3>${linkedTaskHTML(l, td)}
        ${l.taskId && byId(l.taskId) && byId(l.taskId).active && isShopTask(byId(l.taskId)) ? `<p class="muted">Ao concluir a tarefa, os itens pendentes ficam marcados como comprados.</p><div class="g-link-acts"><button class="btn" data-link="${e(id)}">Trocar tarefa</button><button class="btn" id="lUnlink">Desvincular</button></div>` : ''}</section>
      <form class="shop-add" id="lAddItem" autocomplete="off">
        <input class="pill search" id="lName" placeholder="Adicionar item (ex.: leite, pilhas)" enterkeyhint="done" maxlength="80" aria-label="Item">
        <input class="pill search shop-qty" id="lQty" placeholder="Qtd." maxlength="30" aria-label="Quantidade">
        <button class="btn btn-pink" type="submit" aria-label="Adicionar">+</button>
      </form>
      <div class="g-list-tools"><button class="btn" id="lImp">📥 Importar itens</button>${A.hasPlan() ? '<button class="btn" id="lWeek">🥕 Do cardápio</button>' : ''}</div>
      <h3 class="shop-h">Para comprar <small class="muted">(${pend.length})</small></h3>
      <div class="shop-list">${pend.map(row).join('') || '<p class="muted center">Nada pendente. Adicione itens acima.</p>'}</div>
      ${bought.length ? `<h3 class="shop-h">Comprados <small class="muted">(${bought.length})</small></h3><div class="shop-list">${bought.map(row).join('')}</div>` : ''}
      <div class="actions">${pend.length ? '<button class="btn" id="lShare">📋 Compartilhar</button>' : ''}${bought.length ? '<button class="btn" id="lClear">🧹 Limpar comprados</button>' : ''}<button class="btn btn-danger" id="lDel">Excluir lista</button></div>`;
    bindLinkButtons(m);
    $('#lBack', m).onclick = () => go('compras');
    $('#lEdit', m).onclick = () => editList(id);
    $('#lImp', m).onclick = () => openImport(id);
    const un = $('#lUnlink', m); if (un) un.onclick = () => { const x = listById(id); if (!x) return; x.taskId = ''; A.save(); A.render(); A.toast('Lista desvinculada'); };
    $('#lAddItem', m).onsubmit = ev => {
      ev.preventDefault();
      const nm = $('#lName', m).value; if (!nm.trim()) return A.toast('Digite um item');
      if (!listById(id)) return A.render();
      const ok = addItem(id, nm, $('#lQty', m).value, 'manual');
      A.save(); A.render(); A.toast(ok ? 'Item adicionado' : 'Esse item já está na lista');
      setTimeout(() => { const i = document.getElementById('lName'); if (i) i.focus(); }, 50);
    };
    $$('[data-item]', m).forEach(c => c.onchange = () => { const x = (G().items || []).find(y => y.id === c.dataset.item); if (!x) return; x.done = c.checked; x.doneAt = c.checked ? today() : null; A.save(); A.render(); });
    // remover com “Desfazer”: os itens voltam na mesma posição
    const removeItems = (pred, msg) => {
      const all = G().items; const gone = all.map((y, i) => [y, i]).filter(([y]) => pred(y)); if (!gone.length) return;
      G().items = all.filter(y => !pred(y)); A.save(); A.render();
      A.toast(msg(gone.length), { label: 'Desfazer', run: () => {
        if (!listById(id)) return A.toast('A lista foi excluída');
        const cur = G().items; const have = new Set(cur.map(y => y.id));
        gone.forEach(([y, i]) => { if (!have.has(y.id)) cur.splice(Math.min(i, cur.length), 0, y); });
        A.save(); A.render();
      } });
    };
    $$('[data-del]', m).forEach(b => b.onclick = () => { const x = (G().items || []).find(y => y.id === b.dataset.del); removeItems(y => y.id === b.dataset.del, () => `“${x ? x.name : 'Item'}” removido`); });
    const cl = $('#lClear', m); if (cl) cl.onclick = () => removeItems(y => y.list === id && y.done, n => `${nItens(n)} comprado${n === 1 ? '' : 's'} removido${n === 1 ? '' : 's'} da lista`);
    const sh = $('#lShare', m); if (sh) sh.onclick = () => A.shareText(`${l.icon} ${l.name}\n` + pendingOf(id).map(x => `• ${x.name}${x.qty ? ' — ' + x.qty : ''}`).join('\n'));
    $('#lDel', m).onclick = async () => {
      if (!(await window.__askConfirm(`Excluir a lista “${l.name}”?`, `${nItens(itemsOf(id).length)} serão apagados. A tarefa vinculada continua existindo.`, 'Excluir', true))) return;
      G().lists = G().lists.filter(x => x.id !== id); G().items = G().items.filter(x => x.list !== id);
      A.save(); go('compras'); A.toast('Lista excluída');
    };
    const wk = $('#lWeek', m); if (wk) wk.onclick = () => {
      const list = A.weekIngredients(pendingOf(id).map(x => x.name));
      if (!list.length) return A.toast('Os ingredientes do cardápio da semana já estão na lista (ou não há pratos planejados)');
      const s2 = A.openSheet('Ingredientes da semana', `
        <p class="muted">Ingredientes dos pratos planejados de hoje até ${fmtShort(addDays(today(), 6))}. Desmarque o que já tem em casa.</p>
        <div class="stack">${list.map((x, i) => `<label class="opt"><input type="checkbox" data-wi="${i}" checked><span>${e(x.name)} <small class="muted">· ${e(x.dishes.slice(0, 3).join(', '))}${x.dishes.length > 3 ? '…' : ''}</small></span></label>`).join('')}</div>
        <div class="sheet-actions sticky-actions"><button class="btn" id="wiNo">Cancelar</button><button class="btn btn-pink" id="wiOk">Adicionar à lista</button></div>`, 'g-sheet');
      $('#wiNo', s2.body).onclick = () => A.closeSheet();
      $('#wiOk', s2.body).onclick = () => {
        if (!listById(id)) { A.closeSheet(); return A.render(); }
        let n = 0; $$('[data-wi]', s2.body).forEach(c => { if (c.checked && addItem(id, list[+c.dataset.wi].name, '', 'cardapio')) n++; });
        A.save(); A.closeSheet(); A.render(); A.toast(n ? `${n} ingrediente(s) adicionado(s)` : 'Nada novo para adicionar');
      };
    };
  }
  // Importar lista: texto colado de outro app (WhatsApp, Keep, Notas…) ou arquivo .txt/.csv (leitor em rules.js)
  function openImport(listId) {
    const target = listId ? listById(listId) : null;
    const sh = A.openSheet(target ? `Importar para “${target.name}”` : 'Importar lista de compras', `
      <p class="muted">Cole o texto copiado de outro aplicativo (WhatsApp, Keep, Notas…) ou escolha um arquivo .txt ou .csv. Um item por linha; marcadores como “•”, “-”, “☐” e “[ ]” são ignorados, e quantidades como “Leite — 2”, “Leite 1,5 L” ou “2 kg arroz” são reconhecidas.</p>
      ${target ? '' : '<label class="field"><span>Nome da lista</span><input id="imN" placeholder="ex.: Mercado" maxlength="60"></label>'}
      <label class="field"><span>Itens</span><textarea id="imT" rows="7" placeholder="• Leite — 2\n• Pão\n☐ Pilhas AA"></textarea></label>
      <input type="file" id="imF" accept=".txt,.csv,.md,text/plain,text/csv,text/markdown" hidden>
      <button class="btn wide" id="imFB" type="button">📄 Escolher arquivo (.txt, .csv)</button>
      <p class="muted" id="imP" aria-live="polite"></p>
      <div class="sheet-actions sticky-actions"><button class="btn" id="imNo">Cancelar</button><button class="btn btn-pink" id="imOk">Importar</button></div>`, 'g-sheet');
    const $s = q => sh.body.querySelector(q);
    let csv = false;
    const parse = () => R.parseShopText($s('#imT').value, { csv, intoList: !!target });
    const show = () => {
      const r = parse(); const nm = $s('#imN');
      if (nm && r.title && !nm.dataset.touched) nm.value = r.title;
      const done = r.items.filter(x => x.done).length;
      $s('#imP').textContent = r.items.length ? `${r.title && !target ? `Lista “${r.title}” · ` : ''}${nItens(r.items.length)}${done ? ` (${done} já comprado${done === 1 ? '' : 's'})` : ''}: ${r.items.slice(0, 5).map(x => x.name + (x.qty ? ` (${x.qty})` : '')).join(', ')}${r.items.length > 5 ? '…' : ''}` : '';
    };
    const nmI = $s('#imN'); if (nmI) nmI.addEventListener('input', () => { nmI.dataset.touched = '1'; });
    // depois de carregar um CSV, editar o texto continua lendo como CSV enquanto ele tiver cara de CSV
    $s('#imT').addEventListener('input', () => { if (csv && !/[;,\t]/.test($s('#imT').value)) csv = false; show(); });
    $s('#imFB').onclick = () => $s('#imF').click();
    $s('#imF').onchange = async ev => {
      const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!f) return;
      if (f.size > 500000) return A.toast('Arquivo grande demais');
      csv = /\.csv$/i.test(f.name) || f.type === 'text/csv';
      $s('#imT').value = R.decodeText(await f.arrayBuffer());
      const nm = $s('#imN'); if (nm && !nm.dataset.touched) { const r = parse(); nm.value = (r.title || f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')).trim().slice(0, 60); }
      show();
    };
    $s('#imNo').onclick = () => A.closeSheet();
    $s('#imOk').onclick = () => {
      const r = parse();
      if (!r.items.length) return A.toast('Nenhum item encontrado no texto');
      let L = listId ? listById(listId) : null;
      if (listId && !L) { A.closeSheet(); return A.render(); }
      if (!L) {
        const name = ($s('#imN').value.trim() || r.title || 'Compras').slice(0, 60);
        L = (G().lists || []).find(x => A.norm(x.name) === A.norm(name));
        if (!L) { L = { id: uid('L'), name, icon: '🛒', taskId: '', created: today() }; G().lists.push(L); }
      }
      let n = 0;
      r.items.forEach(x => {
        if (addItem(L.id, x.name, x.qty, 'manual')) { n++; if (x.done) { const it = G().items[G().items.length - 1]; it.done = true; it.doneAt = today(); } }
      });
      A.save(); A.closeSheet(); go('compras', L.id);
      A.toast(n ? `📥 ${nItens(n)} importado${n === 1 ? '' : 's'} para “${L.name}”` : 'Todos os itens já estavam na lista');
    };
  }

  // Nova lista (nome, ícone e itens iniciais) ou renomear
  function editList(id) {
    const cur = id ? listById(id) : null; if (id && !cur) return;
    const icon = cur ? cur.icon : '🛒';
    const sh = A.openSheet(cur ? 'Editar lista' : 'Nova lista de compras', `
      <label class="field"><span>Nome da lista</span><input id="lN" value="${e(cur ? cur.name : '')}" placeholder="ex.: Mercado, Farmácia, Material escolar" maxlength="60"></label>
      <div class="field"><span>Ícone</span><div class="g-icons">${(LIST_ICONS.includes(icon) ? LIST_ICONS : [icon].concat(LIST_ICONS)).map(i => `<label><input type="radio" name="li" value="${i}" ${icon === i ? 'checked' : ''}><i>${i}</i></label>`).join('')}</div></div>
      ${cur ? '' : '<label class="field"><span>Itens (opcional, um por linha)</span><textarea id="lI" rows="4" placeholder="Leite\nPão\nPilhas AA"></textarea></label>'}
      <div class="sheet-actions"><button class="btn btn-pink" id="lSave">${cur ? 'Salvar' : 'Criar lista'}</button></div>`, 'g-sheet');
    const $s = q => sh.body.querySelector(q);
    $s('#lSave').onclick = () => {
      const name = $s('#lN').value.trim().slice(0, 60); if (!name) return A.toast('Dê um nome para a lista');
      const ic = (sh.body.querySelector('input[name=li]:checked') || {}).value || '🛒';
      if (cur) { const x = listById(id); if (x) { x.name = name; x.icon = ic; } A.save(); A.closeSheet(); A.render(); A.toast('Lista salva'); return; }
      const nl = { id: uid('L'), name, icon: ic, taskId: '', created: today() };
      G().lists.push(nl);
      let n = 0; $s('#lI').value.split(/\n/).forEach(line => { if (addItem(nl.id, line, '', 'manual')) n++; });
      A.save(); A.closeSheet(); go('compras', nl.id); A.toast(`Lista criada${n ? ` com ${nItens(n)}` : ''} ✅`);
    };
    setTimeout(() => { const i = $s('#lN'); if (i && !cur) i.focus(); }, 60);
  }
  // Vincular: escolher uma tarefa ativa ou criar uma nova para a lista
  function openLink(listId) {
    const l = listById(listId); if (!l) return;
    const td = today();
    const tasks = G().tasks.filter(t => t.active && isShopTask(t)).slice().sort((a, b) => ((a.due || '9999') < (b.due || '9999') ? -1 : (a.due || '9999') > (b.due || '9999') ? 1 : 0) || a.title.localeCompare(b.title));
    const sh = A.openSheet(`Vincular “${l.name}”`, `
      <p class="muted">Escolha uma tarefa de 🛒 Compras. A lista aparece no card da tarefa e, ao concluí-la, os itens pendentes ficam marcados como comprados.</p>
      <button class="btn btn-pink wide" id="lkNew">➕ Criar tarefa nova para esta lista</button>
      <div class="g-pick">${tasks.map(t => `<button class="g-row ${l.taskId === t.id ? 'on' : ''}" data-pick="${e(t.id)}"><span class="g-ico">${e(t.icon)}</span><span class="g-dt"><b>${e(t.title)}</b><small>📅 ${e(dueFull(t, td))} · ${t.repeat.type === 'none' ? 'única' : '↻ ' + e(repeatLabel(t.repeat))}</small></span>${l.taskId === t.id ? '<span class="g-badge">vinculada</span>' : ''}</button>`).join('') || '<p class="muted center">Nenhuma tarefa de compras ativa. Crie uma acima.</p>'}</div>`, 'g-sheet');
    $$('[data-pick]', sh.body).forEach(b => b.onclick = () => {
      const x = listById(listId); const t = byId(b.dataset.pick); if (!x || !isShopTask(t)) return A.closeSheet();
      x.taskId = t.id; A.save(); A.closeSheet(); A.render(); A.toast(`🔗 “${x.name}” vinculada a “${t.title}”`);
    });
    $('#lkNew', sh.body).onclick = () => {
      A.closeSheet();
      setTimeout(() => editTask(null, { title: `Comprar: ${l.name}`.slice(0, 100), icon: ICONS.includes(l.icon) ? l.icon : '🛒', cat: 'compras', due: td }, t => {
        const x = listById(listId); if (x) x.taskId = t.id;
      }, { lockCat: true }), 50);
    };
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
      ${remindBox()}
      <section class="g-box"><h3>↻ Recorrentes <small class="muted">(${rec.length})</small></h3>${rec.map(row).join('') || '<p class="muted">Nenhuma tarefa recorrente.</p>'}</section>
      <section class="g-box"><h3>• Únicas pendentes <small class="muted">(${once.length})</small></h3>${once.map(row).join('') || '<p class="muted">Nenhuma.</p>'}</section>
      ${off.length ? `<section class="g-box"><h3>⏸ Concluídas e pausadas <small class="muted">(${off.length})</small></h3>${off.map(row).join('')}</section>` : ''}`;
    $$('.g-row', m).forEach(b => b.onclick = () => editTask(b.dataset.id));
    $('#gNew2', m).onclick = () => editTask(null);
    $$('[data-after]', m).forEach(b => b.onclick = () => { try { localStorage.setItem(AFTER_KEY, b.dataset.after); } catch (e) { /* ok */ } A.render(); });
    $('#gSug2', m).onclick = () => openSuggestions();
    bindRemind(m);
    $$('[data-person]', m).forEach(b => b.onclick = () => {
      const p = b.dataset.person;
      const sh = A.openSheet(`Nome de quem é “${p === 'ele' ? 'Ele' : 'Ela'}”`, `
        <label class="field"><span>Nome</span><input id="pN" value="${e(g.people[p].name)}" maxlength="30"></label>
        <div class="sheet-actions"><button class="btn btn-pink" id="pOk">Salvar</button></div>`, 'g-sheet');
      const inp = sh.body.querySelector('#pN');
      const ok = () => { const nv = inp.value.trim(); if (!nv) return A.toast('Escreva um nome'); G().people[p].name = nv.slice(0, 30); A.save(); A.closeSheet(); A.render(); };
      sh.body.querySelector('#pOk').onclick = ok; inp.onkeydown = ev => { if (ev.key === 'Enter') ok(); };
      setTimeout(() => { inp.focus(); inp.select(); }, 60);
    });
  }

  function editTask(id, preset, onSaved, opts) {
    opts = opts || {};
    const isNew = !id;
    const g = G(); const td = today();
    const src = id ? byId(id) : null; if (id && !src) { A.toast('Esta tarefa foi removida no outro aparelho'); A.render(); return; }
    const t = id ? JSON.parse(JSON.stringify(src)) : Object.assign({ id: uid('t'), title: '', icon: '🧹', cat: 'limpeza', who: 'ambos', repeat: { type: 'none' }, due: td, active: true, urgent: false, meal: null, notes: '', created: td }, preset || {});
    if (!t) return;
    t.repeat = normRepeat(t.repeat);
    const sh = A.openSheet(isNew ? 'Nova tarefa' : 'Editar tarefa', `
      <label class="field"><span>O que fazer</span><input id="tT" value="${e(t.title)}" placeholder="ex.: Lavar a louça" maxlength="100"></label>
      <div class="field"><span>Ícone</span><div class="g-icons">${ICONS.map(i => `<label><input type="radio" name="ti" value="${i}" ${t.icon === i ? 'checked' : ''}><i>${i}</i></label>`).join('')}</div></div>
      <label class="field"><span>Categoria</span><select id="tC" ${opts.lockCat ? 'disabled' : ''}>${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${t.cat === k ? 'selected' : ''}>${c.icon} ${c.label}</option>`).join('')}</select>${opts.lockCat ? '<small class="muted">Tarefa criada para uma lista: fica em Compras.</small>' : ''}</label>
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
      t.cat = opts.lockCat ? 'compras' : $s('#tC').value; t.who = (sh.body.querySelector('input[name=tw]:checked') || {}).value || 'ambos';
      t.repeat = readRepeat();
      const dv = $s('#tD').value; t.due = isDate(dv) ? dv : (t.repeat.type === 'none' ? null : firstDue(t, td));
      t.meal = $s('#tM').value || null; t.urgent = $s('#tU').checked; t.notes = $s('#tN').value.trim().slice(0, 300);
      const pa = $s('#tA'); if (pa) { const wasActive = t.active; t.active = !pa.checked; if (!wasActive && t.active && t.repeat.type !== 'none' && (!t.due || t.due < td)) t.due = td; }
      const gg = G(); const ti = gg.tasks.findIndex(x => x.id === t.id);
      if (isNew || ti < 0) gg.tasks.push(t); else gg.tasks[ti] = t;
      if (onSaved) onSaved(t);
      // saiu da categoria Compras: as listas vinculadas a ela ficam livres
      const freed = t.cat === 'compras' ? [] : (G().lists || []).filter(l => l.taskId === t.id);
      freed.forEach(l => { l.taskId = ''; });
      A.save(); A.closeSheet(); A.render();
      A.toast(freed.length ? `Tarefa salva · ${freed.length === 1 ? `lista “${freed[0].name}” desvinculada` : `${freed.length} listas desvinculadas`} (não é mais de compras)` : isNew ? 'Tarefa criada ✅' : 'Tarefa salva');
    };
    const del = $s('#tDel');
    if (del) del.onclick = async () => {
      if (!(await window.__askConfirm(`Excluir “${t.title}”?`, 'O histórico de conclusões continua guardado.', 'Excluir', true))) return;
      G().tasks = G().tasks.filter(x => x.id !== t.id); G().lists.forEach(l => { if (l.taskId === t.id) l.taskId = ''; }); A.save(); A.closeSheet(); A.render();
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
    back() { if (st.view === 'compras' && st.list) { go('compras'); return true; } if (st.view !== 'tarefas') { go('tarefas'); return true; } return false; }
  };
})();
