// E-mail diário de bloqueios OPERACIONAIS (após 16h). Lê a aba Bloqueios da VF, monta o HTML e
// o run envia ao webhook do Make (cenário "[E-mail] Bloqueios do dia – recebe do GitHub").
// Fora do e-mail: Distrato, Implantação, Locação longa, Comercial, Vistoria, Housi, Operação Própria/Vabimob (SI, IP, RC), Ozped.
import { segmento, ABAS, aguardaProprietario, opPropria } from './distribui.js';
import { addDia } from './config.js';

const TEAM = { 'Manutenção': 'Manutenção', 'Limpeza': 'Governança (Limpeza)', 'Reservas': 'Reservas / Atendimento',
  'Proprietário': 'Relacionamento c/ Proprietário (RP)', 'Sem classificação': 'Sem classificação' };
export const OPERACIONAIS = Object.values(TEAM);
const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export function montaLinhas(valores, hoje) {
  const h = (valores[0] || []).map(x => String(x).trim());
  const V = (r, k) => String(r[h.indexOf(k)] ?? '').trim();
  const amanha = addDia(hoje, 1), lim7 = addDia(hoje, 7);
  const excl = { housi: 0, opPropria: 0, parceiro: 0, inativo: 0, naoOperacional: 0 };
  const rows = [];
  for (const r of valores.slice(1)) {
    if (!V(r, 'Block ID') || /removid/i.test(V(r, 'Status'))) continue;
    const ini = V(r, 'Início'), fim = V(r, 'Última noite'), co = V(r, 'Checkout') || addDia(fim, 1);
    if (!ini || !fim || co < hoje) continue;
    const un = V(r, 'Unidade'), predio = V(r, 'Prédio (tag)'), nota = V(r, 'Nota (Guesty)'), por = V(r, 'Criado por');
    if (V(r, 'Housi') === 'Sim' || /housi/i.test(predio)) { excl.housi++; continue; }
    if (opPropria(un, predio, `${nota} ${por}`)) { excl.opPropria++; continue; }
    if (/ozped/i.test(`${nota} ${por} ${predio}`)) { excl.parceiro++; continue; }
    if (V(r, 'Listing ativo') !== 'Sim') { excl.inativo++; continue; }
    const mot = V(r, 'Motivo atual (EN)'), s = segmento(nota, mot).seg;
    let times = [...new Set((ABAS[s] || ['Sem classificação']).map(t => TEAM[t]))];
    if (s === 'Condomínio') times = [TEAM['Proprietário'], TEAM['Manutenção']];
    if (aguardaProprietario(nota) && !times.includes(TEAM['Proprietário'])) times.push(TEAM['Proprietário']);
    if (s === 'Implantação' || !times[0]) { excl.naoOperacional++; continue; }   // Implantação cai também em Proprietário
    const sit = co === hoje ? 'Libera hoje' : ini === hoje ? 'Entra hoje' : ini < hoje ? 'Em andamento'
      : ini === amanha ? 'Entra amanhã' : ini <= lim7 ? 'Próximos 7 dias' : 'Futuro';
    if (sit === 'Futuro') continue;
    const st = V(r, 'Status');
    const pend = !nota ? 'Sem nota' : !mot ? 'Sem motivo' : /^Sem regra|^Preencher/.test(st) ? 'Nota fora do padrão'
      : /^Revisar – sobrepõe/.test(st) ? 'Sobrepõe reserva' : '';
    rows.push({ un, ini, fim, co, nota, mot, por, time: times[0], apoio: times.slice(1).join(' + '), sit,
      ativoHoje: ini <= hoje && hoje <= fim, ativoAmanha: ini <= amanha && amanha <= fim,
      diasAberto: ini <= hoje ? dias(ini, hoje) + 1 : 0, pend });
  }
  return { rows, excl };
}

