// Aviso DETALHADO por time (mesmo formato das tratativas de Distrato/Reservas): uma linha por unidade,
// com período, noites, há quantos dias está bloqueada, nota, quem criou e alerta.
// Fonte: as abas dos times na Bloqueios_por_tipo (A Block ID · B Unidade · D Início · E Última noite · F Noites · G Nota · H Criado por · L Situação · N Alerta).
const br = d => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : '';
const dias = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
const nome = e => { const s = String(e || '').trim(); if (!s) return '?'; if (s === 'Token') return 'integração'; return s.split('@')[0]; };

export function lerAbaTime(linhas) {
  return (linhas || []).filter(r => /^[0-9a-f]{24}$/i.test(String(r[0] || ''))).map(r => ({
    id: r[0], un: r[1], ini: String(r[3] || '').slice(0, 10), fim: String(r[4] || '').slice(0, 10), noites: r[5], nota: String(r[6] || '').replace(/\s+/g, ' ').trim(),
    por: r[7], emCurso: String(r[11] || '') === 'Em curso', alerta: String(r[13] || '').trim() }));
}
const h = x => `${x.ini}|${x.fim}|${x.nota}|${x.alerta}`;
export const chavesTime = itens => Object.fromEntries(itens.map(x => [x.id, h(x)]));
export function mudou(itens, antes) { return itens.some(x => !antes || antes[x.id] !== h(x)); }

export function mensagemTime({ aba, grupos = [], itens, antes = {}, hoje }) {
  if (!itens.length) return '';
  const men = grupos.map(g => /^S/.test(g) ? `<!subteam^${g}>` : `<@${g}>`).join(' ');
  const lin = x => {
    const urg = x.alerta || (!x.emCurso && dias(hoje, x.ini) <= 3);
    const tempo = x.emCurso ? `há ${dias(x.ini, hoje) + 1} dia(s)` : `começa em ${br(x.ini)}`;
    return `• ${urg ? ':red_circle: ' : ''}${antes[x.id] ? '' : ':new: '}*${x.un}* (${br(x.ini)}–${br(x.fim)}, ${x.noites} noite(s), ${tempo}): "${(x.nota || 'sem nota').slice(0, 90)}" · criado por ${nome(x.por)}${x.alerta ? ` · :warning: ${x.alerta.toLowerCase()}` : ''}`;
  };
  const cur = itens.filter(x => x.emCurso), prox = itens.filter(x => !x.emCurso);
  return [`:clipboard: ${men} — *${aba}: bloqueios em tratamento* (${cur.length} em curso${prox.length ? `, ${prox.length} programado(s)` : ''}). Tratar e atualizar o status na VF:`,
    ...(cur.length ? ['*Em curso*', ...cur.map(lin)] : []), ...(prox.length ? ['*Começam em breve*', ...prox.map(lin)] : []),
    ':red_circle: = alerta ou começa em até 3 dias · :new: = novo desde o último aviso'].join('\n');
}
