import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pendencias, mensagemPessoa } from '../src/semclass.js';
const H = ['Block ID','Unidade','Listing ativo','Início','Última noite','Nota (Guesty)','Motivo atual (EN)','Status','Criado por'];
const I = Object.fromEntries(H.map((h, i) => [h, i]));
test('pendências por pessoa e por sistema', () => {
  const L = [
    ['a','HT1','Sim','2026-11-16','2026-11-18','','','Preencher – sem nota e sem motivo','bruna@360suites.com.br'],
    ['b','HT2','Sim','2026-11-16','2026-11-18','DISTRATO','Offboarded','OK','julia@360suites.com.br'],
    ['c','HT3','Sim','2026-11-16','2026-11-18','xpto','Other','Sem regra – conferir','Token'],
    ['d','HT4','Não','2026-11-16','2026-11-18','','','Preencher – sem nota e sem motivo','x@360suites.com.br'],
  ];
  const p = pendencias(L, I, '2026-11-16');
  assert.deepEqual(p.map(x => [x.un, x.humano]), [['HT1', true], ['HT3', false]]);
  assert.match(mensagemPessoa([p[0]]), /HT1\* · 16\/11\/26–18\/11\/26/);
});
