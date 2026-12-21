/* Lembrança — login e sincronização entre os aparelhos (Firebase Auth + Firestore)
 *
 * Os dados do app continuam num objeto único (db) guardado no aparelho. Este módulo espelha esse objeto
 * em documentos pequenos no Firestore (um por criança, prato, dia do cardápio...), para que duas pessoas
 * editando ao mesmo tempo não se atrapalhem, e aplica no aparelho as mudanças que chegam do outro celular.
 * Funciona sem internet: as alterações ficam na fila do Firestore e sobem quando a conexão volta.
 */
(function () {
  'use strict';
  const HOUSE = 'principal';
  const COLS = ['kids', 'dishes', 'plan', 'school', 'config', 'tasks', 'done', 'shop'];
  const SYNCED_KEY = 'lembranca:syncedUid';
  const S = { available: false, user: null, status: 'off', error: '', live: false, first: {} };
  const remote = {};   // 'col/id' → dados como estão na nuvem (sem campos técnicos)
  const known = {};    // 'col/id' → JSON estável do que a nuvem tem (para enviar só o que mudou)
  let app, auth, fs, hooks = null, unsubs = [], pushTimer = null, applyTimer = null, pending = false;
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

  // ---------- db do app ↔ documentos ----------
  function entitiesOf(db) {
    const m = {};
    db.children.forEach((k, i) => { m['kids/' + k.id] = Object.assign({}, k, { _o: i }); });
    db.dishes.forEach((d, i) => { m['dishes/' + d.id] = Object.assign({}, d, { _o: i }); });
    for (const date in db.plan) m['plan/' + date] = { slots: db.plan[date] };
    for (const date in db.school) m['school/' + date] = { entry: db.school[date] };
    m['config/app'] = { schoolCfg: db.schoolCfg || null };
    const gov = db.gov || { people: {}, tasks: [], done: [] };
    gov.tasks.forEach((t, i) => { m['tasks/' + t.id] = Object.assign({}, t, { _o: i }); });
    gov.done.forEach(d => { m['done/' + d.id] = Object.assign({}, d); });
    m['config/gov'] = { people: gov.people || {} };
    (db.shopping || []).forEach((x, i) => { m['shop/' + x.id] = Object.assign({}, x, { _o: i }); });
    return m;
  }
  function dbFromRemote(local) {
    const rows = col => Object.keys(remote).filter(k => k.startsWith(col + '/')).map(k => [k.slice(col.length + 1), remote[k]]);
    const byOrder = (a, b) => ((a[1]._o || 0) - (b[1]._o || 0)) || (a[0] < b[0] ? -1 : 1);
    const noOrder = o => { const x = Object.assign({}, o); delete x._o; return x; };
    const out = {
      children: rows('kids').sort(byOrder).map(r => noOrder(r[1])),
      dishes: rows('dishes').sort(byOrder).map(r => noOrder(r[1])),
      plan: {}, school: {},
      schoolCfg: (remote['config/app'] && remote['config/app'].schoolCfg) || local.schoolCfg,
      meta: local.meta,
      gov: {
        people: (remote['config/gov'] && remote['config/gov'].people) || (local.gov && local.gov.people) || {},
        tasks: rows('tasks').sort(byOrder).map(r => noOrder(r[1])),
        done: rows('done').map(r => r[1])
      },
      shopping: rows('shop').sort(byOrder).map(r => noOrder(r[1]))
    };
    rows('plan').forEach(([d, v]) => { out.plan[d] = v.slots || {}; });
    rows('school').forEach(([d, v]) => { if (v.entry) out.school[d] = v.entry; });
    return out;
  }
  const counts = db => ({ kids: db.children.length, dishes: db.dishes.length, days: Object.keys(db.plan).length, tasks: ((db.gov || {}).tasks || []).length });
  const isEmpty = db => !db.children.length && !db.dishes.length && !Object.keys(db.plan).length && !Object.keys(db.school).length && !((db.gov || {}).tasks || []).length && !((db.gov || {}).done || []).length && !(db.shopping || []).length;
  const ref = key => { const [col, id] = key.split('/'); return FB.doc(fs, 'households', HOUSE, col, id); };

  // ---------- envio ----------
  function push() {
    pushTimer = null;
    if (!S.live || !hooks) return;
    const ents = entitiesOf(hooks.getDb());
    const ops = [];
    for (const k in ents) { const j = stable(ents[k]); if (known[k] !== j) ops.push({ k, data: ents[k], j }); }
    for (const k in known) if (!(k in ents)) ops.push({ k, del: true });
    for (let i = 0; i < ops.length; i += 400) {
      const batch = FB.writeBatch(fs);
      ops.slice(i, i + 400).forEach(op => {
        if (op.del) { batch.delete(ref(op.k)); delete known[op.k]; delete remote[op.k]; }
        else { batch.set(ref(op.k), Object.assign(clean(op.data), { _u: Date.now(), _by: S.user.uid })); known[op.k] = op.j; remote[op.k] = clean(op.data); }
      });
      batch.commit().catch(e => { setStatus('error', 'Não foi possível salvar na nuvem: ' + (e.code || e.message)); });
    }
    if (ops.length) setStatus(navigator.onLine ? 'syncing' : 'offline');
  }
  function schedulePush() { if (!S.live) return; clearTimeout(pushTimer); pushTimer = setTimeout(push, 350); }

  // ---------- recebimento ----------
  function applyRemote() {
    applyTimer = null;
    if (!S.live || !hooks) return;
    if (pushTimer) { applyTimer = setTimeout(applyRemote, 500); return; } // há mudança local ainda não enviada
    const local = hooks.getDb();
    const next = dbFromRemote(local);
    const strip2 = d => stable({ c: d.children, d: d.dishes, p: d.plan, s: d.school, g: d.schoolCfg || null, t: (d.gov || {}).tasks || [], k: ((d.gov || {}).done || []).map(x => x.id).sort(), n: (d.gov || {}).people || {}, sh: d.shopping || [] });
    if (strip2(next) !== strip2(local)) hooks.applyRemote(next);
  }
  function onSnap(col, snap) {
    snap.docChanges().forEach(ch => {
      const k = col + '/' + ch.doc.id;
      if (ch.type === 'removed') { delete remote[k]; delete known[k]; }
      else { const data = strip(ch.doc.data()); remote[k] = data; known[k] = stable(data); }
    });
    pending = snap.metadata.hasPendingWrites;
    if (!S.first[col]) { S.first[col] = true; if (COLS.every(c => S.first[c])) firstLoad(); }
    else if (S.live && !snap.metadata.hasPendingWrites) { clearTimeout(applyTimer); applyTimer = setTimeout(applyRemote, 150); }
    if (S.live) setStatus(!navigator.onLine ? 'offline' : (snap.metadata.hasPendingWrites ? 'syncing' : 'synced'), '');
  }

  // Primeira carga após o login: decide entre os dados da nuvem e os deste aparelho
  function firstLoad() {
    const local = hooks.getDb();
    const cloud = dbFromRemote(local);
    const cloudEmpty = isEmpty(cloud);
    const sameUser = (() => { try { return localStorage.getItem(SYNCED_KEY) === S.user.uid; } catch (e) { return false; } })();
    const go = (mode) => {
      S.live = true;
      try { localStorage.setItem(SYNCED_KEY, S.user.uid); } catch (e) { /* ok */ }
      if (mode === 'push') push(); else applyRemote();
      setStatus(navigator.onLine ? 'synced' : 'offline', '');
    };
    if (cloudEmpty && !isEmpty(local)) { go('push'); hooks.toast('☁️ Dados deste aparelho enviados para a nuvem'); return; }
    if (cloudEmpty || isEmpty(local) || sameUser) { go('apply'); return; }
    hooks.askFirstSync({ cloud: counts(cloud), local: counts(local) }, choice => go(choice === 'local' ? 'push' : 'apply'));
  }

  function start() {
    stop(true);
    S.first = {}; S.live = false;
    Object.keys(remote).forEach(k => delete remote[k]); Object.keys(known).forEach(k => delete known[k]);
    setStatus('connecting', '');
    unsubs = COLS.map(col => FB.onSnapshot(FB.collection(fs, 'households', HOUSE, col), { includeMetadataChanges: true },
      snap => onSnap(col, snap),
      err => setStatus('error', err.code === 'permission-denied' ? 'Sem permissão no Firestore — confira as regras de acesso.' : (err.code || err.message))));
  }
  function stop(silent) {
    unsubs.forEach(u => { try { u(); } catch (e) { /* ok */ } }); unsubs = [];
    S.live = false; clearTimeout(pushTimer); pushTimer = null;
    if (!silent) setStatus('off', '');
  }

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
        if (u) start(); else stop();
        emit();
      });
      window.addEventListener('online', () => { if (S.live) setStatus(pending ? 'syncing' : 'synced'); });
      window.addEventListener('offline', () => { if (S.live) setStatus('offline'); });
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
      if (!S.available) throw new Error('Sincronização indisponível neste aparelho.');
      try { await FB.signInWithEmailAndPassword(auth, String(email).trim(), pass); }
      catch (e) { throw new Error(MSG[e.code] || ('Não foi possível entrar (' + (e.code || e.message) + ').')); }
    },
    async signOut() { if (auth) await FB.signOut(auth); try { localStorage.removeItem(SYNCED_KEY); } catch (e) { /* ok */ } },
    async resetPassword(email) {
      try { await FB.sendPasswordResetEmail(auth, String(email).trim()); }
      catch (e) { throw new Error(MSG[e.code] || ('Não foi possível enviar (' + (e.code || e.message) + ').')); }
    },
    flush() { if (pushTimer) { clearTimeout(pushTimer); push(); } }
  };
  init();
})();
