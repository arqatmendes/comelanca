// Gera os PNGs do ícone do Lembrança a partir de www/icons/lembranca.svg
// Uso: node tools/make_icons.js   (precisa do Playwright com Chromium)
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const svg = fs.readFileSync(path.join(ROOT, 'www/icons/lembranca.svg'), 'utf8');
const jobs = [
  ...[['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]].map(([d, s]) => ({ out: `android/res/drawable-${d}/ic_launcher.png`, size: s, svg, pad: 0.04 })),
  { out: 'www/icons/icon-192.png', size: 192, svg, pad: 0.04 },
  { out: 'www/icons/icon-512.png', size: 512, svg, pad: 0.04 },
  { out: 'www/icons/maskable-512.png', size: 512, svg: 'FULL', pad: 0 },
  { out: 'www/icons/apple-touch-icon.png', size: 180, svg: 'FULL', pad: 0 }
];

function fullBleed() {
  // fundo azul em tela cheia + desenho reduzido a 80% no centro
  const inner = svg.replace(/^[\s\S]*?<rect[^>]*fill="url\(#bg\)"\/>/, '').replace(/<\/svg>\s*$/, '');
  const defs = svg.match(/<defs>[\s\S]*?<\/defs>/)[0];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${defs}<rect width="100" height="100" fill="url(#bg)"/><g transform="translate(10 10) scale(.8)">${inner}</g></svg>`;
}

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const j of jobs) {
    const s = j.svg === 'FULL' ? fullBleed() : j.svg;
    const padPx = Math.round(j.size * j.pad);
    await p.setViewportSize({ width: j.size, height: j.size });
    await p.setContent(`<html><body style="margin:0;background:transparent"><div style="padding:${padPx}px;width:${j.size}px;height:${j.size}px;box-sizing:border-box">${s}</div><style>svg{width:100%;height:100%;display:block}</style></body></html>`);
    fs.mkdirSync(path.dirname(path.join(ROOT, j.out)), { recursive: true });
    await p.screenshot({ path: path.join(ROOT, j.out), omitBackground: true });
    console.log('ok', j.out);
  }
  await b.close();
})();
