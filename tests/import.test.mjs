// Importação de listas de compras (texto colado de outro app ou arquivo). Rodar: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
require('../www/js/rules.js');
const R = globalThis.LembrancaRules;
const P = (t, o) => { const r = R.parseShopText(t, o); return { title: r.title, items: r.items.map(x => x.name + (x.qty ? `{${x.qty}}` : '') + (x.done ? '✓' : '')) }; };

test('formato do “Compartilhar” do próprio app', () => {
  assert.deepEqual(P('🛒 Mercado\n• Leite — 2\n• Pão\n• Ovos (12)'), { title: 'Mercado', items: ['Leite{2}', 'Pão', 'Ovos{12}'] });
});
test('caixas de seleção (Keep, Notas, Markdown) e itens já comprados', () => {
  assert.deepEqual(P('Lista do mercado:\n- [ ] Banana\n- [x] Maçã\n- [ ] 2 kg arroz'), { title: 'Lista do mercado', items: ['Banana', 'Maçã✓', 'arroz{2 kg}'] });
  assert.deepEqual(P('☐ Pilhas AA\n☑ Lâmpada\n1. Sabão em pó x2').items, ['Pilhas AA', 'Lâmpada✓', 'Sabão em pó{2}']);
  assert.deepEqual(P('~~Leite~~\nPão').items, ['Leite✓', 'Pão']);
});
test('■ é marcador, não “comprado”; “7-Up” não perde o número', () => {
  assert.deepEqual(P('■ Arroz\n■ 7-Up\n- 7-Up').items, ['Arroz', '7-Up', '7-Up']);
});
test('vírgula decimal não quebra o item', () => {
  assert.deepEqual(P('Leite 1,5 L').items, ['Leite{1,5 L}']);
  assert.deepEqual(P('Arroz 5kg; Feijão 1,5kg').items, ['Arroz{5kg}', 'Feijão{1,5kg}']);
  assert.deepEqual(P('leite, pão, manteiga; café').items, ['leite', 'pão', 'manteiga', 'café']);
});
test('primeira linha: título numa lista nova, item ao importar para lista existente', () => {
  assert.deepEqual(P('Arroz\n• Feijão\n• Leite', { intoList: true }).items, ['Arroz', 'Feijão', 'Leite']);
  assert.deepEqual(P('Mercado:\nLeite\nPão'), { title: 'Mercado', items: ['Leite', 'Pão'] });
});
test('mensagens copiadas do WhatsApp', () => {
  assert.deepEqual(P('[21/12/26, 10:00] Fernanda: Leite\n[21/12/26, 10:01] Fernanda: Pão').items, ['Leite', 'Pão']);
  assert.deepEqual(P('21/12/2026 10:00 - André: Café').items, ['Café']);
});
test('CSV com cabeçalho, aspas, ; ou , e coluna de comprado', () => {
  assert.deepEqual(P('Produto;Qtd\n"Arroz, tipo 1";2\nFeijão;1', { csv: true }).items, ['Arroz, tipo 1{2}', 'Feijão{1}']);
  assert.deepEqual(P('item,qtd,comprado\n"Ovos",12,sim', { csv: true }).items, ['Ovos{12}✓']);
  assert.deepEqual(P('Arroz;2', { csv: true }).items, ['Arroz{2}']);
});
test('arquivo em UTF-8 ou Windows-1252 (Excel)', () => {
  assert.equal(R.decodeText(Buffer.from('Feijão;2', 'utf8')), 'Feijão;2');
  assert.equal(R.decodeText(Buffer.from('Feij\xe3o;2', 'latin1')), 'Feijão;2');
});
