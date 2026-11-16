import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pendencias, mensagemPessoa } from '../src/semclass.js';
const L = [
  ['', '🔴 ATUAIS — em curso hoje, tratar (3)'],
  ['6a021966d0203c1f6bdaa269','FY1401','FY','2026-05-11','2028-03-30','690','UNIDADE SEM MOBÍLIA','allan.lustosa@360suites.com.br','','','OK'],
  ['6a8dd8fb24f60fecfe4c24cb','HT1005','HT','2026-08-19','2027-12-30','499','CÍCERO','vitor@360suites.com.br','','','Sem regra – conferir'],
  ['69a872f73a0c20ffc3ae665d','MC630','MC','2026-10-31','2028-02-04','462','','isabelle.bacco@360suites.com.br','','','Preencher – sem nota e sem motivo'],
  ['6af781ba7a3458c53dd421d9','KB1609','KB','2026-11-13','2026-11-21','9','x','Token','','','Sem regra – conferir'],
];
test('só a aba Sem classificação; vitor nunca recebe mensagem privada', () => {
  const p = pendencias(L, ['vitor@360suites.com.br']);
  assert.deepEqual(p.map(x => [x.un, x.humano]), [['FY1401', true], ['HT1005', false], ['MC630', true], ['KB1609', false]]);
  assert.equal(p[0].problema, 'nota sem palavra-chave de nenhum motivo');
  assert.match(mensagemPessoa([p[2]]), /MC630\* · 31\/10\/26–04\/02\/28 · nota: "—" → _sem motivo e sem regra para a nota_/);
});
