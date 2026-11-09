import test from 'node:test';
import assert from 'node:assert/strict';
import { HEAD, I, lerRegras, montaBase, aplicaResultados } from '../src/gabarito.js';

const regras = lerRegras([
  ['1', 'manutencao;reparo', 'cancelad', 'Manutenção', 'Maintenance', 'Manutenção', '', 'Sim'],
  ['2', 'proprietario', '', 'Uso do proprietário', 'Owner use', 'Proprietário', '', 'Sim'],
  ['3', 'teste', '', 'X', 'Other', 'Outro', '', 'Não'],
]);
const b = (id, o) => ({ id, lid: 'L1', un: 'Apto 1', tag: 'T', h: 'Não', a: 'Sim', ini: '2026-12-01', fim: '2026-12-03', mot: '', nota: '', por: '', em: '', ...o });

test('regra inativa é ignorada e prioridade respeitada', () => assert.equal(regras.length, 2));

test('classifica, preserva o preenchimento manual e marca removidos', () => {
  const atual = [HEAD,
    (() => { const r = Array(HEAD.length).fill(''); r[0] = 'B2'; r[I['Listing ID']] = 'L1'; r[I['MOTIVO A APLICAR (preencher)']] = 'Other'; r[I['Observações']] = 'obs'; return r; })(),
    (() => { const r = Array(HEAD.length).fill(''); r[0] = 'B9'; r[I['Listing ID']] = 'L1'; r[I['Checkout']] = '2026-12-20'; r[I['Status']] = 'OK'; return r; })()];
  const { rows, acoes, nNovos } = montaBase({ regras, atual, hoje: '2026-11-09', agora: '2026-11-09 08:00', naoLidos: [],
    blocks: [b('B1', { nota: 'Manutenção do ar' }), b('B2', { nota: 'proprietario', mot: 'Owner use' }), b('B3', { nota: 'reparo cancelado' })] });
  assert.equal(nNovos, 2);
  const r = Object.fromEntries(rows.map(x => [x[0], x]));
  assert.equal(r.B2[I['Status']], 'Divergente'); // manual "Other" vence a regra
  assert.equal(r.B2[I['Observações']], 'obs');
  assert.equal(r.B9[I['Status']], 'Removido da Guesty');
  assert.equal(r.B1[I['Motivo pela regra (EN)']], 'Maintenance');
  assert.equal(r.B3[I['Status']], 'Preencher – sem regra e sem motivo'); // exceção "cancelad"
  assert.deepEqual(acoes.map(a => a.id).sort(), ['B1', 'B2']);
  const { log } = aplicaResultados({ rows, modo: 'AUTOMÁTICO', agora: '2026-11-09 08:00',
    resultados: [{ ...acoes.find(a => a.id === 'B1'), tipo: 'ok', msg: '' }] });
  assert.equal(r.B1[I['Status']], 'Corrigido em 09/11');
  assert.equal(log.length, 1);
});

test('listing não lido mantém a linha como estava', () => {
  const r = Array(HEAD.length).fill(''); r[0] = 'B5'; r[I['Listing ID']] = 'LX'; r[I['Status']] = 'OK';
  const { rows } = montaBase({ regras, atual: [HEAD, r], blocks: [], naoLidos: [{ id: 'LX' }], hoje: '2026-11-09', agora: 'x' });
  assert.equal(rows[0][I['Status']], 'OK');
});
