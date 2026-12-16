import test from 'node:test';
import assert from 'node:assert/strict';
import { porMotivo, porPredio, montaPainel, leInventario, CAB_HIST } from '../src/email.js';
import { paraApi } from '../src/motivo-api.js';
import { gravaPainel } from '../src/painel-run.js';

const R = (un, predio, mot, noites, sit = 'Em andamento', extra = {}) => ({ un, predio, mot, noites, sit, time: mot === 'Cleaning' ? 'Governança (Limpeza)' : 'Manutenção', apoio: '',
  ativoHoje: sit !== 'Entra amanhã', ativoAmanha: true, ini: '2026-12-01', fim: '2026-12-05', nota: '', por: '', pend: '', ...extra });
const rows = [R('A1', 'HT', 'Maintenance', 5), R('A2', 'HT', 'Maintenance', 2), R('B1', 'SE', 'Cleaning', 1, 'Libera hoje'), R('C1', 'SE', 'Other', 3, 'Entra amanhã')];

test('agrupa por motivo e por prédio com qtd e noites, do maior para o menor', () => {
  assert.deepEqual(porMotivo(rows.filter(r => r.ativoHoje)).map(g => [g.nome, g.qtd, g.noites]), [['Problemas de manutenção', 2, 7], ['Limpeza', 1, 1]]);
  assert.deepEqual(porPredio(rows.filter(r => r.ativoHoje)).map(g => [g.predio, g.qtd, g.noites]), [['HT', 2, 7], ['SE', 1, 1]]);
});
test('painel: indicadores, seções e linha do histórico', () => {
  const { painel, base, hist } = montaPainel({ rows }, { hoje: '2026-12-04', ind: { inventario: 100, bloqueadasHoje: 5, noitesDisp: 3100, noitesBloq: 155 }, geradoEm: 'x' });
  assert.ok(painel.some(r => r[0] === 'Edifícios com mais bloqueios hoje'));
  const { resumo } = montaPainel({ rows }, { hoje: '2026-12-04' });
  assert.ok(resumo.some(r => r[0] === 'Total'));
  assert.equal(base.length, rows.length + 1);
  assert.equal(hist.length, CAB_HIST.length);
  assert.deepEqual(hist.slice(0, 4), ['04/12/2026', 100, 5, 0.05]);
});
test('inventário: Status Ativa sem Operação Própria', () => {
  const inv = leInventario([['ID1', 'IP10', 'Ativa'], ['ID2', 'HT1', 'Ativa'], ['ID3', 'X', 'Em Distrato']]);
  assert.equal(inv.size, 1); assert.equal(inv.opPropria, 1);
});
test('motivo da planilha (rótulo da tela) vira o valor da API', () => {
  assert.equal(paraApi('Maintenance Issues'), 'Maintenance');
  assert.equal(paraApi('Out of order'), 'Emergency out of order');
  assert.equal(paraApi('Offboarding'), 'Offboarded');
  assert.equal(paraApi('Cleaning'), 'Cleaning');
});
test('gravaPainel recria o painel e grava o histórico na linha do dia', async () => {
  const chamadas = [];
  const sh = { api: { spreadsheets: { get: async () => ({ data: { sheets: [{ properties: { sheetId: 70001 } }, { properties: { sheetId: 70002 } }] } }),
    batchUpdate: async x => chamadas.push(['batch', x.requestBody.requests.map(r => Object.keys(r)[0])]), values: { clear: async () => chamadas.push(['clear']) } } },
    ler: async () => [[['Data'], ['03/12/2026'], ['04/12/2026']]], escrever: async (id, d) => chamadas.push(['escrever', d.map(x => x.range)]) };
  const linha = await gravaPainel(sh, montaPainel({ rows }, { hoje: '2026-12-04' }), CAB_HIST);
  assert.equal(linha, 3);
  assert.deepEqual(chamadas[0], ['batch', ['addSheet', 'addSheet']]);
  assert.ok(chamadas.some(c => c[0] === 'clear'));
});