// ---------- HTML (tabelas + estilos inline: é o que o Gmail respeita) ----------
const M = '#BC204B', D = '#000000', C = '#75787B', LINHA = '#E6E6E8';
const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const br = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';
const nome = p => /@/.test(p) ? p.split('@')[0].split('.').map(x => x[0]?.toUpperCase() + x.slice(1)).join(' ') : (p === 'Token' ? 'Integração (API)' : p);
const td = (x, extra = '') => `<td style="padding:8px 6px;border-bottom:1px solid ${LINHA};font-size:13px;${extra}">${x}</td>`;
const th = cols => `<tr>${cols.map(c => `<th align="left" style="padding:6px;border-bottom:2px solid ${D};font-size:11px;color:${C};text-transform:uppercase;letter-spacing:.4px">${c}</th>`).join('')}</tr>`;
const tabela = (cols, linhas) => `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${th(cols)}${linhas}</table>`;
const sec = (titulo, corpo, sub = '') => `<tr><td style="padding:26px 28px 0"><div style="font-size:15px;font-weight:600;color:${D};border-left:3px solid ${M};padding-left:10px">${titulo}</div>${sub ? `<div style="font-size:12px;color:${C};padding:4px 0 0 13px">${sub}</div>` : ''}<div style="padding-top:10px">${corpo}</div></td></tr>`;
const nenhum = `<div style="font-size:13px;color:${C}">Nenhum.</div>`;
const kpi = (n, l, cor = D) => `<td width="20%" align="center" style="padding:14px 4px;border-right:1px solid ${LINHA}"><div style="font-size:26px;font-weight:600;color:${cor};line-height:1">${n}</div><div style="font-size:11px;color:${C};padding-top:6px">${l}</div></td>`;

function lista(rs) {
  if (!rs.length) return nenhum;
  return tabela(['Unidade', 'Período', 'Time', 'Nota', 'Criado por'], rs.map(r => `<tr>${td(`<b>${e(r.un)}</b>`)}${td(`${br(r.ini)} → ${br(r.fim)}`, 'white-space:nowrap')}${td(e(r.time) + (r.apoio ? `<br><span style="font-size:11px;color:${C}">+ ${e(r.apoio)}</span>` : ''))}${td(r.nota ? e(r.nota.slice(0, 80)) : `<i style="color:${M}">sem nota</i>`)}${td(e(nome(r.por)))}</tr>`).join(''));
}

export function montaEmail({ rows }, { hoje, logoUrl, painelUrl, teste = true, revisado = true, geradoEm = '' }) {
  const at = rows.filter(r => r.ativoHoje), am = rows.filter(r => r.ativoAmanha);
  const by = s => rows.filter(r => r.sit === s);
  const lib = by('Libera hoje'), ent = by('Entra hoje'), entA = by('Entra amanhã'), p7 = by('Próximos 7 dias');
  const pend = rows.filter(r => r.pend && (r.ativoHoje || ['Entra amanhã', 'Próximos 7 dias'].includes(r.sit)));
  const times = [...new Set(rows.map(r => r.time))].sort((a, b) => at.filter(r => r.time === b).length - at.filter(r => r.time === a).length);
  const porTime = times.map(t => {
    const a = at.filter(r => r.time === t), apoio = [...new Set(rows.filter(r => r.time === t && r.apoio).map(r => r.apoio))];
    const med = a.length ? Math.round(a.reduce((s, r) => s + r.diasAberto, 0) / a.length) : 0, mx = Math.max(0, ...a.map(r => r.diasAberto));
    return `<tr>${td(`<b>${e(t)}</b>${apoio.length ? `<br><span style="font-size:11px;color:${C}">com apoio de ${e(apoio.join(', '))}</span>` : ''}`)}${td(a.length, 'text-align:center')}${td(at.length ? Math.round(a.length * 100 / at.length) + '%' : '–', 'text-align:center')}${td(am.filter(r => r.time === t).length, 'text-align:center')}${td(med + ' d', 'text-align:center')}${td(mx + ' d', 'text-align:center')}</tr>`;
  }).join('');
  const antigos = [...at].sort((a, b) => b.diasAberto - a.diasAberto).slice(0, 8);
  const [a, m, d] = hoje.split('-'), dia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(hoje + 'T12:00:00Z'));
  const titulo = `Bloqueios operacionais · ${d}/${m}/${a}`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#FFFFFF;font-family:Rubik,Arial,Helvetica,sans-serif;color:${D}">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#FFFFFF"><tr><td align="center" style="padding:12px 8px">
