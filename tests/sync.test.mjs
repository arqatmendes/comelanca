// Sincronização: ordem estável e campos de outras versões preservados. Rodar: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FB = {}; // sem Firebase: só as funções de conversão
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.document = { addEventListener() {}, createElement: () => ({}), head: { appendChild() {} } };
globalThis.addEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
require('../www/js/rules.js');
require('../www/js/governanca.js');
require('../www/js/sync.js');
const { entitiesOf, dbFromEntities, stable } = globalThis.Sync._internals;
const base = () => ({ children: [], dishes: [], plan: {}, school: {}, schoolCfg: null, meta: {}, shopping: [],
  gov: { people: {}, tasks: [], done: [], lists: [{ id: 'L1', name: 'Mercado', icon: '🛒', taskId: '' }],
    items: ['a', 'b', 'c', 'd'].map((n, i) => ({ id: 'i' + n, list: 'L1', name: n, qty: '', done: false, _o: i })) } });

test('excluir um item não muda (nem regrava) os outros', () => {
  const db = base(); const before = entitiesOf(db);
  db.gov.items.splice(0, 1);
  const after = entitiesOf(db);
  for (const id of ['ib', 'ic', 'id']) assert.equal(stable(after['lists/' + id]), stable(before['lists/' + id]), id);
});
test('item novo vai para o fim sem renumerar os demais', () => {
  const db = base(); db.gov.items.push({ id: 'ie', list: 'L1', name: 'e', qty: '', done: false });
  const m = entitiesOf(db);
  assert.equal(m['lists/ie']._o, 4); assert.equal(m['lists/ia']._o, 0);
});
test('ida e volta: listas e itens separados, ordem mantida, sem o campo kind', () => {
  const db = base(); const back = dbFromEntities(entitiesOf(db), db);
  assert.deepEqual(back.gov.items.map(x => x.name), ['a', 'b', 'c', 'd']);
  assert.equal(back.gov.lists[0].kind, undefined); assert.equal(back.gov.items[0]._o, 0);
});
test('campo “shop” gravado por versões antigas é mantido (sem briga entre versões)', () => {
  const g = globalThis.Gov.normalize({ tasks: [{ id: 't1', title: 'Compras', shop: false, _o: 3, futuro: 'x' }] });
  assert.equal(g.tasks[0].shop, false); assert.equal(g.tasks[0]._o, 3); assert.equal(g.tasks[0].futuro, 'x');
  const again = globalThis.Gov.normalize(JSON.parse(JSON.stringify(g)));
  assert.equal(stable(again.tasks[0]), stable(g.tasks[0]));
});
