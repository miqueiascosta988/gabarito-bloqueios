import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pendencias, mensagemPessoa, sugereMotivo } from '../src/semclass.js';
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
test('sugere o motivo pela nota', () => {
  assert.equal(sugereMotivo('UNIDADE SEM MOBÍLIA - SOMENTE LOCAÇÃO'), 'Não vender');
  assert.equal(sugereMotivo('Possível realocalão do RM106'), 'Outro');
  assert.equal(sugereMotivo('Manutenção - troca da fechadura'), 'Problemas de manutenção');
  assert.equal(sugereMotivo('DISTRATO'), 'Saída');
  assert.equal(sugereMotivo('EMERGENCIA - CORTE DE LUZ'), 'Fora de serviço');
  assert.equal(sugereMotivo(''), null);
  assert.match(mensagemPessoa([{ un: 'X', ini: '2026-11-16', fim: '2026-11-18', nota: 'SEM MÓVEIS', problema: 'p' }], true), /Lembrete semanal[\s\S]*Sugestão: motivo \*Não vender\*/);
});
test('venda é Não vender; fotos é Integração; check-in sujo é Limpeza', () => {
  assert.equal(sugereMotivo('UNIDADE VENDIDA'), 'Não vender');
  assert.equal(sugereMotivo('Venda concluída'), 'Não vender');
  assert.equal(sugereMotivo('COMERCIAL - FOTOS'), 'Integração');
  assert.equal(sugereMotivo('Check-in sujo'), 'Limpeza');
  assert.equal(sugereMotivo('DISTRATO'), 'Saída');
});
test('limpeza vence troca/mensalista; geladeira é manutenção', () => {
  assert.equal(sugereMotivo('LIMPEZA - TROCA DE QUARTO'), 'Limpeza');
  assert.equal(sugereMotivo('Limpeza pos saida de mensalista'), 'Limpeza');
  assert.equal(sugereMotivo('SEM EQUIPE PARA LIMPAR ESSA UNIDADE'), 'Limpeza');
  assert.equal(sugereMotivo('FALTA DE PRESTADOR'), 'Limpeza');
  assert.equal(sugereMotivo('Repasse - Geladeira'), 'Problemas de manutenção');
  assert.equal(sugereMotivo('14H - LATE CHECK OUT FREE'), 'Outro');
  assert.equal(sugereMotivo('TROCA RM404'), 'Outro');
  assert.equal(sugereMotivo('Saida mensalista'), 'Limpeza');
});
