import test from 'node:test';
import assert from 'node:assert/strict';
import { decideRegra, prioridade, montaMensagem } from '../src/gov.js';

test('regra: nota suja vence o tipo; tipo decide; resto é dúvida', () => {
  assert.equal(decideRegra('Distrato', 'distrato + vazamento no banheiro').repasse, true);
  assert.equal(decideRegra('Manutenção', 'troca da fechadura').repasse, true);
  assert.equal(decideRegra('Venda', 'Unidade vendida').repasse, false);
  assert.equal(decideRegra('', 'bloqueio a pedido do comercial'), null);
});

test('prioridade pelo próximo check-in', () => {
  assert.equal(prioridade('2026-11-11', '2026-11-11'), 0);
  assert.equal(prioridade('2026-11-11', '2026-11-12'), 1);
  assert.equal(prioridade('2026-11-11', '2026-11-20'), 2);
  assert.equal(prioridade('2026-11-11', ''), 3);
});

test('mensagem agrupa por prioridade e mostra retirados', () => {
  const t = montaMensagem({ grupo: 'S0B45L13KDG', hoje: '2026-11-10', turno: 'manhã', urlPlanilha: 'U', itens: [
    { un: 'RM216', checkout: '2026-11-11', proximo: '2026-11-11', conf: 'HM1', nota: 'Vazamento', p: 0, novo: true },
    { un: 'HT1501', checkout: '2026-11-10', nota: 'Pintura', p: 3, retirado: true }] });
  assert.match(t, /^Olá, <!subteam\^S0B45L13KDG>!/);
  assert.match(t, /URGENTE[\s\S]*RM216\* · libera 11\/11 · próximo check-in 11\/11 \(HM1\)/);
  assert.match(t, /Sem pressa[^\n]*HT1501 :leftwards_arrow_with_hook:/);
  assert.equal(montaMensagem({ itens: [], grupo: 'S', hoje: '2026-11-10', turno: 'x', urlPlanilha: 'U' }), '');
});

test('IA via webhook do Make: aceita objeto ou texto e descarta itens inválidos', async () => {
  const { classificaIA } = await import('../src/ia.js');
  process.env.MAKE_WEBHOOK_IA = 'http://ia.local';
  const orig = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, text: async () => JSON.stringify({ resultado: 'aqui: {"a":{"repasse":true,"motivo":"obra"},"b":{"repasse":"talvez"}}' }) });
  const r = await classificaIA([{ id: 'a', nota: 'x' }, { id: 'b', nota: 'y' }], () => {});
  globalThis.fetch = orig; delete process.env.MAKE_WEBHOOK_IA;
  assert.deepEqual(Object.keys(r), ['a']);
});

test('early checkout e troca pedem repasse; vistoria e condomínio não', async () => {
  const { decideRegra, porUnidade } = await import('../src/gov.js');
  assert.equal(decideRegra('LATE CHECKOUT / EARLY CHECK-IN', 'EARLY CHECKOUT - GY-x').repasse, true);
  assert.equal(decideRegra('TROCA', 'TROCA UH SE106').repasse, true);
  assert.equal(decideRegra('VISTORIA', 'VISTORIA').repasse, false);
  assert.equal(decideRegra('CONDOMÍNIO', 'SEM LIBERAÇÃO NA PORTARIA').repasse, false);
  const u = porUnidade([{ lid: 'L', un: 'MY55', p: 2, checkout: '2026-11-11' }, { lid: 'L', un: 'MY55', p: 0, checkout: '2026-11-10' }]);
  assert.equal(u.length, 1); assert.equal(u[0].p, 0);
});

test('prédios fora do GOV (IP, RC, SI) pela tag ou pelo prefixo', async () => {
  const { foraDoGov } = await import('../src/gov.js');
  const L = ['IP', 'RC', 'SI'];
  assert.equal(foraDoGov('IP34', '', L), true);
  assert.equal(foraDoGov('RC23', 'RC - Sanfran Riachuelo', L), true);
  assert.equal(foraDoGov('SI706', '', L), true);
  assert.equal(foraDoGov('SE1604', 'SE - Sé', L), false);
  assert.equal(foraDoGov('SL617', '', L), false);
  assert.equal(foraDoGov('ROSP 172 - Premium', '', L), false);
});
