// Tratativa da aba Reservas: bloqueio manual em cima de reserva confirmada (overbooking) e reservas sobrepostas na mesma unidade.
// Intervalos: reserva [in, out) (out = dia do checkout); bloqueio [ini, fim] (fim = última noite).
const br = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;

// bloqueios x reservas da mesma unidade (exceto Saída/Offboarded, que vai para a aba Distrato)
export function bloqueioSobreReserva(blocos, reservas) {
  const porL = new Map(); for (const r of reservas) { if (!porL.has(r.lid)) porL.set(r.lid, []); porL.get(r.lid).push(r); }
  const out = [];
  for (const b of blocos) {
    if (b.mot === 'Offboarded') continue;
    // bloqueio-espelho de contrato de aluguel (nota "Aluguel - …") sobre a própria reserva de aluguel não é conflito
    const espelho = r => /^aluguel\b/i.test(String(b.nota || '').trim()) && /aluguel|manual|mensalista/i.test(r.canal);
    const rs = (porL.get(b.lid) || []).filter(r => r.in <= b.fim && r.out > b.ini && !espelho(r));
    if (rs.length) out.push({ ...b, res: rs });
  }
  return out.sort((a, b) => (a.res[0].in).localeCompare(b.res[0].in));
}

// duas reservas confirmadas na mesma unidade com noites em comum
export function reservasSobrepostas(reservas) {
  const porL = new Map(); for (const r of reservas) { if (!porL.has(r.lid)) porL.set(r.lid, []); porL.get(r.lid).push(r); }
  const out = [];
  for (const rs of porL.values()) {
    rs.sort((a, b) => a.in.localeCompare(b.in));
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length && rs[j].in < rs[i].out; j++) out.push({ un: rs[i].un, a: rs[i], b: rs[j] });
  }
  return out.sort((x, y) => x.b.in.localeCompare(y.b.in));
}

const res = r => `${r.cod} (${br(r.in)}–${br(r.out)}, ${r.canal})`;
export function mensagem({ bloq, dupl, customer, pessoas, hoje }) {
  const p = [], quem = [...[].concat(customer).filter(Boolean).map(g => `<!subteam^${g}>`), ...pessoas.map(x => `<@${x}>`)].join(' ');
  const urg = x => (x < addDias(hoje, 3) ? ':red_circle: ' : '');
  if (dupl.length) {
    p.push(`:rotating_light: ${quem} — *overbooking: duas reservas na mesma unidade*. Atenção, realocar uma delas:`);
    for (const d of dupl) p.push(`• ${urg(d.b.in)}*${d.un}*: ${res(d.a)} × ${res(d.b)}`);
  }
  if (bloq.length) {
    p.push(`${dupl.length ? '\n' : ''}:warning: ${quem} — *bloqueio manual em cima de reserva confirmada*. Confirmar com quem bloqueou e realocar o hóspede ou ajustar o bloqueio:`);
    for (const b of bloq) p.push(`• ${urg(b.res[0].in)}*${b.un}* · bloqueio ${br(b.ini)}–${br(b.fim)} "${b.nota || 'sem nota'}" (${b.por || '?'}) × ${b.res.map(res).join(' · ')}`);
  }
  if (p.length) p.push(':red_circle: = check-in em até 3 dias');
  return p.join('\n');
}
function addDias(d, k) { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); }
export const chavesReservas = (bloq, dupl) => [...bloq.flatMap(b => b.res.map(r => `B:${b.id}:${r.cod}`)), ...dupl.map(d => `D:${[d.a.cod, d.b.cod].sort().join('|')}`)];
