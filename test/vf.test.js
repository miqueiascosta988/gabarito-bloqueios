import test from 'node:test';
import assert from 'node:assert/strict';
import { regrasVF, planejaVF } from '../src/vf.js';

const regras = regrasVF([[1, 'ar condicionado;split', '', 'Manutenção – AC', 'Maintenance', '', 0, 'SIM'], [2, 'pintura', '', 'Obra', 'Maintenance', '', 0, 'Não']]);
const linha = (id, o = {}) => { const r = Array(25).fill(''); Object.assign(r, { 0: id, 2: 'Apto 1', 6: '2026-12-01', 7: '2026-12-03', 8: '2026-12-04', 9: 3, 10: 'troca do split', 17: 'OK' }, o); return r; };

test('só regras com SIM e várias palavras-chave', () => { assert.equal(regras.length, 1); });

test('novo, igual, vínculo por chave BI e reaproveitamento de lacuna', () => {
  const vf = [
    (() => { const r = linha('B1'); Object.assign(r, { 12: 'Manutenção – AC', 13: 'split', 14: 1, 15: 'Maintenance' }); return r; })(),
    [],                                                       // lacuna na linha 3
    (() => { const r = linha(''); r[2] = 'Apto 9'; return r; })(), // linha BI sem ID
  ];
  const gab = [linha('B1'), linha('B2', { 2: 'Apto 9' }), linha('B3', { 2: 'Apto 5' })];
  const r = planejaVF({ gab, vf, regras });
  assert.deepEqual([r.novos, r.atualizados, r.iguais, r.vinculadosBI], [1, 1, 1, 1]);
  assert.ok(r.data.some(d => d.range === 'Bloqueios!A3:P3' && d.values[0][0] === 'B3')); // B3 ocupou a lacuna
  assert.ok(r.data.every(d => !/!Z/.test(d.range)));                                        // nunca toca Z+
});
