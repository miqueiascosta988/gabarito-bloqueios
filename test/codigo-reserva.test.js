import test from 'node:test';
import assert from 'node:assert/strict';
import { extraiCodigo, preencheCodigo, ehEarlyCheckout, lateOuEarly, notaLateEarly } from '../src/codigo-reserva.js';

test('extrai o código da reserva da nota', () => {
  assert.equal(extraiCodigo('EARLY CHECKOUT - HMDPPJ2WMX '), 'HMDPPJ2WMX');
  assert.equal(extraiCodigo('possível troca - BC-ZGXQGgyDE - distrato VT1906'), 'BC-ZGXQGgyDE');
  assert.equal(extraiCodigo('troca GY-fTF32zhN'), 'GY-fTF32zhN');
  assert.equal(extraiCodigo('over EXP-2613728868-HHF20'), 'EXP-2613728868-HHF20');
  assert.equal(extraiCodigo('late reserva 84234989'), '84234989');
  assert.equal(extraiCodigo('66101649 - EL2007 - 2027-08-19 - MORADIA'), '');   // número de contrato não é reserva
  assert.equal(extraiCodigo('LIMPEZA'), '');
});
test('preenche o código na nota padronizada', () => {
  assert.equal(preencheCodigo('TROCA – OVERBOOKING (reserva <código>)', 'over HM8HE29SDJ'), 'TROCA – OVERBOOKING (reserva HM8HE29SDJ)');
  assert.equal(preencheCodigo('TROCA – OVERBOOKING (reserva <código>)', 'overbooking'), 'TROCA – OVERBOOKING');
});
test('early check-out: depois da reserva = late check-out, antes = early check-in', () => {
  assert.ok(ehEarlyCheckout('EARLY CHECKOUT - HM1') && ehEarlyCheckout('early check-out') && !ehEarlyCheckout('early check-in'));
  const res = { in: '2026-12-05', out: '2026-12-08' };
  assert.equal(lateOuEarly({ ini: '2026-12-08', fim: '2026-12-09' }, res), 'LATE');
  assert.equal(lateOuEarly({ ini: '2026-12-04', fim: '2026-12-04' }, res), 'EARLY');
  assert.equal(notaLateEarly('LATE', 'HMDPPJ2WMX'), 'LATE CHECK-OUT (reserva HMDPPJ2WMX)');
});
