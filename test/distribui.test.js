import test from 'node:test';
import assert from 'node:assert/strict';
import { segmento, nicknameValido, distribui } from '../src/distribui.js';

test('segmento: ordem e palavra inteira', () => {
  assert.equal(segmento('Unidade vendida', '').seg, 'Venda');
  assert.equal(segmento('DISTRATO - unidade vendida', '').seg, 'Distrato');
  assert.equal(segmento('Hospede do RE302 está no apartamento, devido a check-in sujo sem limpeza', '').seg, 'Limpeza');
  assert.equal(segmento('Troca de hóspede devido a CHECKIN SUJO', '').seg, 'Limpeza');
  assert.equal(segmento('Distrato - check in sujo', '').seg, 'Limpeza');
  assert.equal(segmento('Possível troca SP1309 devido a Distrato', '').seg, 'Reservas');
  assert.equal(segmento('COMERCIAL - FOTOS', '').seg, 'Fotos');
  assert.equal(segmento('Manutenção - Instalação de fechadura', '').seg, 'MNT-Fechadura');
  assert.equal(segmento('Corretiva - Conserto do A/C', '').seg, 'MNT-Ar Condicionado');
  assert.equal(segmento('RE413 - Unidade com baratas', '').seg, 'MNT-Dedetização');
  assert.equal(segmento('Limpeza após saída de mensalista', '').seg, 'Limpeza');
  assert.equal(segmento('SEM LIBERAÇÃO NA PORTARIA', '').seg, 'Condomínio');   // "portaria" não é "porta"
  assert.equal(segmento('VISITA PROP.', '').seg, 'Visita');
  assert.equal(segmento('Proprietário pediu reparo do chuveiro', '').seg, 'MNT-Corretiva');
  assert.equal(segmento('Proprietário - David Batista', '').seg, 'Visita');
  assert.equal(segmento('', 'Maintenance').seg, 'MNT-Corretiva');
  assert.equal(segmento('', 'Owner block').seg, 'Visita');
  assert.equal(segmento('LOGIN', '').seg, 'Sem classificação');
  assert.equal(segmento('Pintura na unidade', '').seg, 'MNT-Corretiva');
  assert.equal(segmento('RESERVA CANCELADA - GY-ATB2G4AX', '').seg, 'Reservas');
  assert.equal(segmento('TROCA UH SE106', '').seg, 'Reservas');
  assert.equal(segmento('EARLY CHECKOUT - GY-x', '').seg, 'Reservas');
  assert.equal(segmento('Troca da fechadura', '').seg, 'MNT-Fechadura');
});

test('nickname', () => {
  assert.equal(nicknameValido('HT 202 - QDPL'), true);
  assert.equal(nicknameValido('AS303 - OFF'), true);
  assert.equal(nicknameValido('BC12'), false);
  assert.equal(nicknameValido('hf2031'), false);
  assert.equal(nicknameValido('RC2'), false);
  assert.equal(nicknameValido('SE1604'), true);
  assert.equal(nicknameValido('Virt VT 422791 - com reserva'), false);
  assert.equal(nicknameValido('VU1819 - Virtual'), false);
});

test('distribui: vigência, nickname e destino múltiplo', () => {
  const L = (id, un, ini, fim, nota, ativo = 'Sim') => { const r = Array(47).fill(''); Object.assign(r, { 0: id, 5: ativo, 2: un, 6: ini, 7: fim, 10: nota }); return r; };
  const { porAba, cont } = distribui({ hoje: '2026-11-11', linhas: [
    L('a', 'SE1604', '2026-11-01', '2026-11-20', 'distrato'),       // em curso → só Distrato
    L('b', 'SE1605', '2026-11-13', '2026-11-20', 'pintura'),        // começa em 2 dias → mantém
    L('c', 'SE1606', '2026-11-20', '2026-11-25', 'pintura'),        // começa em 9 dias → fora
    L('d', 'SE1607', '2026-11-01', '2026-11-10', 'pintura'),        // terminou ontem → fora
    L('e', 'BC99', '2026-11-01', '2026-11-20', 'pintura'),          // nickname proibido
    L('f', 'SE1608', '2026-11-01', '2028-11-20', 'Distrato Housi', 'Não'), // listing inativo → fora
  ] });
  assert.deepEqual(cont, { total: 6, housi: 0, opPropria: 0, foraGov: 0, removido: 0, fimPassado: 1, inicioFuturo: 1, inativo: 1, nickname: 1, mantidos: 2 });
  assert.equal(porAba['Distrato'].length, 1); assert.equal(porAba['Proprietário'], undefined);
  assert.equal(porAba['Manutenção'][0][11], 'Começa em breve');
});

