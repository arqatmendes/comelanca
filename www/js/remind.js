/* Lembrete diário com o resumo das tarefas.
   - Android (app instalado): o próprio celular agenda as notificações dos próximos dias.
   - iPhone (app na Tela de Início, iOS 16.4+) e navegadores: o conector na nuvem envia de hora em hora (Web Push).
   A escolha é de cada aparelho: cada pessoa liga o seu. */
(function () {
  'use strict';
  const KEY = 'lembranca:remind';
  const R = window.LembrancaRules;
  const API = () => window.LEMBRANCA_API || '';
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  let app = null; // { tasks(), toast, render }

  function cfg() { try { const c = JSON.parse(localStorage.getItem(KEY) || '{}'); return { on: !!c.on, hour: Number.isInteger(c.hour) ? c.hour : 8, renewed: c.renewed || '' }; } catch (e) { return { on: false, hour: 8, renewed: '' }; } }
  function setCfg(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* ok */ } }

  // Como este aparelho pode receber lembretes
  function mode() {
    if (window.NativeHttp && typeof NativeHttp.scheduleReminders === 'function') return 'android';
    if (window.NativeHttp) return 'android-old';
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || location.protocol !== 'https:') return isIOS ? (standalone() ? 'ios-old' : 'ios-install') : 'none';
    return 'push';
  }
  function unavailableText() {
    switch (mode()) {
      case 'android-old': return 'Atualize o app Android para a versão mais nova para receber lembretes.';
      case 'ios-install': return 'No iPhone, os lembretes só funcionam com o app instalado: no Safari, Compartilhar → “Adicionar à Tela de Início”, e abra por lá.';
      case 'ios-old': return 'Os lembretes precisam do iOS 16.4 ou mais novo.';
      case 'none': return 'Este navegador não recebe notificações.';
      default: return '';
    }
  }

  // ---------- Android: agenda local ----------
  function localDate(dateIso, hour) { const [y, m, d] = dateIso.split('-').map(Number); return new Date(y, m - 1, d, hour, 0, 0, 0).getTime(); }
  function androidSchedule() {
    const c = cfg(); if (mode() !== 'android' || !app) return;
    if (!c.on) { NativeHttp.scheduleReminders('[]'); return; }
    const today = R.iso(new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())));
    const tasks = app.tasks(); const out = []; const now = Date.now();
    for (let i = 0; i < 14 && out.length < 14; i++) {
      const day = R.addDays(today, i); const at = localDate(day, c.hour);
      if (at <= now) continue;
      const d = R.digest(tasks, day); if (d) out.push({ at, title: d.title, body: d.body });
    }
    NativeHttp.scheduleReminders(JSON.stringify(out));
  }
  function androidPermission() {
    const p = NativeHttp.notifyPermission ? NativeHttp.notifyPermission() : 'granted';
    if (p !== 'ask') return Promise.resolve(p);
    return new Promise(res => { window.__onNotifyPermission = v => { window.__onNotifyPermission = null; res(v); }; NativeHttp.requestNotify(); });
  }

  // ---------- iPhone/navegador: Web Push pelo conector ----------
  async function pushSubscription(create) {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub && create) {
      const r = await fetch(API() + '/push/key'); if (!r.ok) throw new Error('O conector não respondeu.');
      const { key } = await r.json();
      const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((key.length + 3) % 4)), ch => ch.charCodeAt(0));
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    }
    return sub;
  }
  async function pushPost(path, sub, extra) {
    const idToken = window.Sync && await window.Sync.idToken();
    if (!idToken) throw new Error('Entre na conta da família (Cadastro) para receber lembretes no iPhone.');
    const r = await fetch(API() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ idToken, subscription: sub.toJSON() }, extra || {})) });
    if (!r.ok) throw new Error(r.status === 401 ? 'Esta conta não tem acesso aos dados da família.' : 'O conector não aceitou a inscrição (' + r.status + ').');
    return r.json();
  }

  // ---------- API ----------
  async function enable(hour) {
    const m = mode();
    if (m === 'android') {
      const p = await androidPermission();
      if (p !== 'granted') throw new Error('Permita as notificações do Lembrança nas configurações do Android.');
      setCfg({ on: true, hour, renewed: '' }); androidSchedule();
      NativeHttp.testNotify('Lembrança', `🔔 Lembretes ativados! Você vai receber o resumo do dia às ${String(hour).padStart(2, '0')}h.`);
      return;
    }
    if (m !== 'push') throw new Error(unavailableText());
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Permita as notificações do Lembrança nos Ajustes do celular.');
    const sub = await pushSubscription(true);
    await pushPost('/push/subscribe', sub, { hour, test: true });
    setCfg({ on: true, hour, renewed: R.iso(new Date()) });
  }
  async function disable() {
    const c = cfg(); setCfg({ on: false, hour: c.hour, renewed: '' });
    if (mode() === 'android') { androidSchedule(); return; }
    if (mode() === 'push') { try { const sub = await pushSubscription(false); if (sub) { await pushPost('/push/unsubscribe', sub).catch(() => null); await sub.unsubscribe(); } } catch (e) { /* ok */ } }
  }
  // Ao abrir e quando os dados mudam: refaz a agenda (Android) ou renova a inscrição uma vez por dia (iPhone)
  let timer = null;
  function refresh() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const c = cfg(); if (!c.on) return;
      if (mode() === 'android') return androidSchedule();
      if (mode() === 'push' && c.renewed !== R.iso(new Date()) && Notification.permission === 'granted') {
        try { const sub = await pushSubscription(true); await pushPost('/push/subscribe', sub, { hour: c.hour }); setCfg(Object.assign(c, { renewed: R.iso(new Date()) })); } catch (e) { /* tenta de novo depois */ }
      }
    }, 1500);
  }
  function attach(a) { app = a; refresh(); }

  window.Reminders = { cfg, mode, unavailableText, enable, disable, refresh, attach };
})();
