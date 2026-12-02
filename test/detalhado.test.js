import test from 'node:test';
import assert from 'node:assert/strict';
import { lerAbaTime, chavesTime, mudou, mensagemTime } from '../src/detalhado.js';
import { paraEscalar, mensagemEscala, lerAvisos } from '../src/semclass.js';
import { distribui, opPropria } from '../src/distribui.js';

const id = c => c.repeat(24);
const tab = [['', '🔴 ATUAIS'], [id('a'), 'BO514', 'BO', '2026-11-16', '2027-11-29', '379', 'Em implantação', 'vitor@360suites.com.br', '', '', '', 'Em curso', '', '', '', '', ''],
  [id('b'), 'SL408', 'SL', '2026-12-04', '2026-12-04', '1', 'COMERCIAL – FOTOS', 'larissa@360suites.com.br', '', '', '', 'Começa em breve', '', 'SOBREPÕE RESERVA', '', '', '']];

test('aviso detalhado: uma linha por unidade, com dias, nota, criador e alerta; só reenvia se mudou', () => {
  const itens = lerAbaTime(tab);
  assert.equal(itens.length, 2);
  const t = mensagemTime({ aba: 'Implantação', grupos: ['S09E3LDLSSC'], itens, antes: {}, hoje: '2026-12-02' });
  assert.match(t, /<!subteam\^S09E3LDLSSC>/);
  assert.match(t, /\*BO514\* \(16\/11\/26–29\/11\/27, 379 noite\(s\), há 17 dia\(s\)\)/);
  assert.match(t, /:red_circle: :new: \*SL408\*.*começa em 04\/12\/26.*sobrepõe reserva/);
  const k = chavesTime(itens);
  assert.equal(mudou(itens, k), false);
  assert.equal(mudou([{ ...itens[0], fim: '2027-12-01' }, itens[1]], k), true);
});

test('escalada: avisado há 1 dia ou mais e ainda pendente sobe para o canal citando a pessoa', () => {
  const pend = [{ id: 'x', un: 'MC630', ini: '2026-10-31', fim: '2028-02-04', nota: '', problema: 'bloqueio sem nota', por: 'isabelle@360suites.com.br', humano: true },
    { id: 'y', un: 'HT703', ini: '2026-12-01', fim: '2026-12-02', nota: 'ROSP63', problema: 'nota ambígua', opcoes: ['TROCA – REALOCAÇÃO DE HÓSPEDE'], por: 'bia@360suites.com.br', humano: true }];
  const av = lerAvisos('["x","y"]', '2026-12-01');
  assert.deepEqual(av, { x: '2026-12-01', y: '2026-12-01' });
  assert.equal(paraEscalar(pend, av, '2026-12-01').length, 0);
  const e = paraEscalar(pend, av, '2026-12-02');
  assert.equal(e.length, 2);
  const m = mensagemEscala(e, { 'isabelle@360suites.com.br': 'U1' });
  assert.match(m, /<@U1>/);
  assert.match(m, /nota sugerida: `TROCA – REALOCAÇÃO DE HÓSPEDE`/);
});

test('distribuição tira Housi e Operação Própria/Vabimob (SI, IP, RC)', () => {
  assert.ok(opPropria('IP83', 'IP - Av Ipiranga'));
  assert.ok(opPropria('XX1', 'XX', 'partner.vabimob'));
  assert.equal(opPropria('SE106', 'SE - Sé'), false);
  const L = (i, un, predio, housi) => { const r = Array(47).fill(''); Object.assign(r, { 0: id(i), 2: un, 3: predio, 4: housi, 5: 'Sim', 6: '2026-12-01', 7: '2026-12-10', 10: 'MANUTENÇÃO – VAZAMENTO', 11: 'Maintenance', 17: 'OK' }); return r; };
  const { cont, porAba } = distribui({ linhas: [L('a', 'VT510', 'VT - VN Turiassú by Housi', 'Não'), L('b', 'KB1610', 'KB - Klabin', 'Sim'), L('c', 'IP64', 'IP - Av Ipiranga', 'Não'), L('d', 'SE106', 'SE - Sé', 'Não')], hoje: '2026-12-02' });
  assert.equal(cont.housi, 2); assert.equal(cont.opPropria, 1);
  assert.deepEqual(Object.values(porAba).flat().map(r => r[1]), ['SE106']);
});
