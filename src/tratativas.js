// Regras puras da aba Distrato (testáveis sem rede).
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// "VT510 - off" / "CZ1102 - OFF" / "KB1501 OFF" -> "vt510"
export const chaveUnidade = s => norm(String(s || '').split(/\s+-\s+|\s+off\b/i)[0]).replace(/[^a-z0-9]/g, '');

// Bloqueios Offboarded vigentes (ou futuros) de listings ativos, agrupados por unidade, a partir da aba Bloqueios da planilha mãe.
export function offboardedAtivos(linhas, I, hoje) {
  const por = new Map();
  for (const r of linhas) {
    if (!r[I['Block ID']] || r[I['Listing ativo']] !== 'Sim' || r[I['Motivo atual (EN)']] !== 'Offboarded') continue;
    if (/encerr|removid/i.test(r[I['Status']] || '') || !(String(r[I['Checkout']] || '') > hoje)) continue;
    const un = r[I['Unidade']], k = chaveUnidade(un);
    const x = por.get(k) || { un, lid: r[I['Listing ID']], blocos: [] };
    x.blocos.push({ ini: r[I['Início']], fim: r[I['Última noite']], nota: r[I['Nota (Guesty)']] });
    por.set(k, x);
  }
  return por;
}

// Cards concluídos no pipe de Distrato cuja unidade continua ativa na Guesty E já tem bloqueio Offboarded.
export function paraInativar(cards, off) {
  const out = new Map();  // uma linha por unidade, mesmo que esteja nos dois pipes
  for (const c of cards) { const k = chaveUnidade(c.title), u = off.get(k); if (u && !out.has(k)) out.set(k, { ...u, card: c.id, origem: c.origem || '', concluido: String(c.finished_at || '').slice(0, 10) }); }
  return [...out.values()].sort((a, b) => a.un.localeCompare(b.un));
}

// reserva [in, out) sobrepõe algum bloqueio [ini, fim] (fim = última noite)
export const sobrepoe = (r, blocos) => blocos.some(b => r.in <= b.fim && r.out > b.ini);

// curta duração: menos de 28 noites e não é contrato de aluguel
export const curta = r => !/aluguel/i.test(r.canal) && (Date.parse(r.out) - Date.parse(r.in)) / 864e5 < 28;

const br = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
export function mensagem({ reservas, inativar, customer, otas, pessoas }) {
  const partes = [];
  if (reservas.length) {
    partes.push(`:rotating_light: ${[...[].concat(customer).filter(Boolean).map(g => `<!subteam^${g}>`), ...pessoas.map(p => `<@${p}>`)].join(' ')} — *unidades em distrato com reserva futura*: realocar ou cancelar.`);
    for (const u of reservas) partes.push(`• *${u.un}* (saída a partir de ${br(u.blocos.map(b => b.ini).sort()[0])}): ` + u.res.map(r => `${r.cod} (${br(r.in)}–${br(r.out)}, ${r.canal})`).join(' · '));
  }
  if (inativar.length) {
    partes.push(`:no_entry: <!subteam^${otas}> — *distrato concluído no Pipefy neste mês, bloqueio Saída na Guesty, mas o listing segue ativo*: inativar na Guesty.`);
    const ok = inativar.filter(u => !u.aguardando), esp = inativar.filter(u => u.aguardando);
    for (const u of ok) partes.push(`• *${u.un}* (${u.origem ? u.origem + ' · ' : ''}card ${u.card}, concluído em ${br(u.concluido)}) — sem reservas futuras, pode inativar`);
    for (const u of esp) partes.push(`• :hourglass: *${u.un}* — NÃO inativar ainda: ${u.aguardando} reserva(s) futura(s) a resolver`);
  }
  return partes.join('\n');
}

// Chaves do que já foi avisado: só avisa de novo quando aparece algo novo.
export const chaves = (reservas, inativar) => [...reservas.flatMap(u => u.res.map(r => 'R:' + r.cod)), ...inativar.map(u => 'I:' + u.lid)];
