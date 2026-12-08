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
    rows.push({ un, ini, fim, co, nota, mot, por, cat: V(r, 'Categoria'), predio: predio || 'Sem prédio', noites: dias(ini, fim) + 1, time: times[0], apoio: times.slice(1).join(' + '), sit,
      ativoHoje: ini <= hoje && hoje <= fim, ativoAmanha: ini <= amanha && amanha <= fim,
      diasAberto: ini <= hoje ? dias(ini, hoje) + 1 : 0, pend });
  }
  return { rows, excl };
}

// ---------- Indicadores do inventário ativo (planilha "Unidades Ativas Guesty": Status Guesty = Ativa) ----------
// Exceções: Integração (Onboarding) e Saída (Offboarded) não contam como bloqueio do inventário.
export const EXCECOES = ['Onboarding', 'Offboarded'];
export function leInventario(valores) {   // a partir da 3ª linha: A Listing ID · B Nickname · C Status Guesty
  // inventário 360 Suítes = Status Guesty "Ativa", sem Operação Própria (Vabimob: SI, IP, RC). Housi continua.
  const ativas = (valores || []).filter(r => r[0] && String(r[2] || '').trim() === 'Ativa');
  const inv = new Set(ativas.filter(r => !opPropria(r[1], '')).map(r => String(r[0]).trim().toLowerCase()));
  inv.opPropria = ativas.length - inv.size;
  return inv;
}
export function indicadores(valores, inv, hoje) {
  const h = (valores[0] || []).map(x => String(x).trim()), V = (r, k) => String(r[h.indexOf(k)] ?? '').trim();
  const ini = hoje.slice(0, 8) + '01', ult = addDia(hoje.slice(0, 8) + '01', 40).slice(0, 8) + '01', fimMes = addDia(ult, -1);
  const diasMes = dias(ini, fimMes) + 1, hojeU = new Set();
  let noites = 0;
  for (const r of valores.slice(1)) {
    if (!V(r, 'Block ID') || /removid/i.test(V(r, 'Status')) || !inv.has(V(r, 'Listing ID').toLowerCase()) || EXCECOES.includes(V(r, 'Motivo atual (EN)'))) continue;
    const a = V(r, 'Início'), b = V(r, 'Última noite'); if (!a || !b) continue;
    if (a <= hoje && hoje <= b) hojeU.add(V(r, 'Listing ID').toLowerCase());
    const s = a > ini ? a : ini, f = b < fimMes ? b : fimMes; if (s <= f) noites += dias(s, f) + 1;
  }
  const disp = inv.size * diasMes;
  return { inventario: inv.size, opPropria: inv.opPropria || 0, bloqueadasHoje: hojeU.size, pctHoje: inv.size ? hojeU.size * 100 / inv.size : 0, diasMes,
    noitesDisp: disp, noitesBloq: noites, pctNoites: disp ? noites * 100 / disp : 0 };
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

// Motivo da Guesty → nome na tela, o que representa
const MOTIVO = { 'Maintenance': ['Problemas de manutenção', 'conserto ou obra na unidade'], 'Cleaning': ['Limpeza', 'limpeza pesada, unidade suja, enxoval'],
  'Other': ['Outro', 'hóspede/reserva (troca, late/early, prorrogação) e ações comerciais'], 'Owner block': ['Bloqueio do proprietário', 'uso, visita ou vistoria do proprietário'],
  'Do not sell': ['Não vender', 'fora de venda por decisão comercial'], 'Emergency out of order': ['Fora de serviço', 'imprevisto urgente sem data'],
  'Onboarding': ['Integração', 'implantação'], 'Offboarded': ['Saída', 'distrato'], '': ['Sem motivo', 'motivo não preenchido'] };
const motivo = m => MOTIVO[m] || [m, ''];
const titulo1 = s => String(s || '').toLowerCase().replace(/(^|\s|\/)(\S)/g, (x, a, b) => a + b.toUpperCase());
// Compacto: uma linha por motivo + responsável, com as unidades na mesma célula (o e-mail não aceita "expandir")
function compacto(rs, comFim = true) {
  if (!rs.length) return nenhum;
  const g = new Map();
  for (const r of rs) { const k = `${r.mot}|${r.time}`; if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
  const linhas = [...g.entries()].sort((a, b) => b[1].length - a[1].length).map(([k, l]) => {
    const [mot] = k.split('|'), [nm, rep] = motivo(mot), cats = [...new Set(l.map(r => titulo1(r.cat)).filter(Boolean))].join(', ');
    const apoio = [...new Set(l.map(r => r.apoio).filter(Boolean))].join(', ');
    const uns = l.sort((a, b) => a.un.localeCompare(b.un)).map(r => `<b>${e(r.un)}</b>${comFim ? ` <span style="color:${C}">até ${br(r.fim)}</span>` : ` <span style="color:${C}">${br(r.ini)}</span>`}${r.pend ? ` <span style="color:${M}">●</span>` : ''}`).join(' · ');
    return `<tr>${td(`<b>${e(nm)}</b><br><span style="font-size:11px;color:${C}">${e(rep)}${cats ? ' · ' + e(cats) : ''}</span>`, 'width:34%')}${td(`${e(l[0].time)}${apoio ? `<br><span style="font-size:11px;color:${C}">+ ${e(apoio)}</span>` : ''}`, 'width:22%')}${td(`<b>${l.length}</b>`, 'text-align:center;width:6%')}${td(uns, 'font-size:12px;line-height:1.6')}</tr>`;
  }).join('');
  return tabela(['Motivo (Guesty)', 'Responsável', 'Qtd', 'Unidades'], linhas);
}
const fmt = (n, d = 0) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

export function montaEmail({ rows }, { hoje, logoUrl, painelUrl, teste = true, revisado = true, geradoEm = '', ind = null }) {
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
${ind ? kpi(fmt(ind.inventario), 'inventário ativo') + kpi(ind.bloqueadasHoje, 'unidades bloqueadas') + kpi(fmt(ind.pctHoje, 1) + '%', 'do inventário', M) : kpi(at.length, 'ativos hoje', M)}${kpi(lib.length, 'finalizados hoje')}${kpi(am.length, 'previsão amanhã').replace(`border-right:1px solid ${LINHA}`, '')}
</tr></table></td></tr>
${ind ? `<tr><td style="padding:12px 28px 0"><table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F7F8;border-radius:6px"><tr><td style="padding:12px 14px;font-size:13px">
<b>Noites do mês</b> · disponíveis <b>${fmt(ind.noitesDisp)}</b> × bloqueadas <b>${fmt(ind.noitesBloq)}</b> <span style="color:${M};font-weight:600">(${fmt(ind.pctNoites, 1)}%)</span>
<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;background:${LINHA}"><tr><td width="${Math.max(1, Math.min(100, ind.pctNoites)).toFixed(1)}%" style="background:${M};height:8px;font-size:0;line-height:8px">&nbsp;</td><td style="font-size:0">&nbsp;</td></tr></table>
<div style="font-size:11px;color:${C};padding-top:6px">${ind.diasMes} noites × ${fmt(ind.inventario)} unidades ativas. Integração e Saída não contam como bloqueio.</div></td></tr></table></td></tr>` : ''}
${sec(`Ativos hoje · ${at.length}`, compacto(at), 'Bloqueios operacionais em andamento, por motivo e responsável. <span style="color:' + M + '">●</span> = pendência (sem nota, sem motivo ou fora do padrão).')}
${sec(`Finalizados hoje · ${lib.length}`, compacto(lib), 'Liberam a unidade hoje.')}
${sec(`Previsão de ativos futuros · ${entA.length + p7.length}`, compacto([...entA, ...p7], false), 'Entram amanhã e nos próximos 7 dias (data de entrada ao lado da unidade).')}
${painelUrl ? `<tr><td style="padding:24px 28px 0"><a href="${e(painelUrl)}" style="color:${M};font-size:13px;font-weight:600;text-decoration:none">Abrir o painel na planilha →</a></td></tr>` : ''}
<tr><td style="padding:28px 28px 8px"><div style="border-top:1px solid ${LINHA};padding-top:12px;font-size:11px;color:${C};line-height:1.5">Gerado automaticamente${geradoEm ? ' em ' + e(geradoEm) : ''} a partir da planilha de bloqueios (VF). Os avisos detalhados continuam no Slack de cada time.<br>360 Suítes · Relacionamento com Proprietário</div></td></tr>
</table></td></tr></table></body></html>`;
  return { assunto: `${teste ? '[TESTE] ' : ''}${titulo}${revisado ? '' : ' · não revisado'} · ${at.length} ativos`, html, n: { ativos: at.length, liberados: lib.length, entram: ent.length, amanha: am.length, pendencias: pend.length } };
}

// ---------- Manutenção: subcategorias e SLA (base: relatório "Manutenções por categoria", SLA médio da semana) ----------
// [regex na nota, grupo, tipo, SLA médio medido (texto), SLA em dias usado no bloqueio = arredondado para cima, mínimo 1 dia]
export const MNT_SUB = [
  [/fechadura|senha|tranca|porta/, 'Corretiva', 'Fechadura', '3,2h', 1],
  [/internet|wi-?fi|roteador|modem/, 'Corretiva', 'Internet', '3,3 dias (sem. ant.)', 4],
  [/geladeira|freezer|frigobar|eletrodom|micro-?ondas|\btv\b|televis|maquina de lavar|cooktop|fog[aã]o/, 'Corretiva', 'Eletrodoméstico', '9,8h', 1],
  [/preventiva/, 'Outras', 'Preventiva', '4,1h', 1],
  [/distrato|devolu[cç]/, 'Outras', 'Distrato', '43,8h', 2],
  [/pintura/, 'Outras', 'Pintura', '24,9h', 2],
  [/dedetiz|barata/, 'Outras', 'Dedetização', 'sem medição', 2],
  [/higieniz/, 'Outras', 'Higienização', 'sem medição', 2],
];
export const MNT_GERAL = ['Corretiva', 'Geral', '17,4h', 1];
const nrmN = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function manutDe(r) {
  const n = nrmN(r.nota), f = MNT_SUB.find(([re]) => re.test(n));
  const [grupo, tipo, medido, dias] = f ? f.slice(1) : MNT_GERAL;
  return { grupo, tipo, medido, dias };
}
export const ehReforma = r => /REFORMA/.test(String(r.cat || '').toUpperCase());
const ehManut = r => /MANUTEN|VISTORIA/.test(String(r.cat || '').toUpperCase()) || (!r.cat && r.mot === 'Maintenance');

// ---------- SLA por tipo de bloqueio (proposta; dias corridos desde o início do bloqueio) ----------
// dias = prazo para liberar a unidade (ou rever o prazo, nos casos longos). null = sem SLA (decisão do proprietário/comercial).
export const SLA = [
  [/LIMPEZA/, 1, 'Limpeza: liberar no mesmo dia', 'Limpeza'],
  [/LATE CHECKOUT|EARLY CHECK|OCUPADA|PRORROGA/, 1, 'Hóspede: até o check-out combinado', 'Late check-out / early check-in / prorrogação'],
  [/TROCA|ATENDIMENTO|RESERVA/, 2, 'Troca/atendimento: resolver em até 2 dias', 'Troca de unidade / atendimento'],
  [/EMERG/, 2, 'Fora de serviço: plano de ação em até 2 dias', 'Fora de serviço (emergência)'],
  [/REFORMA/, null, 'Reforma: acompanhada em Ativos hoje por subcategoria', 'Reforma', true],
  [/SEM MOB/, 30, 'Sem mobília: cronograma revisto a cada 30 dias', 'Sem mobília'],
  [/CONDOM/, 7, 'Condomínio: retorno do condomínio em até 7 dias', 'Condomínio'],
  [/PROPRIET|LOCA[CÇ][AÃ]O LONGA|VENDA|COMERCIAL/, null, 'Sem SLA: decisão do proprietário ou comercial', 'Proprietário / locação longa / venda / comercial'],
];
const SLA_MOT = { 'Maintenance': 3, 'Cleaning': 1, 'Other': 2, 'Emergency out of order': 2, '': 1 };
export function slaDe(r) {
  if (ehManut(r)) { const m = manutDe(r); return { dias: m.dias, txt: `Manutenção ${m.grupo.toLowerCase()} · ${m.tipo}: SLA médio ${m.medido}` }; }
  const c = String(r.cat || '').toUpperCase();
  for (const [re, d, txt] of SLA) if (re.test(c)) return { dias: d, txt };
  const d = r.mot in SLA_MOT ? SLA_MOT[r.mot] : null;
  return { dias: d, txt: d == null ? 'Sem SLA' : r.mot ? `${motivo(r.mot)[0]}: até ${d} dia(s)` : 'Sem motivo: classificar em 1 dia' };
}
// situação de SLA de um bloqueio ativo: dentro / vence hoje / fora (dias em aberto contam o dia de início)
export function statusSla(r) {
  const { dias, txt } = slaDe(r), aberto = r.diasAberto || 0;
  const st = dias == null ? 'sem SLA' : aberto > dias ? 'fora' : aberto === dias ? 'vence hoje' : 'dentro';
  return { dias, txt, aberto, st, atraso: dias == null ? 0 : Math.max(0, aberto - dias) };
}
export function filaPorTime(at) {
  const resp = respDe, g = new Map();
  for (const r of at) { const t = resp(r); if (!g.has(t)) g.set(t, []); g.get(t).push({ ...r, sla: statusSla(r) }); }
  return [...g.entries()].map(([time, l]) => ({ time, ativos: l.length, fora: l.filter(x => x.sla.st === 'fora'), hoje: l.filter(x => x.sla.st === 'vence hoje'),
    semSla: l.filter(x => x.sla.st === 'sem SLA').length, maisAntigo: Math.max(0, ...l.map(x => x.sla.aberto)) }))
    .sort((a, b) => b.fora.length - a.fora.length || b.ativos - a.ativos);
}

// O que precisa ser feito, por subcategoria (categoria da regra oficial)
export const ACAO = [
  [/LIMPEZA/, 'Governança limpa e libera a unidade'],
  [/LATE CHECKOUT|EARLY CHECK/, 'Ajustar a limpeza ao horário combinado com o hóspede'],
  [/OCUPADA|PRORROGA/, 'Mover a limpeza de saída para o novo check-out'],
  [/TROCA/, 'Confirmar a troca e realocar o hóspede'],
  [/ATENDIMENTO|RESERVA/, 'Resolver a pendência da reserva'],
  [/EMERG/, 'RP define plano de ação com o proprietário'],
  [/REFORMA LONGA/, 'Cronograma da obra e revisão semanal do prazo'],
  [/SEM MOB/, 'Implantação mobilia a unidade'],
  [/REFORMA/, 'Concluir a obra e agendar limpeza pós-obra'],
  [/CONDOM/, 'RP acompanha o condomínio; Manutenção executa se for na unidade'],
  [/MANUTEN/, 'Manutenção executa o reparo'],
  [/VISTORIA/, 'Realizar a vistoria'],
  [/PROPRIET/, 'Uso do proprietário: só acompanhar o fim'],
  [/LOCA[CÇ][AÃ]O LONGA/, 'Locação longa: só acompanhar o contrato'],
  [/VENDA|COMERCIAL/, 'Decisão comercial: só acompanhar'],
];
export const acaoDe = r => ehManut(r) ? ({ Fechadura: 'Trocar ou reparar a fechadura', Internet: 'Restabelecer a internet', 'Eletrodoméstico': 'Reparar ou trocar o eletrodoméstico', Preventiva: 'Executar a preventiva agendada', Distrato: 'Reparos de devolução do distrato', Pintura: 'Executar a pintura', 'Dedetização': 'Aplicar a dedetização', 'Higienização': 'Higienizar (terceirizado)' }[manutDe(r).tipo] || 'Manutenção corretiva: executar o reparo') : (ACAO.find(([re]) => re.test(String(r.cat || '').toUpperCase())) || [])[1] || (r.mot ? 'Classificar a nota (sem subcategoria)' : 'Preencher motivo e nota');
export const subcatDe = r => { if (ehManut(r)) { const m = manutDe(r); return `Manutenção › ${m.grupo} · ${m.tipo}`; } const c = String(r.cat || '').trim(); return c ? c.charAt(0) + c.slice(1).toLowerCase() : 'Sem subcategoria'; };
export function porSubcat(rs) {
  const g = new Map(); for (const r of rs) { const k = subcatDe(r); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
  return [...g.entries()].map(([k, l]) => ({ sub: k, acao: acaoDe(l[0]), resp: RESP(l), qtd: l.length, noites: l.reduce((s, r) => s + (r.noites || 0), 0) }))
    .sort((a, b) => b.qtd - a.qtd || b.noites - a.noites);
}

// ---------- Agregações (e-mail e painel) ----------
// Responsável fixo por motivo da Guesty (vale sobre o time da nota). Outro = assunto de hóspede/reserva.
export const RESP_MOTIVO = { 'Other': 'Reservas / Atendimento' };
// Categoria vence o motivo: reforma longa é obra (Manutenção, regra 1100) e sem mobília é Implantação (regras 1104/1105).
export const RESP_CAT = [[/REFORMA LONGA/, 'Manutenção'], [/SEM MOB/, 'Implantação']];
export const respDe = r => (RESP_CAT.find(([re]) => re.test(String(r.cat || '').toUpperCase())) || [])[1] || RESP_MOTIVO[r.mot] || r.time;
export const RESP = l => [...new Set(l.flatMap(r => respDe(r) !== r.time ? [respDe(r)] : [r.time, ...String(r.apoio || '').split(' + ')]).filter(Boolean))].join(', ');
export function porMotivo(rs) {
  const g = new Map(); for (const r of rs) { if (!g.has(r.mot)) g.set(r.mot, []); g.get(r.mot).push(r); }
  return [...g.entries()].map(([k, l]) => ({ mot: k, nome: motivo(k)[0], rep: motivo(k)[1], qtd: l.length, noites: l.reduce((s, r) => s + (r.noites || 0), 0), resp: RESP(l), pend: l.filter(r => r.pend).length }))
    .sort((a, b) => b.qtd - a.qtd || b.noites - a.noites);
}
export function porPredio(rs) {
  const g = new Map(); for (const r of rs) { if (!g.has(r.predio)) g.set(r.predio, []); g.get(r.predio).push(r); }
  return [...g.entries()].map(([k, l]) => ({ predio: k, qtd: l.length, noites: l.reduce((s, r) => s + (r.noites || 0), 0), motivos: [...new Set(l.map(r => motivo(r.mot)[0]))].join(', '), resp: RESP(l) }))
    .sort((a, b) => b.qtd - a.qtd || b.noites - a.noites);
}
export function situacao(rows) {
  return { at: rows.filter(r => r.ativoHoje), lib: rows.filter(r => r.sit === 'Libera hoje'), ent: rows.filter(r => r.sit === 'Entra hoje'),
    am: rows.filter(r => r.ativoAmanha), fut: rows.filter(r => ['Entra amanhã', 'Próximos 7 dias'].includes(r.sit)) };
}

// ---------- Versão simples (para bater o olho) ----------
export function montaEmailSimples({ rows }, { hoje, logoUrl, painelUrl, teste = true, revisado = true, geradoEm = '', ind = null }) {
  const am = rows.filter(r => r.ativoAmanha), ent = rows.filter(r => r.sit === 'Entra hoje'), at = rows.filter(r => r.ativoHoje), lib = rows.filter(r => r.sit === 'Libera hoje'), fut = rows.filter(r => ['Entra amanhã', 'Próximos 7 dias'].includes(r.sit));
  const [a, m, d] = hoje.split('-'), dia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(hoje + 'T12:00:00Z'));
  const porMot = rs => { const g = new Map(); for (const r of rs) { if (!g.has(r.mot)) g.set(r.mot, []); g.get(r.mot).push(r); } return [...g.entries()].sort((x, y) => y[1].length - x[1].length); };
  const resp = l => RESP(l).split(', ').join(' · ');
  const max = Math.max(1, ...porMot(at).map(([, l]) => l.length));
  const grafico = porMot(at).map(([k, l]) => `<tr><td style="padding:5px 8px 5px 0;font-size:13px;white-space:nowrap;width:30%">${e(motivo(k)[0])}</td>
<td style="padding:5px 0"><table width="100%" cellpadding="0" cellspacing="0"><tr><td width="${Math.max(3, l.length * 100 / max).toFixed(0)}%" style="background:${M};height:14px;border-radius:2px;font-size:0">&nbsp;</td><td style="padding-left:8px;font-size:13px;font-weight:600;white-space:nowrap">${l.length}</td></tr></table></td>
<td style="padding:5px 0 5px 10px;font-size:11px;color:${C};width:30%">${e(resp(l))}</td></tr>`).join('');
  const thS = cols => `<tr>${cols.map((c, i) => `<th align="${i > 1 ? 'center' : 'left'}" style="padding:6px;border-bottom:2px solid ${D};font-size:10.5px;color:${C};text-transform:uppercase;letter-spacing:.3px">${c}</th>`).join('')}</tr>`;
  const tdS = (x, al = 'left', extra = '') => `<td align="${al}" style="padding:7px 6px;border-bottom:1px solid ${LINHA};font-size:12.5px;vertical-align:top;${extra}">${x}</td>`;
  const tabMot = rs => !rs.length ? nenhum : `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${thS(['Motivo (Guesty)', 'Responsáveis pela tratativa', 'Qtd', 'Noites'])}${porMotivo(rs).map(g =>
    `<tr>${tdS(`<b>${e(g.nome)}</b>${g.pend ? ` <span style="color:${M}">●</span>` : ''}<br><span style="font-size:11px;color:${C}">${e(g.rep)}</span>`, 'left', 'width:38%')}${tdS(e(g.resp), 'left', 'width:36%')}${tdS(`<b>${g.qtd}</b>`, 'center')}${tdS(fmt(g.noites), 'center')}</tr>`).join('')}</table>`;
  const tabPredio = rs => !rs.length ? nenhum : `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${thS(['Edifício', 'Responsáveis pela tratativa', 'Bloqueios', 'Noites'])}${porPredio(rs).map(g =>
    `<tr>${tdS(`<b>${e(g.predio)}</b><br><span style="font-size:11px;color:${C}">${e(g.motivos)}</span>`, 'left', 'width:38%')}${tdS(e(g.resp), 'left', 'width:36%')}${tdS(`<b>${g.qtd}</b>`, 'center')}${tdS(fmt(g.noites), 'center')}</tr>`).join('')}</table>`;
  const bloco = (titulo, rs, sub, corpo = tabMot(rs)) => `<tr><td style="padding:22px 28px 0"><div style="font-size:14px;font-weight:600">${titulo} <span style="color:${C};font-weight:400">· ${rs.length}</span></div>
<div style="font-size:11px;color:${C};padding:2px 0 8px">${sub}</div>${corpo}</td></tr>`;
  const cx = (n, l, cor = D) => `<td width="33%" align="center" style="padding:14px 6px;border:1px solid ${LINHA};border-radius:8px"><div style="font-size:26px;font-weight:600;color:${cor};line-height:1">${n}</div><div style="font-size:11px;color:${C};padding-top:6px">${l}</div></td>`;
  const big = (n, l, cor = D) => `<td width="33%" align="center" style="padding:14px 4px"><div style="font-size:28px;font-weight:600;color:${cor};line-height:1">${n}</div><div style="font-size:12px;color:${C};padding-top:6px">${l}</div></td>`;
  const fila = filaPorTime(at);
  const sem = fila.length ? '' : nenhum;
  const linhaTime = f => `<tr>${tdS(`<b>${e(f.time)}</b>`, 'left', 'width:34%')}${tdS(f.ativos, 'center')}${tdS(f.fora.length ? `<b style="color:${M}">${f.fora.length}</b>` : '0', 'center')}${tdS(f.hoje.length, 'center')}${tdS(f.maisAntigo + ' d', 'center')}</tr>`;
  const atrasados = fila.filter(f => f.fora.length).map(f => `<div style="font-size:12.5px;line-height:1.6;padding:6px 0;border-top:1px solid ${LINHA}"><b>${e(f.time)}</b> <span style="color:${C}">· ${f.fora.length} fora do SLA</span><br>${
    f.fora.sort((x, y) => y.sla.atraso - x.sla.atraso).slice(0, 8).map(x => `${e(x.un)} <span style="color:${C}">(${x.sla.aberto} d de ${x.sla.dias} d · ${e(motivo(x.mot)[0])})</span>`).join(' · ')}${f.fora.length > 8 ? ` <span style="color:${C}">+ ${f.fora.length - 8} no painel</span>` : ''}</div>`).join('');
  const ataque = `<tr><td style="padding:22px 28px 0"><div style="font-size:14px;font-weight:600">Como atacar hoje: fila por time e SLA</div>
<div style="font-size:11px;color:${C};padding:2px 0 8px">Cada time trata os seus. Fora do SLA = aberto há mais dias que o prazo do tipo de bloqueio (tabela de SLA sugerido logo abaixo).</div>
${sem}
${atrasados ? `<div style="padding-top:4px;font-size:13px;font-weight:600">Prioridade: fora do SLA</div>${atrasados}` : `<div style="font-size:13px;color:${C}">Nenhum bloqueio fora do SLA hoje.</div>`}
<div style="padding-top:12px;font-size:13px;font-weight:600">SLA sugerido (base do "fora do SLA")</div>
<div style="font-size:11px;color:${C};padding:2px 0 6px">Prazo em dias corridos desde o início do bloqueio. Passou do prazo = fora do SLA.</div>
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${thS(['Tipo de bloqueio', 'O que se espera', 'SLA'])}${[MNT_GERAL, ...MNT_SUB.map(x => x.slice(1))].map(([g, t, med, dd]) => `<tr>${tdS(`<b>Manutenção › ${g} · ${t}</b>`, 'left', 'width:38%')}${tdS(`SLA médio medido: ${e(med)}`, 'left', `color:${C}`)}${tdS(`${dd} ${dd === 1 ? 'dia' : 'dias'}`, 'center', 'white-space:nowrap')}</tr>`).join('')}${SLA.map(([, dd, txt, nome]) => `<tr>${tdS(`<b>${e(nome)}</b>`, 'left', 'width:38%')}${tdS(e(txt.replace(/^[^:]*:\s*/, '')), 'left', `color:${C}`)}${tdS(dd == null ? 'sem SLA' : `${dd} ${dd === 1 ? 'dia' : 'dias'}`, 'center', 'white-space:nowrap')}</tr>`).join('')}<tr>${tdS('<b>Sem motivo ou sem nota</b>', 'left')}${tdS('quem criou classifica o bloqueio', 'left', `color:${C}`)}${tdS('1 dia', 'center')}</tr></table></td></tr>`;
  const tabUn = (cab, rs, cols) => !rs.length ? nenhum : `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${thS(cab)}${rs.map(r => `<tr>${cols(r).map((c, k) => tdS(c, k > 2 ? 'center' : 'left', k === 0 ? 'white-space:nowrap' : '')).join('')}</tr>`).join('')}</table>`;
  const sec = (tit, n, sub, corpo) => `<tr><td style="padding:22px 28px 0"><div style="font-size:14px;font-weight:600">${tit} <span style="color:${C};font-weight:400">· ${n}</span></div><div style="font-size:11px;color:${C};padding:2px 0 8px">${sub}</div>${corpo}</td></tr>`;
  const sub = r => `${e(subcatDe(r))}`, rp = r => e(respDe(r));
  const comSla = at.map(r => ({ ...r, s: statusSla(r) }));
  const foraSla = comSla.filter(r => r.s.st === 'fora').sort((x, y) => y.s.atraso - x.s.atraso);
  const acima7 = comSla.filter(r => r.s.aberto > 7 && !ehReforma(r)).sort((x, y) => y.s.aberto - x.s.aberto);
  const secFin = sec('Finalizam hoje', lib.length, 'Unidades que saem do bloqueio e voltam para venda hoje.',
    tabUn(['Unidade', 'Subcategoria', 'Responsável', 'Noites'], [...lib].sort((x, y) => x.un.localeCompare(y.un)), r => [`<b>${e(r.un)}</b>`, sub(r), rp(r), r.noites]));
  const slaRow = (nome, txt, dd) => `<tr>${tdS(`<b>${e(nome)}</b>`, 'left', 'width:42%')}${tdS(e(txt), 'left', `color:${C}`)}${tdS(dd == null ? 'sem SLA' : `${dd} ${dd === 1 ? 'dia' : 'dias'}`, 'center', 'white-space:nowrap')}</tr>`;
  const gabSla = `<div style="font-size:12px;font-weight:600;padding:0 0 4px">Prazo por tipo de bloqueio</div><div style="font-size:11px;color:${C};padding:0 0 6px">Dias corridos desde o início do bloqueio. Manutenção: SLA médio do relatório de manutenções da semana, arredondado para cima em dias (mínimo 1).</div>
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:14px">${thS(['Tipo de bloqueio', 'O que se espera', 'SLA'])}${[MNT_GERAL, ...MNT_SUB.map(x => x.slice(1))].map(([g, t, med, dd]) => slaRow(`Manutenção › ${g} · ${t}`, `SLA médio medido: ${med}`, dd)).join('')}${SLA.filter(x => !x[4]).map(([, dd, txt, nome]) => slaRow(nome, txt.replace(/^[^:]*:\s*/, ''), dd)).join('')}${slaRow('Sem motivo ou sem nota', 'quem criou classifica o bloqueio', 1)}</table>`;
  const secSla = sec('SLA: prazos e bloqueios atrasados', `${foraSla.length} atrasados`, 'Aberto há mais dias que o SLA do tipo de bloqueio. Do mais atrasado para o menos. Reformas ficam fora (acompanhadas em Ativos hoje por subcategoria).',
    gabSla + `<div style="font-size:12px;font-weight:600;padding:4px 0 0">Atrasados, por time responsável</div>` + (!foraSla.length ? nenhum : [...new Set(foraSla.map(respDe))].map(t => ({ t, rs: foraSla.filter(r => respDe(r) === t) })).sort((x, y) => y.rs.length - x.rs.length)
      .map(({ t, rs }) => `<div style="margin:12px 0 4px"><span style="display:inline-block;background:${M};color:#fff;font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:10px">${e(t)}</span> <span style="font-size:11.5px;color:${C}">${rs.length} ${rs.length === 1 ? 'bloqueio' : 'bloqueios'} para verificar e tratar</span></div>
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${thS(['Unidade', 'Subcategoria e nota', 'Aberto', 'SLA'])}${rs.map(r => `<tr>${tdS(`<b>${e(r.un)}</b>`, 'left', 'white-space:nowrap;width:24%')}${tdS(`${sub(r)}<div style="font-size:11.5px;color:${C};padding-top:2px">${r.nota ? e(r.nota) : `<i style="color:${M}">sem nota</i>`}</div>`, 'left')}${tdS(`<b style="color:${M}">${r.s.aberto} d</b>`, 'center', 'white-space:nowrap')}${tdS(`${r.s.dias} d`, 'center', 'white-space:nowrap')}</tr>`).join('')}</table>`).join('')));
  const secSub = sec('Ativos hoje por subcategoria', at.length, 'O que precisa ser feito em cada tipo de bloqueio e quem faz.',
    !at.length ? nenhum : `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${thS(['Subcategoria', 'O que fazer', 'Responsável', 'Qtd', 'Noites'])}${porSubcat(at).map(g => `<tr>${tdS(`<b>${e(g.sub)}</b>`, 'left', 'width:22%')}${tdS(e(g.acao), 'left', `color:${C};width:34%`)}${tdS(e(g.resp), 'left', 'width:26%')}${tdS(`<b>${g.qtd}</b>`, 'center')}${tdS(fmt(g.noites), 'center')}</tr>`).join('')}</table>`);
  const sec7 = sec('Bloqueados há mais de 7 dias', acima7.length, 'Bloqueios ativos abertos há mais de 7 dias, do mais antigo para o mais novo.',
    tabUn(['Unidade', 'Subcategoria', 'Responsável', 'Aberto', 'Até'], acima7, r => [`<b>${e(r.un)}</b>`, sub(r), rp(r), `${r.s.aberto} d`, `${br(r.fim)}/${r.fim.slice(2, 4)}`]));
  const titulo = `Bloqueios | ${d}/${m}/${a}`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#FFFFFF;font-family:Rubik,Arial,Helvetica,sans-serif;color:${D}">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:12px 8px"><table width="620" cellpadding="0" cellspacing="0" style="max-width:620px;width:100%">
<tr><td style="padding:8px 28px"><table width="100%" cellpadding="0" cellspacing="0"><tr><td><img src="${e(logoUrl)}" width="76" height="76" alt="360 Suítes" style="display:block;border:0"></td>
<td align="right" style="font-size:12px;color:${C}">${teste ? `<b style="color:${M}">TESTE</b> · ` : ''}${e(dia)}, ${d}/${m}</td></tr></table></td></tr>
${revisado ? '' : `<tr><td style="padding:6px 28px 0;font-size:12px;color:${M}"><b>Não revisado hoje.</b></td></tr>`}
<tr><td style="padding:14px 28px 0"><div style="font-size:20px;line-height:1.35;font-weight:600">${ind ? `Hoje, <span style="color:${M}">${ind.bloqueadasHoje} de ${fmt(ind.inventario)} unidades</span> estão bloqueadas (${fmt(ind.pctHoje, 1)}%).` : `${at.length} bloqueios ativos hoje.`}</div>
</td></tr>
<tr><td style="padding:16px 28px 0"><table width="100%" cellpadding="0" cellspacing="6" style="border-collapse:separate">
<tr>${cx(ind ? fmt(ind.inventario) : '–', 'inventário ativo 360 Suítes')}${cx(ind ? ind.bloqueadasHoje : at.length, 'unidades bloqueadas', M)}${cx(ind ? fmt(ind.pctHoje, 1) + '%' : '–', 'do inventário bloqueado', M)}</tr>
<tr>${cx(ent.length, 'iniciados hoje')}${cx(lib.length, 'finalizados hoje')}${cx(am.length, 'previsão de ativos amanhã')}</tr></table></td></tr>
${ind ? `<tr><td style="padding:12px 28px 0"><table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F7F8;border-radius:8px"><tr><td style="padding:14px 16px">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:13px;font-weight:600">Noites do mês</td><td align="right" style="font-size:13px"><span style="color:${C}">disponíveis</span> <b>${fmt(ind.noitesDisp)}</b> &nbsp;×&nbsp; <span style="color:${C}">bloqueadas</span> <b style="color:${M}">${fmt(ind.noitesBloq)}</b></td></tr></table>
<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px;background:${LINHA};border-radius:4px"><tr><td width="${Math.max(1, Math.min(100, ind.pctNoites)).toFixed(1)}%" style="background:${M};height:12px;border-radius:4px;font-size:0;line-height:12px">&nbsp;</td><td style="font-size:0">&nbsp;</td></tr></table>
<div style="font-size:11px;color:${C};padding-top:6px">${fmt(ind.pctNoites, 1)}% das noites do mês bloqueadas · ${ind.diasMes} noites × ${fmt(ind.inventario)} unidades</div></td></tr></table></td></tr>` : ''}
${secFin}
${secSla}
${sec7}
${secSub}
${bloco('Edifícios', at, 'Bloqueios ativos hoje por prédio, do maior para o menor.', tabPredio(at))}
${bloco('Previsão de ativos futuros', fut, 'Entram amanhã e nos próximos 7 dias.')}
${painelUrl ? `<tr><td style="padding:22px 28px 0"><a href="${e(painelUrl)}" style="color:${M};font-size:13px;font-weight:600;text-decoration:none">Ver as unidades e o histórico no painel →</a></td></tr>` : ''}
<tr><td style="padding:24px 28px 8px;font-size:11px;color:${C};line-height:1.5;border-top:1px solid ${LINHA}">Inventário 360 Suítes: unidades com status Ativa na Guesty${ind?.opPropria ? `, sem as ${ind.opPropria} unidades de Operação Própria (Vabimob)` : ', sem Operação Própria (Vabimob)'}. Tabelas operacionais sem Housi e Operação Própria. Integração e Saída não contam como bloqueio.${geradoEm ? ' Gerado em ' + e(geradoEm) + '.' : ''}<br>360 Suítes · Relacionamento com Proprietário</td></tr>
</table></td></tr></table></body></html>`;
  return { assunto: `${teste ? '[TESTE] ' : ''}${titulo}${revisado ? '' : ' (não revisado)'}`, html, n: { ativos: at.length, liberados: lib.length, futuros: fut.length } };
}

// ---------- Painel na planilha (Bloqueios_por_tipo): visão do dia + base + histórico ----------
const brd = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
export const CAB_HIST = ['Data', 'Inventário ativo', 'Unidades bloqueadas', '% bloqueado', 'Noites bloqueadas no mês', '% das noites do mês', 'Iniciados no dia', 'Finalizados no dia'];
export function montaPainel({ rows }, { hoje, ind = null, geradoEm = '' }) {
  const { at, lib, ent, am, fut } = situacao(rows), p = (n, d) => (d ? Math.round(n * 1000 / d) / 10 : 0), pc = (n, d) => `${fmt(p(n, d), 1)}%`;
  const resp = respDe;
  // Resumo: números do dia + o que cada time tem para tratar
  const R = [[`Bloqueios | ${brd(hoje)}`], [`Atualizado em ${geradoEm}. Inventário 360 Suítes (sem Operação Própria/Vabimob). Integração e Saída não contam como bloqueio.`], [],
    ['Inventário ativo', 'Unidades bloqueadas', '% bloqueado', 'Noites bloqueadas no mês', '% das noites', 'Iniciados hoje', 'Finalizados hoje', 'Ativos amanhã'],
    [ind?.inventario ?? '', ind?.bloqueadasHoje ?? '', ind ? pc(ind.bloqueadasHoje, ind.inventario) : '', ind?.noitesBloq ?? '', ind ? pc(ind.noitesBloq, ind.noitesDisp) : '', ent.length, lib.length, am.length],
    [], ['O que cada time tem para tratar'], ['Responsável', 'Ativos hoje', 'Fora do SLA', 'Vencem hoje', 'Mais antigo (dias)', 'Finalizados hoje', 'Entram em 7 dias', 'Com pendência']];
  const fila = filaPorTime(at), times = [...new Set([...at, ...lib, ...fut].map(resp))];
  times.map(t => { const f = l => l.filter(r => resp(r) === t), q = fila.find(x => x.time === t);
    return [t, f(at).length, q ? q.fora.length : 0, q ? q.hoje.length : 0, q ? q.maisAntigo : 0, f(lib).length, f(fut).length, f(at).filter(r => r.pend).length]; })
    .sort((a, b) => b[2] - a[2] || b[1] - a[1]).forEach(l => R.push(l));
  R.push(['Total', at.length, fila.reduce((s, q) => s + q.fora.length, 0), fila.reduce((s, q) => s + q.hoje.length, 0), '', lib.length, fut.length, at.filter(r => r.pend).length]);
  R.push([], ['SLA sugerido por tipo de bloqueio (base do "fora do SLA")'], ['Tipo de bloqueio', 'SLA (dias corridos)', 'O que se espera']);
  [MNT_GERAL, ...MNT_SUB.map(x => x.slice(1))].forEach(([g, t, med, d]) => R.push([`Manutenção › ${g} · ${t}`, d, `SLA médio medido: ${med}`]));
  SLA.filter(x => !x[4]).forEach(([, d, txt, nome]) => R.push([nome, d == null ? 'sem SLA' : d, txt]));
  R.push(['Sem motivo ou sem nota', 1, 'Quem criou classifica o bloqueio em 1 dia']);
  // Painel diário: por motivo, edifícios e próximos dias
  const L = [[`Painel do dia | ${brd(hoje)}`], []];
  const bloco = (t, cab, linhas) => { L.push([t]); L.push(cab); linhas.forEach(l => L.push(l)); if (!linhas.length) L.push(['Nenhum']); L.push([]); };
  bloco(`Ativos hoje por motivo · ${at.length}`, ['Motivo', 'Responsável pela tratativa', 'Bloqueios', 'Noites'], porMotivo(at).map(g => [g.nome, g.resp, g.qtd, g.noites]));
  bloco('Edifícios com mais bloqueios hoje', ['Edifício', 'Responsável pela tratativa', 'Bloqueios', 'Noites'], porPredio(at).slice(0, 10).map(g => [g.predio, g.resp, g.qtd, g.noites]));
  bloco(`Finalizados hoje · ${lib.length}`, ['Motivo', 'Responsável pela tratativa', 'Bloqueios', 'Noites'], porMotivo(lib).map(g => [g.nome, g.resp, g.qtd, g.noites]));
  bloco(`Próximos 7 dias · ${fut.length}`, ['Motivo', 'Responsável pela tratativa', 'Bloqueios', 'Noites'], porMotivo(fut).map(g => [g.nome, g.resp, g.qtd, g.noites]));
  const ordem = { 'Libera hoje': 1, 'Entra hoje': 2, 'Em andamento': 3, 'Entra amanhã': 4, 'Próximos 7 dias': 5 };
  const base = [['Responsável', 'SLA', 'Em aberto (dias)', 'Prazo SLA (dias)', 'Situação', 'Unidade', 'Edifício', 'Início', 'Fim', 'Noites', 'Motivo', 'Pendência', 'Nota'],
    ...[...rows].map(r => ({ r, s: r.ativoHoje ? statusSla(r) : null }))
      .sort((a, b) => resp(a.r).localeCompare(resp(b.r)) || (b.s?.atraso || 0) - (a.s?.atraso || 0) || (ordem[a.r.sit] || 9) - (ordem[b.r.sit] || 9) || a.r.un.localeCompare(b.r.un))
      .map(({ r, s }) => [resp(r), s ? s.st : '', s ? s.aberto : '', s ? (s.dias ?? 'sem SLA') : '', r.sit, r.un, r.predio, brd(r.ini), brd(r.fim), r.noites, motivo(r.mot)[0], r.pend || '', r.nota])];
  const hist = [brd(hoje), ind?.inventario ?? '', ind?.bloqueadasHoje ?? '', ind ? +(p(ind.bloqueadasHoje, ind.inventario) / 100).toFixed(4) : '', ind?.noitesBloq ?? '', ind ? +(p(ind.noitesBloq, ind.noitesDisp) / 100).toFixed(4) : '', ent.length, lib.length];
  return { resumo: R, painel: L, base, hist };
}
