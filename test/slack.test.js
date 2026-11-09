import test from 'node:test';
import assert from 'node:assert/strict';
import { comparaAba, montaMensagem } from '../src/slack.js';

const L = (id, o = {}) => { const r = Array(16).fill(''); Object.assign(r, { 0: id, 1: 'RM216', 10: 'OK', 11: 'Futuro' }, o); return r; };

test('detecta novo e alterado, ignora Situação temporal', () => {
  const base = comparaAba([L('a'), L('b')], {}).atual;
  const c = comparaAba([L('a', { 11: 'Em curso' }), L('b', { 10: 'Divergente' }), L('c', { 13: 'MOTIVO DIVERGENTE' })], base);
  assert.deepEqual([c.ativos, c.novos, c.alterados, c.alertas], [3, 1, 1, 1]);
});

test('mensagem marca o grupo e linka a aba', () => {
  const t = montaMensagem({ grupo: 'S0123ABC', aba: 'Manutenção', urlAba: 'U#gid=1', urlPlanilha: 'U', ativos: 67, novos: 3, alterados: 0, alertas: 2 });
  assert.match(t, /^Olá, <!subteam\^S0123ABC>! Houve uma atualização/);
  assert.match(t, /\*<U#gid=1\|Manutenção>\* \(67 ativos · 3 novos · 2 com alerta\)!/);
});