test('motivo Outro: responsável é sempre Reservas / Atendimento', async () => {
  const { RESP } = await import('../src/email.js');
  assert.equal(RESP([R('X', 'HT', 'Other', 2)]), 'Reservas / Atendimento');
});

test('SLA: fora, vence hoje e sem SLA; responsável por categoria', async () => {
  const { statusSla, filaPorTime, respDe } = await import('../src/email.js');
  assert.equal(statusSla({ cat: 'MANUTENÇÃO', mot: 'Maintenance', diasAberto: 5 }).st, 'fora');
  assert.equal(statusSla({ cat: 'LIMPEZA', mot: 'Cleaning', diasAberto: 1 }).st, 'vence hoje');
  assert.equal(statusSla({ cat: 'PROPRIETÁRIO', mot: 'Owner block', diasAberto: 90 }).st, 'sem SLA');
  assert.equal(respDe({ cat: 'REFORMA LONGA', mot: 'Other', time: 'X' }), 'Manutenção');
  const f = filaPorTime([{ cat: 'MANUTENÇÃO', mot: 'Maintenance', time: 'Manutenção', diasAberto: 9 }, { cat: 'TROCA', mot: 'Other', time: 'Y', diasAberto: 1 }]);
  assert.deepEqual(f.map(x => [x.time, x.ativos, x.fora.length]), [['Manutenção', 1, 1], ['Reservas / Atendimento', 1, 0]]);
});

import { respDe, sugestaoDe, filaAcao, novasTratativas, leTratativas, CAB_TRAT, montaEmailSimples } from '../src/email.js';
const lin = (o) => ({ bid: 'b1', un: 'X1', ini: '2026-12-01', fim: '2026-12-20', co: '2026-12-21', nota: '', mot: 'Maintenance', cat: '', predio: 'P', noites: 20, time: 'Manutenção', apoio: '', sit: 'Em andamento', ativoHoje: true, ativoAmanha: true, diasAberto: 9, pend: '', ...o });

test('nota de manutenção com motivo Outro vai para Manutenção', () => {
  assert.equal(respDe(lin({ mot: 'Other', cat: 'MANUTENÇÃO', nota: 'MANUTENÇÃO – AR-CONDICIONADO', time: 'Reservas / Atendimento' })), 'Manutenção');
  assert.equal(respDe(lin({ mot: 'Other', cat: 'TROCA', nota: 'TROCA – HM123', time: 'Reservas / Atendimento' })), 'Reservas / Atendimento');
});
test('sugestão do robô pela nota e aprendizado pela subcategoria', () => {
  assert.match(sugestaoDe(lin({ mot: 'Emergency out of order', cat: 'EMERGÊNCIA', nota: 'SEM ENERGIA – AGUARDANDO PROPRIETÁRIO' })), /Enel/);
  const trat = leTratativas([CAB_TRAT, ['', 'b9', 'Y2', '', 'Manutenção › Corretiva · Fechadura', '', '', '', '', 'Trocado o miolo', '', '', 'Ana', '05/12', '']]);
  assert.match(sugestaoDe(lin({ cat: 'MANUTENÇÃO', nota: 'MANUTENÇÃO – FECHADURA' }), trat), /da última vez \(Y2, 05\/12\): Trocado o miolo/);
});
test('fila de ação: sem reforma e sem repetir atrasados nos +7 dias', () => {
  const rows = [lin({ bid: 'a', cat: 'MANUTENÇÃO', nota: 'MANUTENÇÃO – FECHADURA', diasAberto: 9 }), lin({ bid: 'r', cat: 'REFORMA LONGA', diasAberto: 90 }),
    lin({ bid: 'p', mot: 'Owner block', cat: 'PROPRIETÁRIO', diasAberto: 12 })];
  const { atrasados, longos } = filaAcao(rows);
  assert.deepEqual(atrasados.map(r => r.bid), ['a']);
  assert.deepEqual(longos.map(r => r.bid), ['p']);
});
test('tratativas novas não repetem bloqueio já registrado e deixam J–N vazias', () => {
  const rows = [lin({ bid: 'a', cat: 'MANUTENÇÃO', nota: 'MANUTENÇÃO – FECHADURA' }), lin({ bid: 'b', cat: 'MANUTENÇÃO', nota: 'MANUTENÇÃO – GOTEIRA' })];
  const trat = leTratativas([CAB_TRAT, ['', 'a', 'X1']]);
  const n = novasTratativas(rows, '2026-12-09', trat);
  assert.equal(n.length, 1); assert.equal(n[0][1], 'b'); assert.equal(n[0].length, CAB_TRAT.length);
  assert.deepEqual(n[0].slice(9, 14), ['', '', '', '', '']);
});
test('e-mail: ações antes das informações, sem SLA e sem reforma nas listas', () => {
  const rows = [lin({ bid: 'a', un: 'BK302', mot: 'Emergency out of order', cat: 'EMERGÊNCIA', nota: 'SEM ENERGIA', time: 'Relacionamento c/ Proprietário (RP)' }),
    lin({ bid: 'r', un: 'HT1501', cat: 'REFORMA LONGA', diasAberto: 90 }), lin({ bid: 'i', un: 'NOVO1', ini: '2026-12-09', sit: 'Entra hoje', diasAberto: 1 })];
  const { html } = montaEmailSimples({ rows }, { hoje: '2026-12-09', logoUrl: '', painelUrl: 'x', ind: null });
  assert.ok(html.indexOf('Atrasados no SLA') < html.indexOf('Finalizam hoje'));
  assert.ok(html.includes('Iniciam hoje')); assert.ok(html.includes('NOVO1'));
  assert.ok(!html.includes('Prazo por tipo de bloqueio'));
  assert.ok(!html.includes('HT1501')); assert.ok(!html.includes('em reforma segue'));
  assert.ok(html.includes('Sem atualização registrada')); assert.ok(html.includes('Enel'));
});

