import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chaveUnidade, offboardedAtivos, paraInativar, mensagem, sobrepoe, curta } from '../src/tratativas.js';
const H = ['Block ID','Listing ID','Unidade','Listing ativo','Início','Última noite','Checkout','Nota (Guesty)','Motivo atual (EN)','Status'];
const I = Object.fromEntries(H.map((h, i) => [h, i]));
const L = [
  ['b1','L1','VT510','Sim','2026-09-16','2028-12-30','2028-12-31','Distrato Housi','Offboarded','OK'],
  ['b2','L2','AS201','Sim','2026-10-23','2027-12-30','2027-12-31','DISTRATO','Offboarded','OK'],
  ['b3','L3','CZ1102 - OFF','Não','2026-04-23','2027-12-30','2027-12-31','DISTRATO','Offboarded','OK'],
  ['b4','L4','HT910','Sim','2026-11-15','2026-11-15','2026-11-16','late','Other','OK'],
  ['b5','L5','EL907','Sim','2026-07-14','2026-11-01','2026-11-02','DISTRATO','Offboarded','Encerrado'],
];
test('chave de unidade ignora sufixo off', () => { assert.equal(chaveUnidade('CZ1102 - OFF'), 'cz1102'); assert.equal(chaveUnidade('KB1501 OFF'), 'kb1501'); });
test('só Offboarded vigente de listing ativo', () => { assert.deepEqual([...offboardedAtivos(L, I, '2026-11-15').keys()], ['vt510', 'as201']); });
test('card concluído só pede inativação se houver Offboarded ativo', () => {
  const off = offboardedAtivos(L, I, '2026-11-15');
  const r = paraInativar([{ id: '1', title: 'VT510', finished_at: '2026-10-02T10:00:00Z' }, { id: '2', title: 'HT910', finished_at: '2026-10-05' }, { id: '3', title: 'CZ1102', finished_at: '2026-10-05' }], off);
  assert.deepEqual(r.map(x => x.un), ['VT510']);
});
test('mensagem marca customer e otas', () => {
  const t = mensagem({ reservas: [{ un: 'SN303A', blocos: [{ ini: '2026-11-03', fim: '2028-02-28' }], res: [{ cod: 'HMZ', in: '2026-11-20', out: '2026-11-23', canal: 'airbnb2' }] }], inativar: [{ un: 'VT510', card: '1', concluido: '2026-10-02' }], customer: 'SC', otas: 'SO', pessoas: ['U1'] });
  assert.match(t, /<!subteam\^SC> <@U1>/); assert.match(t, /SN303A\* \(saída a partir de 03\/11\/26\): HMZ \(20\/11\/26–23\/11\/26, airbnb2\)/); assert.match(t, /<!subteam\^SO>/); assert.match(t, /VT510\* \(card 1, concluído em 02\/10\/26\) — sem reservas/);
});
test('reserva antes do bloqueio Saída não conta', () => {
  const b = [{ ini: '2028-11-30', fim: '2028-12-31' }];
  assert.equal(sobrepoe({ in: '2026-11-13', out: '2026-11-21' }, b), false);
  assert.equal(sobrepoe({ in: '2028-11-29', out: '2028-12-01' }, b), true);
  assert.equal(sobrepoe({ in: '2028-11-28', out: '2028-11-30' }, b), false);
});
test('curta duração: < 28 noites e fora de Aluguel', () => {
  assert.equal(curta({ in: '2027-03-01', out: '2027-03-05', canal: 'airbnb2' }), true);
  assert.equal(curta({ in: '2026-12-01', out: '2027-01-01', canal: 'Aluguel' }), false);
  assert.equal(curta({ in: '2026-09-19', out: '2026-11-20', canal: 'airbnb2' }), false);
});
test('unidade com reserva futura não é liberada para inativar', () => {
  const t = mensagem({ reservas: [], inativar: [{ un: 'X1', card: '9', concluido: '2026-11-01', aguardando: 2 }], customer: 'SC', otas: 'SO', pessoas: [] });
  assert.match(t, /NÃO inativar ainda: 2 reserva/);
});
import { emAndamento } from '../src/tratativas.js';
test('em andamento: fase atual e fora quem já está para inativar ou em Concluído', () => {
  const off = offboardedAtivos(L, I, '2026-11-15');
  const fases = new Map([['as201', 'Vistoria de saída'], ['vt510', 'Concluído']]);
  assert.deepEqual(emAndamento(off, [], fases).map(u => [u.un, u.fase]), [['AS201', 'Vistoria de saída']]);
  assert.deepEqual(emAndamento(off, [{ un: 'AS201' }], new Map()).map(u => [u.un, u.fase]), [['VT510', '']]);
  const t = mensagem({ reservas: [], inativar: [], customer: 'SC', otas: 'SO', pessoas: [], andamento: [{ un: 'AS201', fase: 'Vistoria de saída' }, { un: 'X9', fase: '' }] });
  assert.match(t, /NÃO inativar\*.*Concluído/); assert.match(t, /AS201\* — fase atual: Vistoria de saída/); assert.match(t, /X9\* — card não encontrado/);
});
import { mensagemAmbReservas } from '../src/tratativas.js';
test('ambígua de reserva marca o team-customer e lista a unidade', () => {
  const t = mensagemAmbReservas([{ un: 'MC331', ini: '2026-12-10', fim: '2026-12-11', nota: 'uh ocupada', por: 'ana.silva@360suites.com.br', opcoes: ['UNIDADE OCUPADA – INVESTIGAR'] }], 'S09KAJK51NZ');
  assert.match(t, /<!subteam\^S09KAJK51NZ>/); assert.match(t, /\*MC331\* \(10\/12–11\/12\): "uh ocupada" · criado por ana\.silva/);
  assert.equal(mensagemAmbReservas([], 'X'), '');
});
import { mensagemEscalaPessoa } from '../src/semclass.js';
test('segundo aviso vai no privado com as mesmas sugestões', () => {
  const t = mensagemEscalaPessoa([{ un: 'HT1302', ini: '2026-12-08', fim: '2026-12-08', nota: 'VISITA - FÁBIO', problema: 'sem regra', opcoes: null }]);
  assert.match(t, /Segundo aviso/); assert.match(t, /HT1302/); assert.doesNotMatch(t, /<@/);
});
import { sugereMotivo, mensagemPessoa } from '../src/semclass.js';
test('sem mobília continua Não vender', () => {
  assert.equal(sugereMotivo('SEM MOBÍLIA – AGUARDANDO MOBILIAR – ATÉ 30/12'), 'Não vender');
});
test('ambígua sem opções: o robô pergunta o que a palavra significa', () => {
  const t = mensagemPessoa([{ un: 'MY155', ini: '2027-03-26', fim: '2027-04-20', nota: 'Contenção', kw: 'contencao', problema: 'nota ambígua', opcoes: [] }]);
  assert.match(t, /Não entendi o que significa \*"contencao"\*/); assert.match(t, /responder aqui/);
});
import { extraiRespostas, MARCA } from '../src/respostas.js';
test('Slack do Miqueias: só respostas a mensagens com a marca da cobrança', () => {
  const msgs = [
    { ts: '1', user: 'EU', text: 'oi, almoço?' }, { ts: '2', user: 'P', text: 'bora' },
    { ts: '3', user: 'EU', text: `Contenção?\n_${MARCA}_` }, { ts: '4', user: 'P', text: 'é manutenção' },
    { ts: '5', user: 'EU', text: 'valeu, e o jogo?' }, { ts: '6', user: 'P', text: 'ganhamos' }];
  assert.deepEqual(extraiRespostas(msgs, 'EU', new Set(), MARCA).map(r => r.texto), ['é manutenção']);
});