test('seções: atuais em cima, próximos embaixo, títulos sem Block ID', async () => {
  const { secoes } = await import('../src/distribui.js');
  const L = (id, sit) => { const r = Array(17).fill(''); r[0] = id; r[11] = sit; return r; };
  const v = secoes([L('a', 'Começa em breve'), L('b', 'Em curso')]);
  assert.match(v[1][1], /ATUAIS.*\(1\)/); assert.equal(v[1][0], '');
  assert.equal(v[2][0], 'b');
  assert.match(v[4][1], /PRÓXIMOS.*\(1\)/); assert.equal(v[5][0], 'a');
});

test('IP, RC e SI (Operação Própria) saem de todas as abas', async () => {
  const { distribui } = await import('../src/distribui.js');
  const L = (id, un, predio) => { const r = Array(47).fill(''); Object.assign(r, { 0: id, 5: 'Sim', 2: un, 3: predio, 6: '2026-11-11', 7: '2026-11-12', 10: 'Limpeza detalhada' }); return r; };
  const { porAba, cont } = distribui({ hoje: '2026-11-11', linhas: [L('a', 'IP103', 'IP - Av Ipiranga'), L('b', 'RC23', ''), L('c', 'RM106', 'RM - Reserva Vila Mariana')] });
  assert.deepEqual(porAba['Limpeza'].map(r => r[1]), ['RM106']);
  assert.equal(cont.opPropria, 2);
});

test('motivo Cleaning vai para Limpeza; "não prorrogar" vai para Reservas', async () => {
  const { segmento } = await import('../src/distribui.js');
  assert.equal(segmento('FALTA DE PRESTADOR', 'Cleaning').seg, 'Limpeza');
  assert.equal(segmento('Saida mensalista', 'Cleaning').seg, 'Limpeza');
  assert.equal(segmento('NÃO PRORROGAR', 'Other').seg, 'Reservas');
});

test('aguardando proprietário também vai para a aba Proprietário', async () => {
  const { aguardaProprietario } = await import('../src/distribui.js');
  assert.equal(aguardaProprietario('SEM ENERGIA – AGUARDANDO PROPRIETÁRIO (religação) – SEM DATA'), true);
  assert.equal(aguardaProprietario('VISITA PROP.'), false);
});

test('moradia/mensalista/locação vão para Locação longa; hóspede-proprietário vai para Proprietário', async () => {
  const { segmento, ABAS } = await import('../src/distribui.js');
  assert.equal(segmento('NOVO MENSALISTA', 'Other').seg, 'Locação longa');
  assert.equal(segmento('UNIDADE SEM MOBÍLIA - SOMENTE LOCAÇÃO', 'Do not sell').seg, 'Locação longa');
  assert.equal(segmento('UNIDADE SEM MOBILIA - APENAS LONG STAYS', 'Do not sell').seg, 'Locação longa');
  assert.equal(segmento('CÍCERO', 'Do not sell').seg, 'Locação longa');
  assert.equal(segmento('SEM MOBILIA', 'Maintenance').seg, 'MNT-Corretiva');
  assert.deepEqual(ABAS[segmento('HÓSPEDE - PROPRIETÁRIO', 'Owner block').seg], ['Proprietário']);
  assert.equal(segmento('LIMPEZA - Hospede realocado', 'Cleaning').seg, 'Reservas');
});
