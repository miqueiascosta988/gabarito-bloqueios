import test from 'node:test';
import assert from 'node:assert/strict';
import { planejaLiberacoes } from '../src/liberar.js';
const L = (o = {}) => { const r = ['21/12/2026', 'b1', 'L1', 'FY401', '2026-12-15', '2026-12-23', '2026-12-21', 'Maintenance', 'FECHADURA', 'Fechadura', 'ALTA', 'x', 'Pendente', '']; Object.entries(o).forEach(([k, v]) => r[k] = v); return r; };
test('só ALTA, do dia, pendente, ativo e fora da Vabimob', () => {
  const { plano, pulados } = planejaLiberacoes([L(), L({ 10: 'MÉDIA' }), L({ 0: '20/12/2026' }), L({ 3: 'SI101' }), L({ 12: 'Aplicado' }), L({ 5: '2026-12-21' })], '2026-12-21');
  assert.deepEqual(plano.map(p => [p.un, p.de, p.fim]), [['FY401', '2026-12-22', '2026-12-23']]);
  assert.equal(pulados.length, 3);
});
