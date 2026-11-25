import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tipoDe, analisa, mensagem } from '../src/manutencao.js';
const H = ['Block ID','Unidade','Listing ativo','Início','Última noite','Nota (Guesty)','Motivo atual (EN)','Status'];
const I = Object.fromEntries(H.map((h, i) => [h, i]));
test('tipo e SLA pela nota', () => {
  assert.equal(tipoDe('Manutenção - Troca da fechadura').sla, 1);
  assert.equal(tipoDe('REFORMA').tipo, 'Reforma/obra');
  assert.equal(tipoDe('pintura sala').sla, 5);
  assert.equal(tipoDe('xyz').tipo, 'Manutenção geral');
});
test('analisa: só manutenção vigente, ordena pelos mais antigos e marca SLA estourado', () => {
  const L = [
    ['a','HT910','Sim','2026-11-16','2026-11-16','Manutenção - Troca da fechadura','Maintenance','OK'],
    ['b','HT1501','Sim','2026-08-19','2027-12-30','REFORMA','Maintenance','OK'],
    ['c','X1','Sim','2026-11-10','2026-11-20','DISTRATO','Offboarded','OK'],
    ['d','X2','Não','2026-11-10','2026-11-20','pintura','Maintenance','OK'],
  ];
  const r = analisa(L, I, '2026-11-16');
  assert.deepEqual(r.map(b => b.un), ['HT1501', 'HT910']);
  assert.equal(r[0].estourado, true); assert.equal(r[0].semPrazo, true); assert.equal(r[1].estourado, false);
});
test('mensagem pede prazo dos novos e lista os antigos', () => {
  const L = [['a','HT910','Sim','2026-11-16','2026-11-18','pintura','Maintenance','OK'], ['b','HT1501','Sim','2026-08-19','2027-12-30','REFORMA','Maintenance','OK']];
  const todos = analisa(L, I, '2026-11-16');
  const t = mensagem({ novos: todos.filter(b => b.un === 'HT910'), todos, grupo: 'SG' });
  assert.match(t, /<!subteam\^SG>/); assert.match(t, /prazo de conclusão/); assert.match(t, /\*Pintura\* · SLA sugerido \*5 dias\*/); assert.match(t, /HT910 \(16\/11\/26 · 3 noites\)/);
  assert.match(t, /HT1501\* · REFORMA · ativo há \*89 dias\*/);
});
test('continuação de bloqueio quebrado não entra como novo', () => {
  const L = [['a','HT1007','Sim','2026-11-15','2026-12-30','Manutenção [continuação do bloqueio de 13/11]','Maintenance','OK']];
  const todos = analisa(L, I, '2026-11-16');
  assert.doesNotMatch(mensagem({ novos: todos, todos, grupo: 'SG' }), /Novos/);
});

test('aguardando proprietário: não conta no SLA e aparece em seção própria', () => {
  const L = [['p','PC106','Sim','2026-10-15','2026-11-26','VAZAMENTO – AGUARDANDO PROPRIETÁRIO (aprovação de orçamento) – SEM DATA','Maintenance','OK']];
  const todos = analisa(L, I, '2026-11-25');
  assert.equal(todos[0].aguardaProp, true); assert.equal(todos[0].estourado, false);
  const t = mensagem({ novos: [], todos, grupo: 'SG' });
  assert.match(t, /Aguardando proprietário[\s\S]*PC106/); assert.doesNotMatch(t, /fora do SLA:\*\n• \*PC106/);
});
