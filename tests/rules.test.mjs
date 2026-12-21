// Testes das regras compartilhadas (app + conector) e das alergias. Rodar: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
require('../www/js/rules.js');
require('../www/js/allergy.js');
const R = globalThis.LembrancaRules, A = globalThis.Allergy;

test('isDate só aceita datas reais', () => {
  assert.ok(R.isDate('2026-12-21'));
  assert.ok(R.isDate('2028-02-29'));
  for (const s of ['2026-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '21/12/2026', '', null, '2026-1-5']) assert.ok(!R.isDate(s), s);
});

test('datas: soma, dia da semana, diferença, início da semana (domingo)', () => {
  assert.equal(R.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(R.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(R.dow('2026-12-21'), 1); // segunda
  assert.equal(R.diffDays('2026-12-01', '2026-12-21'), 20);
  assert.equal(R.weekStart('2026-12-23'), '2026-12-20');
});

test('repetição diária, a cada N dias e semanal', () => {
  assert.equal(R.nextDue({ type: 'daily' }, '2026-12-31'), '2027-01-01');
  assert.equal(R.nextDue({ type: 'interval', every: 3 }, '2026-12-30'), '2027-01-02');
  const seg_qui = { type: 'weekly', days: [1, 4] };
  assert.equal(R.nextDue(seg_qui, '2026-12-21'), '2026-12-24');
  assert.equal(R.nextDue(seg_qui, '2026-12-24'), '2026-12-28');
  assert.equal(R.firstDue(seg_qui, '2026-12-21'), '2026-12-21');
  assert.equal(R.firstDue(seg_qui, '2026-12-22'), '2026-12-24');
});

test('repetição mensal no dia 31 cai no último dia dos meses curtos', () => {
  const m = { type: 'monthly', dom: 31 };
  assert.equal(R.nextDue(m, '2026-01-31'), '2026-02-28');
  assert.equal(R.nextDue(m, '2026-02-28'), '2026-03-31');
  assert.equal(R.nextDue(m, '2028-01-31'), '2028-02-29');
  assert.equal(R.nextDue(m, '2026-12-31'), '2027-01-31');
  assert.equal(R.firstDue(m, '2026-02-28'), '2026-02-28');
  assert.equal(R.firstDue({ type: 'monthly', dom: 10 }, '2026-12-21'), '2027-01-10');
});

test('concluir: conta de hoje, ou do prazo se feita adiantada', () => {
  const s = { type: 'weekly', days: [1] };
  assert.equal(R.dueAfterDone(s, '2026-12-14', '2026-12-21'), '2026-12-28'); // atrasada
  assert.equal(R.dueAfterDone(s, '2026-12-28', '2026-12-21'), '2027-01-04'); // adiantada
  assert.equal(R.dueAfterDone({ type: 'interval', every: 7 }, '2026-12-10', '2026-12-21'), '2026-12-28');
});

test('normRepeat corrige valores inválidos', () => {
  assert.deepEqual(R.normRepeat(null, '2026-12-21'), { type: 'none' });
  assert.deepEqual(R.normRepeat({ type: 'weekly', days: [9, 'x'] }, '2026-12-21'), { type: 'weekly', days: [1] });
  assert.deepEqual(R.normRepeat({ type: 'interval', every: 0 }), { type: 'interval', every: 1 });
  assert.deepEqual(R.normRepeat({ type: 'monthly', dom: 40 }), { type: 'monthly', dom: 31 });
});

test('nível de urgência', () => {
  const t = '2026-12-21';
  assert.equal(R.level({ due: '2026-12-20' }, t), 'urgente');
  assert.equal(R.level({ due: t, urgent: true }, t), 'urgente');
  assert.equal(R.level({ due: t }, t), 'hoje');
  assert.equal(R.level({ due: '2026-12-27' }, t), 'semana');
  assert.equal(R.level({ due: '2026-12-28' }, t), 'depois');
  assert.equal(R.level({ due: t, active: false }, t), null);
});

test('clip conta emojis como um caractere', () => {
  assert.equal(R.clip('🪴🪴🪴🪴🪴🪴', 4), '🪴🪴🪴🪴');
});

test('alergias: derivados, plurais e diminutivos', () => {
  const cases = [['Torta de camarões', 'camarão', true], ['Pães de queijo', 'glúten', true], ['Pãozinho', 'glúten', true], ['Macarrões', 'trigo', true],
    ['Pastéis de forno', 'glúten', true], ['Queijinho', 'leite', true], ['Pudins', 'ovo', true], ['Ovinhos de codorna', 'ovo', true], ['Arroz e feijão', 'leite', false],
    ['Salada', 'ovo', false], ['Panelinha', 'glúten', false], ['Pao de queijo', 'leite', true], ['Camarãozinho', 'frutos do mar', true], ['Bananada', 'banana', true],
    ['Massagem', 'glúten', false], ['Cookie', 'glúten', true]];
  for (const [t, a, exp] of cases) assert.equal(!!A.match(t, a), exp, `${t} / ${a}`);
});

test('resumo do lembrete diário', () => {
  const t = '2026-12-21';
  assert.equal(R.digest([{ title: 'A', due: '2026-12-25' }], t), null);
  const d = R.digest([{ title: 'Lixo', icon: '🗑️', due: t }, { title: 'Conta', due: '2026-12-19' }, { title: 'Pausada', due: t, active: false }], t);
  assert.equal(d.title, '2 tarefas para hoje · 1 urgente');
  assert.equal(d.body, 'Conta · 🗑️ Lixo');
});
