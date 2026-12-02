import test from 'node:test';
import assert from 'node:assert/strict';
import { montaLinhas, montaEmail } from '../src/email.js';

const H = ['Block ID', 'Unidade', 'Prédio (tag)', 'Housi', 'Listing ativo', 'Início', 'Última noite', 'Checkout', 'Nota (Guesty)', 'Motivo atual (EN)', 'Status', 'Criado por'];
const L = (id, un, ini, fim, co, nota, mot, extra = {}) => H.map(k => ({ 'Block ID': id, 'Unidade': un, 'Prédio (tag)': extra.predio || 'XX - Teste', 'Housi': extra.housi || 'Não',
  'Listing ativo': 'Sim', 'Início': ini, 'Última noite': fim, 'Checkout': co, 'Nota (Guesty)': nota, 'Motivo atual (EN)': mot, 'Status': 'OK', 'Criado por': 'ana.silva@360suites.com.br' }[k]));

test('e-mail: só operacionais, exclui Housi, Op. Própria e distrato', () => {
  const v = [H,
    L('1', 'AB101', '2026-12-01', '2026-12-03', '2026-12-04', 'MANUTENÇÃO – AR CONDICIONADO', 'Maintenance'),
    L('2', 'SI201', '2026-12-01', '2026-12-03', '2026-12-04', 'MANUTENÇÃO – FECHADURA', 'Maintenance'),
    L('3', 'AB102', '2026-12-01', '2026-12-03', '2026-12-04', 'MANUTENÇÃO – AR', 'Maintenance', { housi: 'Sim' }),
    L('4', 'AB103', '2026-11-01', '2027-03-01', '2027-03-02', 'DISTRATO – fim de contrato', 'Offboarded'),
    L('5', 'AB104', '2026-11-30', '2026-12-01', '2026-12-02', 'LIMPEZA – UNIDADE SUJA', 'Cleaning'),
  ];
  const b = montaLinhas(v, '2026-12-02');
  assert.deepEqual(b.rows.map(r => r.un).sort(), ['AB101', 'AB104']);
  assert.equal(b.excl.housi, 1); assert.equal(b.excl.opPropria, 1);
  const m = montaEmail(b, { hoje: '2026-12-02', logoUrl: 'https://x/l.png', teste: true });
  assert.match(m.assunto, /^\[TESTE\] Bloqueios operacionais · 02\/12\/2026 · 1 ativos/);
  assert.equal(m.n.liberados, 1);
  assert.ok(!m.html.includes('AB103'));
});

test('e-mail não revisado leva aviso no topo e no assunto', () => {
  const m = montaEmail({ rows: [] }, { hoje: '2026-12-02', logoUrl: 'x', teste: false, revisado: false });
  assert.match(m.assunto, /· não revisado ·/);
  assert.match(m.html, /Não revisado hoje/);
  assert.ok(!montaEmail({ rows: [] }, { hoje: '2026-12-02', logoUrl: 'x', teste: false }).html.includes('Não revisado hoje'));
});
