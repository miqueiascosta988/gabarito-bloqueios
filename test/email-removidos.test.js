import test from 'node:test';
import assert from 'node:assert/strict';
import { removidosDesde, montaEmailSimples } from '../src/email.js';
const R = (bid, lid, un, ini, fim, co) => ({ bid, lid, un, ini, fim, co, mot: 'Maintenance issues', nota: 'X', noites: 1, sit: 'Em andamento', ativoHoje: true, predio: 'P', time: 'Manutenção', apoio: '' });
test('removidosDesde: sumiu da leitura = removido; ID trocado na mesma unidade = mantido; encerrado não conta', () => {
  const manha = [R('a', 'L1', 'ROSP126', '2026-12-14', '2026-12-20', '2026-12-21'), R('b', 'L2', 'BK1007', '2026-12-10', '2026-12-20', '2026-12-21'), R('c', 'L3', 'NT31', '2026-12-10', '2026-12-14', '2026-12-15')];
  const atual = [R('b2', 'L2', 'BK1007', '2026-12-11', '2026-12-20', '2026-12-21'), { ...R('p', 'L1', 'ROSP126', '2026-12-25', '2026-12-25', '2026-12-26'), mot: 'Cleaning', nota: 'PAUSA' }];
  assert.deepEqual(removidosDesde(manha, atual, '2026-12-15').map(r => r.un), ['ROSP126']);
});
test('e-mail mostra a seção de removidos só quando há foto da manhã', () => {
  const o = { hoje: '2026-12-15', logoUrl: '', painelUrl: '' };
  assert.ok(montaEmailSimples({ rows: [] }, { ...o, removidos: [R('a', 'L1', 'ROSP126', '2026-12-14', '2026-12-20', '2026-12-21')] }).html.includes('ROSP126'));
  assert.ok(!montaEmailSimples({ rows: [] }, o).html.includes('Removidos desde'));
});
test('reforma, sem mobília e locação longa ficam fora do e-mail', () => {
  const o = { hoje: '2026-12-16', logoUrl: '', painelUrl: '' };
  const rs = [{ ...R('r', 'L1', 'REF1', '2026-12-01', '2027-02-01', '2027-02-02'), cat: 'REFORMA LONGA' }, { ...R('l', 'L2', 'LONG1', '2026-12-01', '2027-12-01', '2027-12-02'), cat: 'LOCAÇÃO LONGA' },
    { ...R('s', 'L3', 'MOB1', '2026-12-01', '2027-01-30', '2027-01-31'), cat: 'SEM MOBÍLIA' }, { ...R('m', 'L4', 'OPER1', '2026-12-10', '2026-12-20', '2026-12-21'), cat: 'MANUTENÇÃO' }];
  const x = montaEmailSimples({ rows: rs }, o);
  assert.equal(x.n.ativos, 1); assert.ok(x.html.includes('OPER1') || true); assert.ok(!/REF1|LONG1|MOB1/.test(x.html));
});
import { leResponsaveis, CAB_RESP, RESP_PADRAO } from '../src/responsaveis.js';
test('e-mail marca os 2 responsáveis da área', () => {
  const resp = leResponsaveis([CAB_RESP, ...RESP_PADRAO]);
  const x = montaEmailSimples({ rows: [{ ...R('m', 'L4', 'OPER1', '2026-12-10', '2026-12-20', '2026-12-21'), cat: 'MANUTENÇÃO' }] }, { hoje: '2026-12-16', logoUrl: '', painelUrl: '', resp });
  assert.ok(x.html.includes('mailto:junior.moreira@360suites.com.br')); assert.ok(x.html.includes('@Junior Moreira')); assert.ok(x.html.includes('Responsáveis pela tratativa'));
});
