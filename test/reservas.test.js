import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bloqueioSobreReserva, reservasSobrepostas, mensagem, chavesReservas } from '../src/reservas.js';
const R = [
  { lid: 'L1', un: 'HT910', cod: 'A1', in: '2026-11-15', out: '2026-11-17', canal: 'airbnb2' },
  { lid: 'L1', un: 'HT910', cod: 'A2', in: '2026-11-16', out: '2026-11-18', canal: 'Booking.com' },
  { lid: 'L2', un: 'SE205', cod: 'B1', in: '2026-11-20', out: '2026-11-22', canal: 'airbnb2' },
  { lid: 'L2', un: 'SE205', cod: 'B2', in: '2026-11-22', out: '2026-11-24', canal: 'airbnb2' },
];
test('reservas sobrepostas: só quando há noite em comum (checkout = check-in não conta)', () => {
  const d = reservasSobrepostas(R);
  assert.equal(d.length, 1); assert.equal(d[0].a.cod, 'A1'); assert.equal(d[0].b.cod, 'A2');
});
test('bloqueio sobre reserva ignora Offboarded e checkout no dia do bloqueio', () => {
  const B = [{ id: 'x', lid: 'L2', un: 'SE205', ini: '2026-11-22', fim: '2026-11-22', mot: 'Maintenance', nota: 'fechadura' },
             { id: 'y', lid: 'L1', un: 'HT910', ini: '2026-11-16', fim: '2026-11-16', mot: 'Offboarded' }];
  const r = bloqueioSobreReserva(B, R);
  assert.deepEqual(r.map(b => b.res.map(x => x.cod)), [['B2']]);
  const t = mensagem({ bloq: r, dupl: reservasSobrepostas(R), customer: 'SC', pessoas: ['U1'], hoje: '2026-11-15' });
  assert.match(t, /overbooking/); assert.match(t, /:red_circle: \*HT910\*/); assert.match(t, /SE205\* · bloqueio 22\/11\/26–22\/11\/26 "fechadura"/);
  assert.deepEqual(chavesReservas(r, reservasSobrepostas(R)), ['B:x:B2', 'D:A1|A2']);
});
test('bloqueio-espelho de aluguel não é conflito', () => {
  const B = [{ id: 'z', lid: 'L9', un: 'AM203', ini: '2027-01-01', fim: '2027-01-31', mot: 'Other', nota: 'Aluguel - 0 - Quinto Andar' }];
  assert.equal(bloqueioSobreReserva(B, [{ lid: 'L9', un: 'AM203', cod: 'G', in: '2027-01-01', out: '2027-02-01', canal: 'Aluguel' }]).length, 0);
});
