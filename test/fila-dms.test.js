import test from 'node:test';
import assert from 'node:assert/strict';
import { emailCompleto, linhasFila, CAB_FILA } from '../src/fila-dms.js';
test('e-mail sem domínio ganha @360suites.com.br', () => {
  assert.equal(emailCompleto('daiana.moroni'), 'daiana.moroni@360suites.com.br');
  assert.equal(emailCompleto(' Julia.Assis@360suites.com.br '), 'julia.assis@360suites.com.br');
  assert.equal(emailCompleto(''), '');
});
test('uma linha por pessoa, status Pendente, 9 colunas na ordem do cabeçalho', () => {
  const l = linhasFila([
    { email: 'beatriz.santana', tipo: '1º aviso', uns: ['CZ604'], ids: ['a'], texto: 'T1' },
    { email: 'beatriz.santana@360suites.com.br', tipo: '2º aviso', uns: ['CZ605'], ids: ['b'], texto: 'T2' },
    { email: 'julia.assis', tipo: '1º aviso', uns: ['PH205'], ids: ['c'], texto: 'T3' }], '11/12/2026 10:05');
  assert.equal(CAB_FILA.length, 9); assert.equal(l.length, 2);
  assert.deepEqual(l[0], ['11/12/2026 10:05', 'beatriz.santana@360suites.com.br', '1º aviso + 2º aviso', 'CZ604, CZ605', 'a, b', 'T1\n\nT2', 'Pendente', '', '']);
  assert.equal(l[1][1], 'julia.assis@360suites.com.br');
});
