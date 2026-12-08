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