<table width="680" cellpadding="0" cellspacing="0" style="max-width:680px;width:100%;background:#FFFFFF">
<tr><td style="padding:8px 28px 14px"><table width="100%" cellpadding="0" cellspacing="0"><tr>
  <td valign="middle"><img src="${e(logoUrl)}" width="76" height="76" alt="360 Suítes" style="display:block;border:0"></td>
  <td valign="middle" align="right" style="font-size:12px;color:${C};line-height:1.5">${teste ? `<span style="color:${M};font-weight:600">TESTE</span> · ` : ''}uso interno<br>${e(dia)}</td>
</tr></table></td></tr>
<tr><td style="padding:0 28px"><div style="height:3px;background:${M};line-height:3px;font-size:0">&nbsp;</div></td></tr>
${revisado ? '' : `<tr><td style="padding:14px 28px 0"><div style="border:1px solid ${M};border-radius:6px;padding:10px 12px;font-size:13px;color:${D}"><b style="color:${M}">Não revisado hoje.</b> Números gerados automaticamente, ainda sem a revisão de Relacionamento com Proprietário.</div></td></tr>`}
<tr><td style="padding:18px 28px 0"><div style="font-size:22px;font-weight:600;color:${D}">${titulo}</div>
<div style="font-size:13px;color:${C};padding-top:4px">Problemas operacionais (manutenção, limpeza, reservas, proprietário). Fora: distrato, implantação, locação longa, Housi e Operação Própria/Vabimob.</div></td></tr>
<tr><td style="padding:18px 28px 0"><table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINHA};border-radius:8px;border-collapse:separate"><tr>
${kpi(at.length, 'ativos hoje', M)}${kpi(lib.length, 'liberados hoje')}${kpi(ent.length, 'entram hoje')}${kpi(am.length, 'previsão amanhã')}${kpi(pend.length, 'pendências', pend.length ? M : D).replace(`border-right:1px solid ${LINHA}`, '')}
</tr></table></td></tr>
${sec('Por time responsável', tabela(['Time', 'Ativos', '% do total', 'Amanhã', 'Média aberto', 'Mais antigo'], porTime), 'Times com apoio resolvem juntos (ex.: condomínio = RP contata, Manutenção executa).')}
${sec(`Liberados hoje · ${lib.length}`, lista(lib))}
${sec(`Entram hoje · ${ent.length}`, lista(ent))}
${sec(`Entram amanhã · ${entA.length}`, lista(entA))}
${sec(`Próximos 7 dias · ${p7.length}`, lista(p7))}
${sec(`Pendências · ${pend.length}`, pend.length ? tabela(['Unidade', 'Pendência', 'Quem criou'], pend.map(r => `<tr>${td(`<b>${e(r.un)}</b>`)}${td(e(r.pend), `color:${M}`)}${td(e(nome(r.por)))}</tr>`).join('')) : nenhum, 'O robô cobra quem criou o bloqueio no privado do Slack.')}
${sec('Abertos há mais tempo', antigos.length ? tabela(['Unidade', 'Em aberto', 'Time', 'Nota'], antigos.map(r => `<tr>${td(`<b>${e(r.un)}</b>`)}${td(r.diasAberto + ' d', 'text-align:center')}${td(e(r.time))}${td(e(r.nota.slice(0, 70)))}</tr>`).join('')) : nenhum)}
${painelUrl ? `<tr><td style="padding:24px 28px 0"><a href="${e(painelUrl)}" style="color:${M};font-size:13px;font-weight:600;text-decoration:none">Abrir o painel na planilha →</a></td></tr>` : ''}
<tr><td style="padding:28px 28px 8px"><div style="border-top:1px solid ${LINHA};padding-top:12px;font-size:11px;color:${C};line-height:1.5">Gerado automaticamente${geradoEm ? ' em ' + e(geradoEm) : ''} a partir da planilha de bloqueios (VF). Os avisos detalhados continuam no Slack de cada time.<br>360 Suítes · Relacionamento com Proprietário</div></td></tr>
</table></td></tr></table></body></html>`;
  return { assunto: `${teste ? '[TESTE] ' : ''}${titulo}${revisado ? '' : ' · não revisado'} · ${at.length} ativos`, html, n: { ativos: at.length, liberados: lib.length, entram: ent.length, amanha: am.length, pendencias: pend.length } };
}
