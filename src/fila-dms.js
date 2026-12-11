// Fila de cobranças privadas (aba "Fila DMs" da planilha de revisão). Quem envia é a tarefa agendada das 13:00, pelo Slack do Miqueias.
export const CAB_FILA = ['Gerado em', 'Pessoa (e-mail)', 'Tipo', 'Unidades', 'Block IDs', 'Mensagem', 'Status', 'Enviado em', 'Link da mensagem'];
export const DOMINIO = '360suites.com.br';

// "daiana.moroni" → "daiana.moroni@360suites.com.br"; e-mail completo fica como está (minúsculo, sem espaços)
export function emailCompleto(e) {
  const t = String(e || '').trim().toLowerCase();
  if (!t) return '';
  return t.includes('@') ? t : `${t}@${DOMINIO}`;
}

// itens: [{ email, tipo, uns, ids, texto }] → uma linha por pessoa (avisos da mesma pessoa somados, textos separados por linha em branco)
export function linhasFila(itens, geradoEm) {
  const por = new Map();
  for (const x of itens) {
    const k = emailCompleto(x.email); if (!k) continue;
    if (!por.has(k)) por.set(k, { tipos: [], uns: [], ids: [], textos: [] });
    const p = por.get(k);
    if (!p.tipos.includes(x.tipo)) p.tipos.push(x.tipo);
    for (const u of x.uns) if (!p.uns.includes(u)) p.uns.push(u);
    for (const i of x.ids) if (!p.ids.includes(i)) p.ids.push(i);
    p.textos.push(x.texto);
  }
  return [...por].map(([k, p]) => [geradoEm, k, p.tipos.join(' + '), p.uns.join(', '), p.ids.join(', '), p.textos.join('\n\n'), 'Pendente', '', '']);
}
