import test from 'node:test';
import assert from 'node:assert/strict';
import { planejaRevisao } from '../src/aplicar-revisao.js';

const L = (id, mot, nota, dec, apl = '') => ['d', id, 'U' + id, '', '', '', 'nota antiga', 'Other', '', mot, nota, '', '', '', '', '', '', dec, '', apl];
test('aplicar revisão: só OK sem "Aplicado em"; (manter) mantém a nota; motivo proibido é pulado', () => {
  const base = { a: { lid: 'L1', ini: '2026-12-02', fim: '2026-12-02', nota: 'LIMPEZA' }, b: { lid: 'L2', ini: '2026-12-01', fim: '2026-12-02', nota: 'x' },
    c: { lid: 'L3', ini: '2026-12-01', fim: '2026-12-01', nota: 'y' }, d: { lid: 'L4', ini: '2026-12-01', fim: '2026-12-01', nota: 'z' } };
  const { plano, pulados } = planejaRevisao([
    L('a', 'Cleaning', '(manter) LIMPEZA', 'OK'),
    L('b', 'Offboarding', 'DISTRATO X', 'OK'),
    L('c', 'Migrated unit block', 'N', 'OK'),
    L('d', 'Other', 'N', 'IGNORAR'),
    L('a', 'Other', 'N', 'OK', 'já aplicado'),
    L('zz', 'Other', 'N', 'OK'),
  ], base);
  assert.deepEqual(plano.map(p => [p.id, p.mot, p.nota, p.linha]), [['a', 'Cleaning', 'LIMPEZA', 4], ['b', 'Offboarded', 'DISTRATO X', 5]]);
  assert.deepEqual(pulados.map(p => p.id), ['c', 'zz']);
});
