import test from 'node:test';
import assert from 'node:assert/strict';
import { converteOficial, notaAmbigua, notaPadrao } from '../src/regras-oficial.js';
import { pendenciasAmbiguas, mensagemPessoa } from '../src/semclass.js';
import { lerRegras, classifica } from '../src/gabarito.js';

const CAB = ['Prioridade', 'Palavra-chave', 'Exceções (separe por ;)', 'Categoria', 'Motivo Guesty (EN)', 'Motivo (PT)', 'Notas Padronizadas', 'Ações (GOV/MAN) ', 'Ativa', 'Mín. noites'];
const OF = [CAB,
  ['1100', 'reforma; obra', '', 'REFORMA LONGA', 'Other', '', 'REFORMA LONGA – <obra> – ATÉ DD/MM', '', 'SIM', '31'],
  ['1101', 'reforma', '', 'REFORMA', 'Maintenance', '', 'MANUTENÇÃO – REFORMA – ATÉ DD/MM', 'x', 'SIM', ''],
  ['912', 'geladeira', '', 'MANUTENÇÃO', 'Maintenance', '', 'AMBÍGUA: MANUTENÇÃO – GELADEIRA – ATÉ DD/MM | LIMPEZA – GELADEIRA – ATÉ DD/MM', '', 'SIM', ''],
  ['505', 'prop.', '', 'PROPRIETÁRIO', 'Owner block', '', 'DESATIVADA', '', 'NÃO', ''],
  ['', '', '', '', '', '', '', '', '', '']];

test('converte a oficial para o layout da mãe (A–I) e separa as ambíguas', () => {
  const c = converteOficial(OF);
  assert.equal(c.mae.length, 4);
  assert.deepEqual(c.mae.map(r => r[0]), [505, 912, 1100, 1101]);
  assert.equal(c.mae.find(r => r[0] === 912)[7], 'NÃO');          // ambígua não classifica
  assert.equal(c.mae.find(r => r[0] === 1100)[6], '31');
  assert.equal(c.ativas, 2);
  assert.deepEqual(c.ambiguas[0].opcoes, ['MANUTENÇÃO – GELADEIRA – ATÉ DD/MM', 'LIMPEZA – GELADEIRA – ATÉ DD/MM']);
});

test('reforma: 31 noites ou mais é Other; menos é Maintenance', () => {
  const regras = lerRegras(converteOficial(OF).mae);
  assert.equal(classifica(regras, 'REFORMA do banheiro', 40).mot, 'Other');
  assert.equal(classifica(regras, 'reforma rápida', 5).mot, 'Maintenance');
});

test('nota ambígua só é cobrada se não estiver no padrão', () => {
  const { ambiguas } = converteOficial(OF);
  assert.ok(notaAmbigua('geladeira não gela', ambiguas));
  assert.equal(notaAmbigua('MANUTENÇÃO – GELADEIRA – ATÉ 05/12', ambiguas), null);
  assert.ok(notaPadrao('LIMPEZA – GELADEIRA – ATÉ 05/12'));
  assert.equal(notaPadrao('geladeira - verificar'), false);
});

test('pendências ambíguas: só ativas, sem regra, criadas por pessoa; mensagem traz as opções', () => {
  const { ambiguas } = converteOficial(OF);
  const base = [['Block ID', 'Unidade', 'Início', 'Última noite', 'Nota (Guesty)', 'Status', 'Criado por', 'Regra (prioridade)'],
    ['a'.repeat(24), 'HT1', '2026-12-01', '2026-12-05', 'geladeira', 'Sem regra – conferir', 'ana@360suites.com.br', ''],
    ['b'.repeat(24), 'HT2', '2026-11-01', '2026-11-05', 'geladeira', 'Encerrado', 'ana@360suites.com.br', ''],
    ['c'.repeat(24), 'HT3', '2026-12-01', '2026-12-05', 'geladeira vazando', 'OK', 'ana@360suites.com.br', '902'],
    ['d'.repeat(24), 'HT4', '2026-12-01', '2026-12-05', 'geladeira', 'Sem regra – conferir', 'vitor@360suites.com.br', '']];
  const p = pendenciasAmbiguas(base, n => notaAmbigua(n, ambiguas), '2026-12-01', ['vitor@360suites.com.br']);
  assert.deepEqual(p.map(b => b.un), ['HT1', 'HT4']);
  assert.equal(p[1].humano, false);                                // excluído da DM → vai para o canal
  const t = mensagemPessoa([p[0]]);
  assert.match(t, /`MANUTENÇÃO – GELADEIRA – ATÉ DD\/MM` ou `LIMPEZA – GELADEIRA – ATÉ DD\/MM`/);
});

test('a VF lê a cópia da oficial do mesmo jeito (só SIM na coluna H)', async () => {
  const { regrasVF } = await import('../src/vf.js');
  const r = regrasVF(converteOficial(OF).mae);
  assert.deepEqual(r.map(x => x.p), [1100, 1101]);              // ambígua e desativada ficam de fora
  assert.equal(r[0].min, 31);
});

test('vabimob nunca é alterado nem cobrado', async () => {
  const { intocavel, montaBase, HEAD, lerRegras } = await import('../src/gabarito.js');
  assert.ok(intocavel('79736062 - IP23 - partner.vabimob.gabi -', 'make.com'));
  const regras = lerRegras(converteOficial(OF).mae);
  const b = { id: 'x'.repeat(24), lid: 'L', un: 'IP23', tag: '', h: '', a: 'Sim', ini: '2026-12-19', fim: '2026-12-22', nota: 'reforma partner.vabimob.gabi', mot: 'Do not sell', por: 'make.com', em: '' };
  const { acoes, rows } = montaBase({ blocks: [b], naoLidos: [], regras, atual: [HEAD], hoje: '2026-12-01', agora: 'x' });
  assert.equal(acoes.length, 0);
  assert.match(rows[0][HEAD.indexOf('Status')], /vabimob/);
});

test('oficial: rótulo Offboarding vira o valor da API Offboarded', async () => {
  const { converteOficial } = await import('../src/regras-oficial.js');
  const cab = ['Prioridade', 'Palavra-chave', 'Exceções', 'Categoria', 'Motivo Guesty (EN)', 'Motivo (PT)', 'Notas Padronizadas', 'Serviço', 'GOV', 'MNT', 'Justificativa', 'Ativa'];
  const c = converteOficial([cab, ['207', 'distrato', '', 'DISTRATO', 'Offboarding', 'Saída', 'NOTA MANTIDA', 'SIM', 'Limpeza Distrato', 'N/A', 'x', 'SIM']]);
  assert.equal(c.mae[0][4], 'Offboarded');
});
