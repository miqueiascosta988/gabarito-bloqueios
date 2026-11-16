// Aba Sem classificação: bloqueio sem motivo, sem nota ou com motivo divergente da nota -> mensagem privada para quem criou.

const br = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
const PROBLEMA = [
  [/^Preencher/, 'sem motivo e sem regra para a nota'],
  [/^Sem nota/, 'bloqueio sem nota'],
  [/^Sem regra/, 'nota que não se encaixa em nenhum motivo'],
  [/^Divergente|^Revisar – motivo/, 'motivo diferente do que a nota indica'],
];
// Fonte: a aba "Sem classificação" da Bloqueios_por_tipo (A Block ID · B Unidade · D Início · E Última noite · G Nota · H Criado por · K Status).
// excluir: e-mails que nunca recebem mensagem privada (vão para o canal).
export function pendencias(linhas, excluir = []) {
  const ex = new Set(excluir.map(e => e.trim().toLowerCase()).filter(Boolean)), out = [];
  for (const r of linhas) {
    if (!/^[0-9a-f]{24}$/i.test(String(r[0] || ''))) continue;   // pula títulos de seção
    const st = String(r[10] || ''), nota = String(r[6] || '');
    const problema = (PROBLEMA.find(([re]) => re.test(st)) || [])[1] || (nota.trim() ? 'nota sem palavra-chave de nenhum motivo' : 'bloqueio sem nota');
    const por = String(r[7] || '').trim().toLowerCase();
    out.push({ id: r[0], un: r[1], ini: String(r[3] || ''), fim: String(r[4] || ''), nota: nota.replace(/\s+/g, ' ').slice(0, 60), mot: '', problema, por,
      humano: /@360suites\.com\.br$/.test(por) && !ex.has(por) });
  }
  return out;
}
export function mensagemPessoa(itens) {
  return [`Oi! :wave: Sou o robô de bloqueios da 360. Encontrei ${itens.length > 1 ? `${itens.length} bloqueios criados por você na Guesty que precisam` : 'um bloqueio criado por você na Guesty que precisa'} de ajuste — pode me dizer o que houve e corrigir a nota/motivo?`,
    ...itens.map(b => `• *${b.un}* · ${br(b.ini)}–${br(b.fim)} · nota: "${b.nota || '—'}" → _${b.problema}_`),
    'Motivos válidos: Saída (distrato), Integração (implantação), Problemas de manutenção, Fora de serviço, Limpeza, Bloqueio do proprietário, Não vender, Outro (hóspede/reserva). Obrigado!'].join('\n');
}
export function mensagemCanal(itens) {
  return [`:mag: *Bloqueios sem classificação para triagem* (criados por sistema ou sem mensagem privada) — ${itens.length}:`,
    ...itens.map(b => `• *${b.un}* · ${br(b.ini)}–${br(b.fim)} · "${b.nota || '—'}" → _${b.problema}_ (${b.por || '?'})`)].join('\n');
}
