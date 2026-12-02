import test from 'node:test';
import assert from 'node:assert/strict';
import { extraiRespostas, unidades } from '../src/respostas.js';

test('respostas: pega só o que a pessoa escreveu, com a cobrança anterior como contexto', () => {
  const msgs = [
    { ts: '3', user: 'U1', text: 'É troca, não reserva' },
    { ts: '2', bot_id: 'B9', user: 'UBOT', text: 'AB101: nota ambígua "reserva"' },
    { ts: '1', user: 'U1', text: 'oi', subtype: 'channel_join' },
    { ts: '4', user: 'U1', text: 'já respondi' },
  ];
  const r = extraiRespostas(msgs, 'UBOT', new Set(['4']));
  assert.equal(r.length, 1);
  assert.equal(r[0].texto, 'É troca, não reserva');
  assert.match(r[0].contexto, /AB101/);
  assert.equal(unidades(r[0].texto, r[0].contexto), 'AB101');
});
