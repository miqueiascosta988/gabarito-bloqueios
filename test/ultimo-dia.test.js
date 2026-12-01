import test from 'node:test';
import assert from 'node:assert/strict';
import { HEAD, I, montaBase, lerRegras } from '../src/gabarito.js';
import { planejaUltimoDia } from '../src/ultimo-dia.js';

const linha = o => { const r = Array(HEAD.length).fill(''); for (const [k, v] of Object.entries(o)) r[I[k]] = v; return r; };
const base = (o) => linha({ 'Listing ativo': 'Sim', 'Status': 'OK', 'Listing ID': 'L1', 'Criado por': 'ana@360suites.com.br', ...o });

test('planeja: só bloqueio ativo de dedetização/vazamento/higienização/pintura ainda não dividido', () => {
  const rows = [
    base({ 'Block ID': 'a', 'Unidade': 'IP24', 'Início': '2026-11-30', 'Última noite': '2026-12-03', 'Nota (Guesty)': 'MANUTENÇÃO – DEDETIZAÇÃO – ATÉ 03/12', 'Motivo atual (EN)': 'Maintenance' }),
    base({ 'Block ID': 'b', 'Listing ID': 'L2', 'Início': '2026-11-30', 'Última noite': '2026-12-02', 'Nota (Guesty)': 'MANUTENÇÃO – VAZAMENTO', 'Motivo atual (EN)': 'Maintenance' }),
    base({ 'Block ID': 'c', 'Listing ID': 'L2', 'Início': '2026-12-03', 'Última noite': '2026-12-03', 'Nota (Guesty)': 'MANUTENÇÃO – VAZAMENTO', 'Motivo atual (EN)': 'Cleaning' }),
    base({ 'Block ID': 'd', 'Início': '2026-11-01', 'Última noite': '2026-11-20', 'Nota (Guesty)': 'pintura', 'Motivo atual (EN)': 'Maintenance' }),
    base({ 'Block ID': 'e', 'Início': '2026-12-01', 'Última noite': '2026-12-05', 'Nota (Guesty)': 'FECHADURA', 'Motivo atual (EN)': 'Maintenance' }),
    base({ 'Block ID': 'f', 'Listing ativo': 'Não', 'Início': '2026-12-01', 'Última noite': '2026-12-05', 'Nota (Guesty)': 'goteira', 'Motivo atual (EN)': 'Maintenance' }),
    base({ 'Block ID': 'g', 'Início': '2026-12-01', 'Última noite': '2026-12-05', 'Nota (Guesty)': 'vazamento partner.vabimob', 'Motivo atual (EN)': 'Maintenance' }),
  ];
  assert.deepEqual(planejaUltimoDia(rows, '2026-12-01').map(x => x.id), ['a']);
});

test('gabarito não desfaz o pedaço Cleaning do último dia', () => {
  const regras = lerRegras([[915, 'dedetiza', '', 'MANUTENÇÃO', 'Maintenance', '', '', 'SIM']]);
  const b = { id: 'z'.repeat(24), lid: 'L', un: 'IP24', tag: '', h: '', a: 'Sim', ini: '2026-12-03', fim: '2026-12-03', nota: 'MANUTENÇÃO – DEDETIZAÇÃO – ATÉ 03/12', mot: 'Cleaning', por: 'x', em: '' };
  const { acoes, rows } = montaBase({ blocks: [b], naoLidos: [], regras, atual: [HEAD], hoje: '2026-12-01', agora: 'x' });
  assert.equal(acoes.length, 0);
  assert.match(rows[0][I['Status']], /último dia/);
});
