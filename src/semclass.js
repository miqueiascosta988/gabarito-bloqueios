// Aba Sem classificação: bloqueio sem motivo, sem nota ou com motivo divergente da nota -> mensagem privada para quem criou.

const br = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
const PROBLEMA = [
  [/^Preencher/, 'sem motivo e sem regra para a nota'],
  [/^Sem nota/, 'bloqueio sem nota'],
  [/^Sem regra/, 'nota que não se encaixa em nenhum motivo'],
  [/^Divergente|^Revisar – motivo/, 'motivo diferente do que a nota indica'],
];
export function pendencias(linhas, I, hoje) {
  const out = [];
  for (const r of linhas) {
    if (!r[I['Block ID']] || r[I['Listing ativo']] !== 'Sim' || !(String(r[I['Última noite']] || '') >= hoje)) continue;
    const st = String(r[I['Status']] || ''), nota = String(r[I['Nota (Guesty)']] || ''), mot = r[I['Motivo atual (EN)']] || '';
    let p = (PROBLEMA.find(([re]) => re.test(st)) || [])[1];
    if (!p && !mot) p = 'bloqueio sem motivo';
    if (!p) continue;
    const por = String(r[I['Criado por']] || '').trim().toLowerCase();
    out.push({ id: r[I['Block ID']], un: r[I['Unidade']], ini: r[I['Início']], fim: r[I['Última noite']], nota: nota.replace(/\s+/g, ' ').slice(0, 60), mot, problema: p,
      por, humano: /@360suites\.com\.br$/.test(por) });
  }
  return out;
}
export function mensagemPessoa(itens) {
  return [`Oi! :wave: Sou o robô de bloqueios da 360. Encontrei ${itens.length > 1 ? `${itens.length} bloqueios criados por você na Guesty que precisam` : 'um bloqueio criado por você na Guesty que precisa'} de ajuste — pode me dizer o que houve e corrigir a nota/motivo?`,
    ...itens.map(b => `• *${b.un}* · ${br(b.ini)}–${br(b.fim)} · nota: "${b.nota || '—'}" · motivo: ${b.mot || '—'} → _${b.problema}_`),
    'Motivos válidos: Saída (distrato), Integração (implantação), Problemas de manutenção, Fora de serviço, Limpeza, Bloqueio do proprietário, Não vender, Outro (hóspede/reserva). Obrigado!'].join('\n');
}
export function mensagemCanal(itens) {
  return [`:mag: *Bloqueios para triagem sem criador identificado* (integração/sistema) — ${itens.length}:`,
    ...itens.map(b => `• *${b.un}* · ${br(b.ini)}–${br(b.fim)} · "${b.nota || '—'}" · ${b.mot || 'sem motivo'} → _${b.problema}_ (${b.por || '?'})`)].join('\n');
}
