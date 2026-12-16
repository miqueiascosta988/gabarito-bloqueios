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
