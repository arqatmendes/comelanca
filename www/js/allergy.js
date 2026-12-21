/* Alergias: reconhece derivados (ex.: alergia a "leite" também pega queijo, iogurte, requeijão) */
(function () {
  'use strict';
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  // família → termos que indicam a presença do alergênico
  const FAMILIES = {
    leite: ['leite', 'queijo', 'iogurte', 'requeijao', 'manteiga', 'creme de leite', 'leite condensado', 'nata', 'ricota', 'mussarela', 'mucarela', 'parmesao', 'coalhada', 'whey', 'cream cheese', 'chantilly', 'catupiry', 'pao de queijo', 'chipa', 'brigadeiro', 'pudim', 'gratinado', 'gratinada', 'strogonoff', 'estrogonofe', 'mousse', 'x-burguer', 'pizza'],
    ovo: ['ovo', 'omelete', 'maionese', 'merengue', 'suspiro', 'gema', 'clara de ovo', 'quiche', 'crepioca', 'fritada', 'sufle', 'panqueca', 'waffle', 'pudim'],
    gluten: ['trigo', 'farinha de trigo', 'pao', 'macarrao', 'massa', 'bolo', 'biscoito', 'bolacha', 'torrada', 'torradinha', 'pizza', 'esfiha', 'cookie', 'wrap', 'brioche', 'bisnaguinha', 'bisnaga', 'panqueca', 'waffle', 'cevada', 'centeio', 'aveia', 'lasanha', 'nhoque', 'empanado', 'farinha de rosca', 'cuscuz marroquino', 'crepe', 'cereal', 'pastel', 'x-burguer', 'cuca', 'muffin'],
    amendoim: ['amendoim', 'pacoca', 'pe de moleque'],
    soja: ['soja', 'shoyu', 'shoyo', 'tofu', 'edamame', 'missô', 'misso'],
    peixe: ['peixe', 'atum', 'sardinha', 'salmao', 'tilapia', 'bacalhau', 'merluza', 'pescada', 'file de peixe'],
    'frutos do mar': ['frutos do mar', 'camarao', 'lula', 'polvo', 'siri', 'caranguejo', 'lagosta', 'marisco', 'mexilhao', 'ostra'],
    castanhas: ['castanha', 'nozes', 'noz', 'amendoa', 'avela', 'pistache', 'macadamia'],
    gergelim: ['gergelim', 'tahine', 'tahini']
  };
  const ALIASES = {
    lactose: 'leite', aplv: 'leite', 'proteina do leite': 'leite', 'leite de vaca': 'leite', laticinios: 'leite', laticinio: 'leite',
    ovos: 'ovo', 'clara': 'ovo',
    trigo: 'gluten', 'doenca celiaca': 'gluten', celiaco: 'gluten', celiaca: 'gluten',
    crustaceos: 'frutos do mar', crustaceo: 'frutos do mar', camarao: 'frutos do mar', mariscos: 'frutos do mar',
    oleaginosas: 'castanhas', castanha: 'castanhas', nozes: 'castanhas', 'castanha de caju': 'castanhas', 'castanha do para': 'castanhas',
    peixes: 'peixe', amendoins: 'amendoim'
  };
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Plurais e diminutivos do português (sem acentos): pão → pães/pãozinho, camarão → camarões, bolo → bolinho, pastel → pastéis
  function wordVariants(w) {
    const v = new Set([w, w + 's', w + 'es']);
    if (w.endsWith('ao')) { const r = w.slice(0, -2); ['oes', 'aes', 'aos', 'aozinho', 'aozinhos', 'aozinha', 'oezinhos', 'aezinhos'].forEach(s => v.add(r + s)); }
    if (/[aoe]$/.test(w)) { const r = w.slice(0, -1); ['inho', 'inha', 'inhos', 'inhas'].forEach(s => v.add(r + s)); ['zinho', 'zinha', 'zinhos', 'zinhas'].forEach(s => v.add(w + s)); }
    if (w.endsWith('a')) { v.add(w.slice(0, -1) + 'ada'); v.add(w.slice(0, -1) + 'adas'); } // bananada, goiabada
    if (w.endsWith('l')) { v.add(w.slice(0, -1) + 'is'); v.add(w + 'zinho'); v.add(w + 'zinhos'); }
    if (w.endsWith('m')) { v.add(w.slice(0, -1) + 'ns'); v.add(w.slice(0, -1) + 'nzinho'); }
    if (/[rz]$/.test(w)) { v.add(w + 'zinho'); v.add(w + 'zinhos'); }
    return Array.from(v);
  }
  function termVariants(term) {
    const ws = term.split(' ');
    if (ws.length === 1) return wordVariants(term);
    const out = new Set([term]);
    for (const f of wordVariants(ws[0])) out.add([f].concat(ws.slice(1)).join(' '));
    const last = ws.length - 1;
    for (const l of wordVariants(ws[last])) out.add(ws.slice(0, last).concat(l).join(' '));
    return Array.from(out);
  }
  const cache = new Map();
  function has(text, term) {
    let re = cache.get(term);
    if (!re) {
      const alts = termVariants(term).sort((a, b) => b.length - a.length).map(reEsc).join('|');
      re = new RegExp('(^|[^a-z])(?:' + alts + ')(?=[^a-z]|$)');
      cache.set(term, re);
    }
    return re.test(text);
  }

  function termsFor(allergy) {
    const a = norm(allergy); if (!a) return [];
    const fam = FAMILIES[a] ? a : ALIASES[a];
    return fam ? Array.from(new Set([a].concat(FAMILIES[fam]))) : [a];
  }
  // Retorna o termo encontrado no texto (ou null)
  function match(text, allergy) {
    const t = norm(text);
    for (const term of termsFor(allergy)) if (has(t, norm(term))) return term;
    return null;
  }
  window.Allergy = { match, termsFor, norm };
})();