import { filtraRemovidos } from '../src/email.js';
test('bloqueio removido na Guesty sai do e-mail; listing não lido é mantido', () => {
  const base = { rows: [{ bid: 'b1', lid: 'L1', un: 'NT31' }, { bid: 'b2', lid: 'L2', un: 'X' }, { bid: 'b3', lid: 'L3', un: 'Y' }], excl: {} };
  const r = filtraRemovidos(base, new Set(['b2']), new Set(['L1', 'L2']));
  assert.deepEqual(r.base.rows.map(x => x.un), ['X', 'Y']); assert.equal(r.removidos[0].un, 'NT31');
});
test('bloqueio sobreposto/dividido (ID mudou) continua no e-mail', () => {
  const base = { rows: [{ bid: 'old', lid: 'L1', un: 'BK1007', ini: '2026-12-08', fim: '2027-01-03', mot: 'Maintenance', nota: 'MANUTENÇÃO – INFILTRAÇÃO' }], excl: {} };
  const r = filtraRemovidos(base, [{ id: 'novo', lid: 'L1', ini: '2026-12-11', fim: '2027-01-03', mot: 'Maintenance', nota: 'MANUTENÇÃO – INFILTRAÇÃO' }], new Set(['L1']), '2026-12-15');
  assert.equal(r.base.rows.length, 1); assert.equal(r.idMudou[0].un, 'BK1007'); assert.equal(r.removidos.length, 0);
});

test('ROSP 126: outro bloqueio de 1 noite no futuro, com outro motivo, não segura o removido', () => {
  const base = { rows: [{ bid: 'jul', lid: 'L9', un: 'ROSP 126', ini: '2026-12-06', fim: '2026-12-26', mot: 'Other', nota: 'GY-auqRUmXj - Possível realocação' }], excl: {} };
  const r = filtraRemovidos(base, [{ id: 'pausa', lid: 'L9', ini: '2026-12-25', fim: '2026-12-25', mot: 'Cleaning', nota: 'PAUSA DE FINAL DE ANO' }], new Set(['L9']), '2026-12-15');
  assert.equal(r.base.rows.length, 0); assert.equal(r.removidos[0].un, 'ROSP 126');
});
