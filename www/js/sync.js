/* Lembrança — login e sincronização entre os aparelhos (Firebase Auth + Firestore)
 *
 * Os dados do app continuam num objeto único (db) guardado no aparelho. Este módulo espelha esse objeto
 * em documentos pequenos no Firestore (um por criança, prato, dia do cardápio, tarefa...).
 *
 * Mesclagem em três vias, documento por documento:
 *   base   = última versão em que este aparelho e a nuvem concordavam (guardada no aparelho)
 *   local  = o que está no app agora
 *   remote = o que está na nuvem agora
 * - local ≠ base → mudou aqui: envia para a nuvem (e não deixa a nuvem desfazer)
 * - local = base → não mudou aqui: aceita o que vier da nuvem (inclusive exclusões)
 * Assim uma edição num celular nunca apaga o que o outro celular (ou o Claude) acabou de mudar.
 * Funciona sem internet: as alterações ficam na fila do Firestore e sobem quando a conexão volta.
 */
(function () {
  'use strict';
  const HOUSE = 'principal';
  const COLS = ['kids', 'dishes', 'plan', 'school', 'config', 'tasks', 'done', 'shop', 'lists'];
  // Coleções novas: se as regras do Firestore ainda não as liberam, o resto continua sincronizando
  // e os dados delas ficam só neste aparelho até a regra ser atualizada.
  const OPTIONAL = new Set(['lists']);
  let denied = {};
  let rejected = {}; // 'col/id' → JSON recusado pelas regras (não reenvia o mesmo conteúdo)
  const colOf = k => k.slice(0, k.indexOf('/'));
  const SYNCED_KEY = 'lembranca:syncedUid';
  const BASE_KEY = uid => 'lembranca:syncBase:' + uid;
  const S = { available: false, user: null, status: 'off', error: '', live: false };
  let remote = {};     // 'col/id' → dados como estão na nuvem (sem campos técnicos)
  let base = {};       // 'col/id' → JSON estável da última versão em comum
  let inflight = {};   // 'col/id' → JSON (ou null = exclusão) enviado e ainda não confirmado pelo servidor
  let seenServer = {}, seenAny = {};
  let app, auth, fs, hooks = null, unsubs = [], pushTimer = null, applyTimer = null, retryTimer = null, baseTimer = null, pending = false;
  const listeners = new Set();

  // JSON com chaves em ordem (o Firestore não preserva a ordem dos campos)
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  const strip = o => { const x = Object.assign({}, o); delete x._u; delete x._by; return x; };
  const clean = o => JSON.parse(JSON.stringify(o)); // remove undefined/funções
  function emit() { listeners.forEach(f => { try { f(S); } catch (e) { /* ignora */ } }); }
  function setStatus(st, err) { S.status = st; if (err !== undefined) S.error = err; emit(); }

  function loadBase(uid) { try { const b = JSON.parse(localStorage.getItem(BASE_KEY(uid)) || 'null'); return b && typeof b === 'object' ? b : null; } catch (e) { return null; } }
  function saveBaseNow() { clearTimeout(baseTimer); baseTimer = null; if (!S.user) return; try { localStorage.setItem(BASE_KEY(S.user.uid), JSON.stringify(base)); } catch (e) { /* sem espaço: a mesclagem continua em memória */ } }
  function saveBase() { if (!baseTimer) baseTimer = setTimeout(saveBaseNow, 400); }

  // ---------- db do app ↔ documentos ----------
  function entitiesOf(db) {
    const m = {};
    // _o = posição estável: excluir ou incluir um item não renumera (nem regrava) os outros
    const ordered = (list, put) => { let prev = -Infinity; (list || []).forEach(x => { const o = typeof x._o === 'number' && isFinite(x._o) && x._o > prev ? x._o : (prev === -Infinity ? 0 : Math.floor(prev) + 1); prev = o; if (x && typeof x === 'object' && x._o !== o) x._o = o; put(x, o); }); }; // guarda no próprio item para a posição não mudar depois
    ordered(db.children, (k, o) => { m['kids/' + k.id] = Object.assign({}, k, { _o: o }); });
    ordered(db.dishes, (d, o) => { m['dishes/' + d.id] = Object.assign({}, d, { _o: o }); });
    for (const date in db.plan) m['plan/' + date] = { slots: db.plan[date] };
    for (const date in db.school) m['school/' + date] = { entry: db.school[date] };
    m['config/app'] = { schoolCfg: db.schoolCfg || null };
    const gov = db.gov || { people: {}, tasks: [], done: [] };
    ordered(gov.tasks, (t, o) => { m['tasks/' + t.id] = Object.assign({}, t, { _o: o }); });
    gov.done.forEach(d => { m['done/' + d.id] = Object.assign({}, d); });
    m['config/gov'] = { people: gov.people || {} };
    ordered(db.shopping, (x, o) => { m['shop/' + x.id] = Object.assign({}, x, { _o: o }); });
    ordered(gov.lists, (l, o) => { m['lists/' + l.id] = Object.assign({}, l, { kind: 'list', _o: o }); });
    ordered(gov.items, (x, o) => { m['lists/' + x.id] = Object.assign({}, x, { kind: 'item', _o: o }); });
    return m;
  }
  function dbFromEntities(map, local) {
    const rows = col => Object.keys(map).filter(k => k.startsWith(col + '/')).map(k => [k.slice(col.length + 1), map[k]]);
    const byOrder = (a, b) => ((a[1]._o || 0) - (b[1]._o || 0)) || (a[0] < b[0] ? -1 : 1);
    const noOrder = o => { const x = Object.assign({}, o); delete x.kind; return x; }; // _o fica, para a ordem continuar estável
    const lg = local.gov || {};
    const lrows = rows('lists').sort(byOrder);
    const out = {
      children: rows('kids').sort(byOrder).map(r => noOrder(r[1])),
      dishes: rows('dishes').sort(byOrder).map(r => noOrder(r[1])),
      plan: {}, school: {},
      schoolCfg: (map['config/app'] && map['config/app'].schoolCfg) || local.schoolCfg,
      meta: local.meta,
      gov: {
        people: (map['config/gov'] && map['config/gov'].people) || (local.gov && local.gov.people) || {},
        tasks: rows('tasks').sort(byOrder).map(r => noOrder(r[1])),
        done: rows('done').map(r => r[1]),
        lists: denied.lists ? (lg.lists || []) : lrows.filter(r => r[1].kind === 'list').map(r => noOrder(r[1])),
        items: denied.lists ? (lg.items || []) : lrows.filter(r => r[1].kind === 'item').map(r => noOrder(r[1]))
      },
      shopping: rows('shop').sort(byOrder).map(r => noOrder(r[1]))
    };
    rows('plan').forEach(([d, v]) => { out.plan[d] = v.slots || {}; });
    rows('school').forEach(([d, v]) => { if (v.entry) out.school[d] = v.entry; });
    return out;
  }
  const counts = db => ({ kids: db.children.length, dishes: db.dishes.length, days: Object.keys(db.plan).length, tasks: ((db.gov || {}).tasks || []).length });
  const isEmpty = db => !db.children.length && !db.dishes.length && !Object.keys(db.plan).length && !Object.keys(db.school).length && !((db.gov || {}).tasks || []).length && !((db.gov || {}).done || []).length && !(db.shopping || []).length && (denied.lists || !((db.gov || {}).lists || []).length);
  const ref = key => { const [col, id] = key.split('/'); return FB.doc(fs, 'households', HOUSE, col, id); };

  // ---------- envio (só o que mudou neste aparelho desde a base) ----------
  function push() {
    pushTimer = null;
    if (!S.live || !hooks) return;
    const L = entitiesOf(hooks.getDb());
    const ops = [];
    // enquanto "lists" não está liberada, a lista antiga ("shop") não é apagada da nuvem: os itens ficam lá até as listas poderem subir
    const skip = k => denied[colOf(k)] || (denied.lists && colOf(k) === 'shop');
    for (const k in L) { if (skip(k)) continue; const j = stable(L[k]); if (base[k] !== j && inflight[k] !== j && rejected[k] !== j) ops.push({ k, data: L[k], j }); }
    for (const k in base) if (!skip(k) && !(k in L) && !(k in inflight && inflight[k] === null) && rejected[k] !== null) ops.push({ k, del: true });
    for (let i = 0; i < ops.length; i += 400) {
      const chunk = ops.slice(i, i + 400);
      const batch = FB.writeBatch(fs);
      chunk.forEach(op => {
        if (op.del) { batch.delete(ref(op.k)); inflight[op.k] = null; }
        else { batch.set(ref(op.k), Object.assign(clean(op.data), { _u: Date.now(), _by: S.user.uid })); inflight[op.k] = op.j; }
      });
      commitChunk(batch, chunk);
    }
    if (ops.length) setStatus(navigator.onLine ? 'syncing' : 'offline');
  }
  function commitChunk(batch, chunk) {
    batch.commit().then(() => {
      // confirmado pelo servidor: agora é a versão em comum (guardada já, para um fechamento logo depois não perder a base)
      chunk.forEach(op => { if (op.del) { delete base[op.k]; } else { base[op.k] = op.j; } if (inflight[op.k] === (op.del ? null : op.j)) delete inflight[op.k]; delete rejected[op.k]; });
      saveBaseNow();
      if (S.error) setStatus(S.status, '');
    }).catch(e => {
      chunk.forEach(op => { delete inflight[op.k]; });
      // um documento recusado pelas regras derruba o lote inteiro: reenvia um a um e separa só o recusado
      if (e && e.code === 'permission-denied' && chunk.length > 1) {
        chunk.forEach(op => { const b = FB.writeBatch(fs); if (op.del) { b.delete(ref(op.k)); inflight[op.k] = null; } else { b.set(ref(op.k), Object.assign(clean(op.data), { _u: Date.now(), _by: S.user.uid })); inflight[op.k] = op.j; } commitChunk(b, [op]); });
        return;
      }
      if (e && e.code === 'permission-denied') {
        const op = chunk[0]; rejected[op.k] = op.del ? null : op.j;
        setStatus('error', 'A nuvem recusou uma alteração (' + op.k.split('/')[0] + '). As demais continuam sincronizando.');
        return;
      }
      setStatus('error', 'Não foi possível salvar na nuvem: ' + (e.code || e.message) + '. Vou tentar de novo.');
      clearTimeout(retryTimer); retryTimer = setTimeout(push, 15000); // tenta de novo; a base não mudou
    });
  }
  function schedulePush() { if (!S.live) return; clearTimeout(pushTimer); pushTimer = setTimeout(push, 350); }

  // ---------- recebimento: mesclagem em três vias ----------
  function applyRemote() {
    applyTimer = null;
    if (!S.live || !hooks) return;
    // com uma janela aberta ou uma animação em andamento, espera (as telas guardam referências aos dados)
    if (pushTimer || (hooks.busy && hooks.busy())) { applyTimer = setTimeout(applyRemote, 600); return; }
    const local = hooks.getDb();
    const L = entitiesOf(local);
    const out = {};
    let changed = false, dirty = false;
    const keys = new Set([...Object.keys(L), ...Object.keys(remote), ...Object.keys(base)]);
    for (const k of keys) {
      const lj = k in L ? stable(L[k]) : undefined;
      const bj = base[k];
      if (lj !== bj && bj === undefined && lj !== undefined && remote[k] !== undefined && colOf(k) === 'lists') {
        // a mesma lista/item criada nos dois aparelhos sem base em comum (ex.: regra liberada depois): mescla
        const r = remote[k], l = L[k];
        const mg = r.kind === 'item' ? Object.assign({}, r, (l.done && !r.done) || (l.done && r.done && (l.doneAt || '') > (r.doneAt || '')) ? { done: true, doneAt: l.doneAt } : {}) : r;
        const mj = stable(mg); out[k] = mg; base[k] = stable(r); if (mj !== lj) changed = true; if (mj !== base[k]) dirty = true; continue;
      }
      if (lj !== bj) { if (lj !== undefined) out[k] = L[k]; dirty = true; continue; } // mudou aqui: vale o local
      const r = remote[k];
      if (r !== undefined) { const rj = stable(r); out[k] = r; base[k] = rj; if (rj !== lj) changed = true; }
      else { delete base[k]; if (lj !== undefined) changed = true; } // apagado na nuvem e intocado aqui
    }
    saveBase();
    if (changed) hooks.applyRemote(dbFromEntities(out, local));
    if (dirty) schedulePush();
  }
  function scheduleApply() { clearTimeout(applyTimer); applyTimer = setTimeout(applyRemote, 150); }

  function onSnap(col, snap) {
    snap.docChanges().forEach(ch => {
      const k = col + '/' + ch.doc.id;
      if (ch.type === 'removed') delete remote[k];
      else remote[k] = strip(ch.doc.data());
    });
    pending = snap.metadata.hasPendingWrites;
    if (!S.live) {
      seenAny[col] = true;
      if (!snap.metadata.fromCache) seenServer[col] = true;
      maybeFirstLoad();
      return;
    }
    scheduleApply();
    setStatus(!navigator.onLine ? 'offline' : (snap.metadata.hasPendingWrites || Object.keys(inflight).length ? 'syncing' : 'synced'), S.status === 'error' ? S.error : '');
  }

  // Primeira carga após entrar: com base guardada, mescla (até offline); sem base, espera os dados do servidor
  function maybeFirstLoad() {
    if (!hooks || S.live) return;
    const saved = loadBase(S.user.uid);
    if (saved && COLS.every(c => seenAny[c])) { base = saved; goLive(); applyRemote(); return; }
    if (!COLS.every(c => seenServer[c])) { setStatus(navigator.onLine ? 'connecting' : 'offline', ''); return; }
    firstLoad();
  }
  function goLive() {
    S.live = true;
    try { localStorage.setItem(SYNCED_KEY, S.user.uid); } catch (e) { /* ok */ }
    setStatus(navigator.onLine ? 'synced' : 'offline', '');
  }
  function adoptRemoteAsBase() { base = {}; for (const k in remote) base[k] = stable(remote[k]); saveBaseNow(); }
  function firstLoad() {
    const local = hooks.getDb();
    const cloud = dbFromEntities(remote, local);
    const sameUser = (() => { try { return localStorage.getItem(SYNCED_KEY) === S.user.uid; } catch (e) { return false; } })();
    const takeCloud = () => { adoptRemoteAsBase(); hooks.applyRemote(cloud); goLive(); };
    const takeLocal = () => { if (hooks.savePrev) hooks.savePrev(cloud); adoptRemoteAsBase(); goLive(); push(); };
    if (isEmpty(cloud) && !isEmpty(local)) { base = {}; saveBaseNow(); goLive(); push(); hooks.toast('☁️ Dados deste aparelho enviados para a nuvem'); return; }
    if (isEmpty(cloud) || isEmpty(local) || sameUser) { takeCloud(); return; }
    hooks.askFirstSync({ cloud: counts(cloud), local: counts(local) }, choice => (choice === 'local' ? takeLocal : takeCloud)());
  }

  function start() {
    stop(true);
    S.live = false; remote = {}; inflight = {}; seenServer = {}; seenAny = {}; base = {}; denied = {}; rejected = {}; S.warn = '';
    setStatus('connecting', '');
    unsubs = COLS.map(col => FB.onSnapshot(FB.collection(fs, 'households', HOUSE, col), { includeMetadataChanges: true },
      snap => onSnap(col, snap),
      err => {
        if (err.code === 'permission-denied' && OPTIONAL.has(col)) {
          denied[col] = true; seenAny[col] = true; seenServer[col] = true;
          S.warn = 'As listas de compras ainda não sincronizam entre os celulares: falta liberar “lists” nas regras do Firestore. Por enquanto elas ficam só neste aparelho.';
          if (S.live) emit(); else maybeFirstLoad();
          return;
        }
        setStatus('error', err.code === 'permission-denied' ? 'Sem permissão no Firestore — confira as regras de acesso.' : (err.code || err.message));
      }));
  }
  function stop(silent) {
    unsubs.forEach(u => { try { u(); } catch (e) { /* ok */ } }); unsubs = [];
    if (S.live) saveBaseNow();
    S.live = false; clearTimeout(pushTimer); clearTimeout(applyTimer); clearTimeout(retryTimer); pushTimer = null;
    if (!silent) setStatus('off', '');
  }
  function flush() { if (pushTimer) { clearTimeout(pushTimer); push(); } if (baseTimer) saveBaseNow(); }

  // ---------- API pública ----------
  function init() {
    if (!window.FB || !window.FIREBASE_CONFIG) { S.status = 'unavailable'; return; }
    try {
      app = FB.initializeApp(window.FIREBASE_CONFIG);
      auth = FB.initializeAuth(app, { persistence: [FB.indexedDBLocalPersistence, FB.browserLocalPersistence] });
      let cache;
      try { cache = FB.persistentLocalCache({ tabManager: FB.persistentSingleTabManager() }); } catch (e) { cache = FB.memoryLocalCache(); }
      fs = FB.initializeFirestore(app, { localCache: cache, ignoreUndefinedProperties: true });
      // Só para testes locais (emulador do Firebase); nunca ativo no app publicado
      let emu = null;
      try { if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) emu = localStorage.getItem('lembranca:emulator'); } catch (e) { /* ok */ }
      if (emu) { FB.connectAuthEmulator(auth, 'http://' + emu + ':9099', { disableWarnings: true }); FB.connectFirestoreEmulator(fs, emu, 8085); }
      S.available = true;
      FB.onAuthStateChanged(auth, u => {
        S.user = u ? { uid: u.uid, email: u.email } : null;
        if (u) { if (hooks) start(); } else stop();
        emit();
      });
      window.addEventListener('online', () => { if (S.live) { setStatus(pending ? 'syncing' : 'synced'); schedulePush(); } else if (S.user) maybeFirstLoad(); });
      window.addEventListener('offline', () => { if (S.live) setStatus('offline'); });
      // envia o que estiver pendente quando o app sai da tela ou é fechado
      document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
      window.addEventListener('pagehide', flush);
    } catch (e) { S.status = 'unavailable'; S.error = e.message; }
  }
  const MSG = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/wrong-password': 'E-mail ou senha incorretos.', 'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/invalid-email': 'E-mail inválido.', 'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos.', 'auth/network-request-failed': 'Sem conexão com a internet.',
    'auth/user-disabled': 'Esta conta foi desativada.'
  };
  window.Sync = {
    state: S,
    attach(h) { hooks = h; if (S.user && !unsubs.length) start(); },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    changed() { schedulePush(); },
    async signIn(email, pass) {
      await ready;
      if (!S.available) throw new Error('Sincronização indisponível neste aparelho.');
      try { await FB.signInWithEmailAndPassword(auth, String(email).trim(), pass); }
      catch (e) { throw new Error(MSG[e.code] || ('Não foi possível entrar (' + (e.code || e.message) + ').')); }
    },
    async signOut() { flush(); if (auth) await FB.signOut(auth); try { localStorage.removeItem(SYNCED_KEY); } catch (e) { /* ok */ } },
    async resetPassword(email) {
      await ready;
      try { await FB.sendPasswordResetEmail(auth, String(email).trim()); }
      catch (e) { throw new Error(MSG[e.code] || ('Não foi possível enviar (' + (e.code || e.message) + ').')); }
    },
    flush,
    // token da conta (para o conector enviar lembretes); null se não estiver na conta
    async idToken() { await ready; return auth && auth.currentUser ? auth.currentUser.getIdToken() : null; },
    // para testes
    _internals: { entitiesOf, dbFromEntities, stable }
  };
  // O SDK do Firebase (~400 KB) é carregado depois que a primeira tela aparece, sem atrasar a abertura
  try { if (localStorage.getItem(SYNCED_KEY)) S.status = 'connecting'; } catch (e) { /* ok */ }
  const ready = new Promise(res => {
    const done = () => { init(); emit(); res(); };
    if (window.FB) return setTimeout(done, 0);
    const sc = document.createElement('script');
    sc.src = 'vendor/firebase.js'; sc.async = true;
    sc.onload = done;
    sc.onerror = () => { S.status = 'unavailable'; emit(); res(); };
    document.head.appendChild(sc);
  });
})();
