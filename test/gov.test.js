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
    { un: 'HT1501', checkout: '2026-11-10', nota: 'Pintura', p: 3, retirado: true, eraAte: '2026-12-30' }] });
  assert.match(t, /^Olá, <!subteam\^S0B45L13KDG>!/);
  assert.match(t, /URGENTE[\s\S]*RM216\* · libera 11\/11 · próximo check-in 11\/11 \(HM1\)/);
  assert.match(t, /Liberou ANTES do previsto[\s\S]*HT1501\* · bloqueio retirado \(era até 30\/12\) · liberou 10\/11 · sem reserva/);
  assert.doesNotMatch(t, /Sem pressa[^\n]*HT1501/);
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

test('bloqueio quebrado ao meio herda nota e criador do anterior encostado', async () => {
  const { herdaDivididos } = await import('../src/guesty.js');
  const g = { get: async () => ({ data: { days: [{ blockRefs: [
    { _id: 'old', type: 'm', startDate: '2026-11-01', endDate: '2026-11-09', note: 'Limpeza pesada', blockReason: 'Cleaning', createdBy: 'vanessa', createdAt: '2026-10-30' },
    { _id: 'x', type: 'm', startDate: '2026-10-01', endDate: '2026-10-05', note: 'outro', createdBy: 'z' }] }] } }) };
  const b = [{ id: 'new', lid: 'L', un: 'LA508', ini: '2026-11-10', fim: '2026-11-12', nota: '', mot: '', por: 'bruna', em: '2026-11-09' }];
  await herdaDivididos(g, b, () => {});
  assert.match(b[0].nota, /^Limpeza pesada \[continuação do bloqueio de 01\/11\]/);
  assert.equal(b[0].por, 'vanessa'); assert.equal(b[0].notaOrig, ''); assert.equal(b[0].herdado, 'old');
});

test('Regras GOV: aba vence regra fixa; late check-out vai no topo à tarde', async () => {
  const { lerRegrasGov, regraDaAba, ehLate, montaMensagem } = await import('../src/gov.js');
  const R = lerRegrasGov([['fechadura', 'Não', '—', '', '', 'Sim'], ['pintura', 'Sim', '2 - Alta'], ['late check', 'Sim', '1 - Máxima'], ['ar condicionado', 'Não', '', '', '', 'Não']]);
  assert.equal(R.length, 3);
  assert.deepEqual(regraDaAba(R, 'Manutenção - troca da fechadura').repasse, false);
  assert.equal(regraDaAba(R, 'Pintura sala').prio, 2);
  assert.equal(regraDaAba(R, 'ar condicionado'), null);
  assert.equal(ehLate('14h LATE CHECK OUT free'), true);
  const itens = [{ un: 'A1', checkout: '2026-11-16', p: 2, nota: 'pintura' }, { un: 'HT910', checkout: '2026-11-16', p: 0, late: true, nota: '14h late check out' }];
  const t = montaMensagem({ itens, grupo: 'G', hoje: '2026-11-16', turno: 'tarde', urlPlanilha: 'u' });
  assert.ok(t.indexOf('LATE CHECK-OUT') < t.indexOf('A1')); assert.match(t, /HT910/);
  assert.doesNotMatch(montaMensagem({ itens, grupo: 'G', hoje: '2026-11-16', turno: 'manhã', urlPlanilha: 'u' }), /LATE CHECK-OUT/);
});

test('prioridade da aba não muda a urgência por data', async () => {
  const { montaMensagem } = await import('../src/gov.js');
  const t = montaMensagem({ itens: [{ un: 'AM201', checkout: '2026-11-16', proximo: '2026-11-18', p: 2, prio: 1, destaque: true, nota: 'SEM EQUIPE' }], grupo: 'G', hoje: '2026-11-16', turno: 'manhã', urlPlanilha: 'u' });
  assert.doesNotMatch(t, /URGENTE/); assert.match(t, /Sem pressa/);
});
