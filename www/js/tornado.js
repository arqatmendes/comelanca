/* Tornado: papéis (Governança) ou frutas e legumes (Comelança) girando num funil */
(function () {
  let running = null;
  function play(opts) {
    opts = opts || {};
    if (running) return running; // uma de cada vez
    const food = opts.kind === 'food';
    const mod = food ? 'Comelança' : 'Governança'; // nome do módulo embaixo do tornado
    running = new Promise(resolve => {
      const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      const ov = document.createElement('div');
      ov.className = 'g-tornado' + (food ? ' food' : '') + (opts.splash ? ' splash' : '');
      ov.setAttribute('aria-hidden', 'true');
      const rings = Array.from({ length: 9 }, (_, i) => { const y = 40 + i * 30, rx = 150 - i * 14, ry = 16 - i * 0.9; return `<ellipse class="ring" style="--d:${(i * 0.07).toFixed(2)}s" cx="200" cy="${y}" rx="${rx}" ry="${ry}"/>`; }).join('');
      ov.innerHTML = `<div class="g-tor-stage"><svg class="g-funnel" viewBox="0 0 400 330">${rings}</svg><div class="g-papers"></div>
        ${opts.splash ? `<div class="g-splash-word"><b>LEMBRANÇA</b><small>${mod}</small></div>` : `<div class="g-splash-word g-tor-word"><b>${mod}</b></div>`}</div>`;
      document.body.appendChild(ov);
      const box = ov.querySelector('.g-papers');
      const art = (window.ART && window.ART.produce) || [];
      const colors = ['#ffffff', '#FFE4E4', '#FFF4D6', '#DDF5F1', '#ffffff', '#F1F5F9'];
      const N = reduce ? 0 : (food ? 16 : 14);
      const half = food ? 21 : 14, halfH = food ? 21 : 18;
      const order = art.map((_, i) => i).sort(() => Math.random() - 0.5);
      const items = Array.from({ length: N }, (_, i) => {
        const el = document.createElement('i');
        if (food && art.length) { el.className = 'g-food'; el.innerHTML = art[order[i % order.length]]; }
        else { el.className = 'g-paper'; el.style.background = colors[i % colors.length]; }
        box.appendChild(el);
        return { el, phase: Math.random() * Math.PI * 2, rise: 0.15 + Math.random() * 0.85, speed: 5 + Math.random() * 3, delay: Math.random() * 0.25, spin: food ? (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.5) : 1 };
      });
      Array.from({ length: reduce ? 0 : 6 }, () => { const s = document.createElement('i'); s.className = 'g-spark'; s.textContent = food ? '✿' : '✦'; s.style.left = (10 + Math.random() * 80) + '%'; s.style.top = (8 + Math.random() * 70) + '%'; s.style.animationDelay = (Math.random() * 0.8).toFixed(2) + 's'; box.appendChild(s); });
      const dur = reduce ? 500 : (opts.duration || 1700);
      const t0 = performance.now();
      const W = () => box.clientWidth || 300, H = () => box.clientHeight || 300;
      function frame(now) {
        const t = Math.min(1, (now - t0) / dur);
        const w = W(), h = H();
        items.forEach(p => {
          const k = Math.max(0, Math.min(1, (t - p.delay) / (1 - p.delay)));
          const y = Math.min(1, p.rise * 0.4 + k * 0.9);         // 0 = base do funil, 1 = topo
          const r = (0.06 + y * 0.38) * w;                        // funil mais largo em cima
          const a = p.phase + k * p.speed * Math.PI;
          const depth = Math.sin(a);
          const x = w / 2 + Math.cos(a) * r;
          const yy = h * (0.88 - y * 0.78) + depth * r * 0.12;
          const sc = 0.75 + (depth + 1) * 0.25;
          const fade = t > 0.82 ? Math.max(0, 1 - (t - 0.82) / 0.18) : 1;
          p.el.style.transform = `translate(${x - half}px, ${yy - halfH}px) rotate(${(a * 57 * p.spin) % 360}deg) scale(${sc})`;
          p.el.style.zIndex = depth > 0 ? 3 : 1;
          p.el.style.opacity = fade;
        });
        if (t < 1) requestAnimationFrame(frame);
        else { ov.classList.add('out'); setTimeout(() => { ov.remove(); running = null; resolve(); }, 320); }
      }
      requestAnimationFrame(frame);
    });
    return running;
  }
  window.Tornado = { play, get active() { return !!running; } };
})();
