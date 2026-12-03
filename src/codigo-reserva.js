// Código da reserva citado na nota do bloqueio e decisão "early check-out" (não existe) → late check-out ou early check-in.
// Regra do Miqueias (03/12/2026): bloqueio DEPOIS da reserva = LATE CHECK-OUT; bloqueio ANTES da reserva = EARLY CHECK-IN.

// Airbnb HM + 8 · site BC- + 9 · Guesty GY- + 8 · Expedia EXP-… · Booking: 8 a 10 dígitos só quando a nota fala em "reserva"
const PADROES = [/\bHM[A-Z0-9]{8}\b/, /\bBC-[A-Za-z0-9]{9}\b/, /\bGY-[A-Za-z0-9]{8}\b/, /\bEXP-\d{6,}-[A-Z0-9]{3,}\b/];
export function extraiCodigo(nota) {
  const t = String(nota || '');
  for (const re of PADROES) { const m = t.match(re); if (m) return m[0]; }
  const m = t.match(/reserva\D{0,15}(\d{8,10})\b/i);
  return m ? m[1] : '';
}

// troca "<código>" da nota padronizada pelo código achado na nota original; sem código, tira o trecho "(reserva <código>)"
export function preencheCodigo(sugestao, nota) {
  const cod = extraiCodigo(nota), s = String(sugestao || '');
  return cod ? s.replace(/<código>/g, cod) : s.replace(/\s*\(reserva <código>\)/g, '');
}

export const ehEarlyCheckout = nota => /early[\s-]*check[\s-]*out/i.test(String(nota || ''));

// bloco {ini, fim} (fim = última noite) x reserva {in, out} (out = dia do check-out), datas ISO.
// Bloqueio que começa no check-in da reserva ou depois → late check-out; que termina antes do check-in → early check-in.
export function lateOuEarly(bloco, reserva) {
  if (!reserva?.in || !bloco?.ini) return '';
  if (bloco.ini >= reserva.in) return 'LATE';
  if (bloco.fim < reserva.in) return 'EARLY';
  return '';
}
export function notaLateEarly(tipo, cod) {
  const r = cod ? ` (reserva ${cod})` : '';
  return tipo === 'LATE' ? `LATE CHECK-OUT${r}` : tipo === 'EARLY' ? `EARLY CHECK-IN${r}` : '';
}
