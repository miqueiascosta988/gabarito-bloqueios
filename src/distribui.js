// Distribui os bloqueios da VF para as abas dos times na Bloqueios_por_tipo, já enxutos:
// 1) vigência: em curso hoje ou começando nos próximos N dias; 2) filtro de nickname; 3) Segmento → aba(s) do time.
import { nrm } from './gabarito.js';
import { addDia } from './config.js';
import { foraDoGov } from './gov.js';

// Prédios que o GOV não atende: ficam fora da aba Limpeza (mesma lista do aviso de repasse)
const EXCLUIR_GOV = (process.env.GOV_EXCLUIR_PREDIOS || 'IP,RC,SI').split(',').map(x => x.trim().toUpperCase()).filter(Boolean);

// Palavras-chave: "*" no fim = prefixo (vendid* pega vendida/vendido); sem "*" = palavra inteira (porta ≠ portaria).
const R = (...ks) => ks;
export const SEGMENTOS = [
  // PRIORIDADE MÁXIMA: check-in sujo vai sempre para o GOV programar a limpeza (vence distrato, troca, reservas…)
  { seg: 'Limpeza', kw: R('check-in sujo', 'check-in suja', 'check in sujo', 'check in suja', 'checkin sujo', 'checkin suja', 'check-in sujeira', 'checkin com sujeira', 'check-in com sujeira') },
  { seg: 'Distrato', ex: R('possivel troca', 'troca*'), kw: R('distrato*', 'dsitrato*', 'churn*', 'chrun*', 'saindo da base', 'saindo da gestao', 'fora da base', 'termino de contrato', 'vencimento do contrato'), motivo: ['offboarded', 'deactivated'] },
  { seg: 'Reservas', kw: R('reserva cancelada', 'arrumar reserva', 'troca', 'troca de uh', 'realocac*', 'realocad*', 'late check*', 'late-check*',
      'early check*', 'early-check*', 'prorrog*', 'uh ocupada', 'unidade ocupada', 'hospede*', 'overbooking'),
    // "troca da fechadura/colchão…" é manutenção, não troca de hóspede
    ex: R('fechadura*', 'colchao*', 'lampada*', 'enxova*', 'chuveiro*', 'torneira*', 'tomada*', 'persiana*', 'cortina*', 'proprietari*') },  // hóspede-proprietário é Proprietário
  { seg: 'Fotos', kw: R('foto*') },
  // venda (em processo ou concluída) é "Não vender", não Saída
  { seg: 'Venda', kw: R('vendid*', 'venda', 'processo de venda', 'venda concluida', 'venda do imovel') },
  // moradia / mensalista / locação (Não vender ou Outro): aba Locação longa
  { seg: 'Locação longa', kw: R('mensalist*', 'moradia', 'morador*', 'locacao*', 'locad*', 'aluguel*', 'long stay*', 'longstay*', 'quinto andar', 'urbanstay', 'olx', 'contrato de'),
    ex: R('limpeza*', 'saida*', 'sujo*', 'suja*', 'repasse*') },  // limpeza após saída de mensalista é do GOV
  { seg: 'Comercial', kw: R('comercia*', 'prospecc*', 'marketing', 'mkt', 'evento*', 'diretora', 'investidor*') },
  { seg: 'Implantação', kw: R('implantac*', 'onboarding', 'setup', 'configurac*'), motivo: ['onboarding'] },
  { seg: 'Condomínio', kw: R('condominio*', 'portaria', 'sindic*', 'administradora') },
  { seg: 'MNT-Fechadura', kw: R('fechadura*', 'senha*', 'livvi') },
  { seg: 'MNT-Ar Condicionado', kw: R('ar condicionado', 'ar cond', 'a/c', 'ar vazando') },
  { seg: 'MNT-Dedetização', kw: R('dedetiza*', 'detetiza*', 'barata*', 'cupim*', 'praga*') },
  { seg: 'MNT-Preventiva', kw: R('preventiv*', 'higieniza*') },
  { seg: 'Limpeza', kw: R('limpeza*', 'sujo*', 'suja*', 'governanca'), motivo: ['cleaning'] },
  { seg: 'Visita', kw: R('visita*', 'vistoria*', 'corretor*', 'quinto andar'), motivo: ['owner', 'owner block'], dono: true },
  { seg: 'MNT-Corretiva', kw: R('manutenc*', 'reparo*', 'vazament*', 'vazando', 'infiltra*', 'quebrad*', 'reforma*', 'pintura*', 'eletri*', 'desentup*', 'entupi*',
      'torneira*', 'chuveiro*', 'tv', 'geladeira*', 'frigobar*', 'sofa*', 'porta', 'portas', 'janela*', 'persiana*', 'colchao*', 'cama', 'camas', 'obra', 'obras',
      'luz', 'enel', 'gas', 'internet', 'wi-fi', 'wifi', 'cooktop*', 'mofo*', 'conserto*', 'hidraul*', 'freezer*', 'microondas', 'fogao*'),
    motivo: ['maintenance', 'emergency out of order'] },
  // sem palavra-chave, mas motivo Não vender: unidade fora da venda por moradia/locação
  { seg: 'Locação longa', kw: [], motivo: ['do not sell'] },
  { seg: 'Housi', kw: R('housi*') },
];
const DONO = ['proprietari*', 'prop.', 'prop', 'owner'];
// Segmento → aba(s) da Bloqueios_por_tipo
export const ABAS = {
  'Distrato': ['Distrato'], 'Reservas': ['Reservas'], 'Fotos': ['Implantação'], 'Venda': ['Proprietário'], 'Comercial': ['Comercial'], 'Implantação': ['Implantação', 'Proprietário'],
  'Condomínio': ['Proprietário'], 'MNT-Fechadura': ['Manutenção'], 'MNT-Ar Condicionado': ['Manutenção'], 'MNT-Dedetização': ['Manutenção'],
  'MNT-Preventiva': ['Manutenção'], 'MNT-Corretiva': ['Manutenção'], 'Limpeza': ['Limpeza'], 'Visita': ['Proprietário'],
  'Housi': ['Sem classificação'], 'Locação longa': ['Locação longa'], 'Sem classificação': ['Sem classificação'],
};

export const aguardaProprietario = nota => /aguardando (o )?propriet/.test(nrm(nota));

const esc = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const rx = k => k.endsWith('*') ? new RegExp(`(^|[^a-z0-9])${esc(k.slice(0, -1))}`) : new RegExp(`(^|[^a-z0-9])${esc(k)}($|[^a-z0-9])`);
const CACHE = new Map(); const tem = (t, k) => { if (!CACHE.has(k)) CACHE.set(k, rx(k)); return CACHE.get(k).test(t); };

export function segmento(nota, motivo) {
  const t = nrm(nota).replace(/\s+/g, ' '), m = nrm(motivo).trim();
  const mnt = SEGMENTOS.find(s => s.seg === 'MNT-Corretiva');
  for (const s of SEGMENTOS) {
    const k = s.kw.find(k => tem(t, k));
    if (k && s.ex && s.ex.some(e => tem(t, e))) continue;
    if (k) return { seg: s.seg, porque: `nota: ${k.replace('*', '')}` };
    if (s.motivo && s.motivo.includes(m)) return { seg: s.seg, porque: `motivo: ${motivo}` };
    if (s.dono && DONO.some(k => tem(t, k)) && !mnt.kw.some(k => tem(t, k))) return { seg: s.seg, porque: 'proprietário sem manutenção' };
  }
  return { seg: 'Sem classificação', porque: 'sem palavra-chave' };
}

export const opPropria = (un, predio, txt = '') => /^(SI|IP|RC)\d/i.test(String(un || '').trim()) || /^\s*(SI|IP|RC)\s*-/i.test(String(predio || '')) || /vabimob/i.test(txt);
export function nicknameValido(n) {
  const s = String(n || '').trim(), u = s.toUpperCase();
  if (/\bVIRT(UAL)?\b|^VIRT/.test(u)) return false;     // unidades virtuais não são físicas
  if (/^HT/.test(u)) return true;                       // regra principal: HT sempre fica
  if (/OFF|DISTRATO/.test(u)) return true;             // unidades off/distrato ficam
  if (s.length < 4) return false;
  if (/^(BC|HF)/.test(u)) return false;
  return true;
}

// linhas = valores da VF (Bloqueios!A2:AU, formatados). Colunas como no QUERY antigo das abas:
const C = { id: 0, housi: 4, ativo: 5, un: 2, predio: 3, ini: 6, fim: 7, noites: 9, nota: 10, motivo: 11, status: 17, por: 20, em: 21, tipo: 32, situacao: 27, time: 35, alerta: 42, sev: 43, trat: 46 };
export const HEAD = ['Block ID', 'Unidade', 'Prédio (tag)', 'Início', 'Última noite', 'Noites', 'Nota (Guesty)', 'Criado por', 'Criado em', 'Tipo interno', 'Status',
  'Situação temporal', 'Time responsável', 'Alerta', 'Severidade', 'Status do tratamento', 'Segmento'];

export function distribui({ linhas, hoje, diasAntes = 3 }) {
  const limite = addDia(hoje, diasAntes), d = v => String(v ?? '').trim().slice(0, 10);
  const cont = { total: 0, housi: 0, opPropria: 0, foraGov: 0, removido: 0, fimPassado: 0, inicioFuturo: 0, inativo: 0, nickname: 0, mantidos: 0 }, porAba = {}, porSeg = {};
  for (const r of linhas) {
    if (!r || !r[C.id]) continue;
    cont.total++;
    const ini = d(r[C.ini]), fim = d(r[C.fim]);
    const { seg } = segmento(r[C.nota], r[C.motivo]);
    // bloqueio que já não existe mais na Guesty (removido) ou encerrado não é trabalho de ninguém
    if (/^(removido|encerrado)/i.test(String(r[C.status]).trim())) { cont.removido++; continue; }
    if (fim && fim < hoje) { cont.fimPassado++; continue; }
    // Distrato: o início é o dia em que a unidade sai da operação; o time precisa ver todas as saídas programadas
    if (ini && ini > limite && seg !== 'Distrato') { cont.inicioFuturo++; continue; }
    // listing desativado na Guesty = unidade fora da operação (distrato já concluído): não é trabalho de nenhum time
    if (String(r[C.ativo]).trim().toLowerCase().startsWith('n')) { cont.inativo++; continue; }
    if (!nicknameValido(r[C.un])) { cont.nickname++; continue; }
    // fora do escopo 360: Housi (coluna Housi ou tag) e Operação Própria/Vabimob (prédios SI, IP, RC)
    if (String(r[C.housi]).trim() === 'Sim' || /housi/i.test(String(r[C.predio]))) { cont.housi++; continue; }
    if (opPropria(r[C.un], r[C.predio], `${r[C.nota]} ${r[C.por]}`)) { cont.opPropria++; continue; }
    cont.mantidos++;
    porSeg[seg] = (porSeg[seg] || 0) + 1;
    const sit = ini > hoje ? 'Começa em breve' : 'Em curso';
    const linha = [r[C.id], r[C.un], r[C.predio], ini, fim, r[C.noites], r[C.nota], r[C.por], d(r[C.em]), r[C.tipo], r[C.status], sit, r[C.time], r[C.alerta], r[C.sev], r[C.trat], seg]
      .map(v => v ?? '');
    // "AGUARDANDO PROPRIETÁRIO" na nota: além da aba do problema, vai para Proprietário (RP cobra orçamento/religação)
    const abas = [...(ABAS[seg] || ['Sem classificação'])];
    if (aguardaProprietario(r[C.nota]) && !abas.includes('Proprietário')) abas.push('Proprietário');
    for (const aba of abas) {
      if (aba === 'Limpeza' && foraDoGov(r[C.un], r[C.predio], EXCLUIR_GOV)) { cont.foraGov++; continue; }
      (porAba[aba] ||= []).push(linha);
    }
  }
  for (const a of Object.keys(porAba)) porAba[a].sort((x, y) => (x[3] + x[1]).localeCompare(y[3] + y[1]));
  return { porAba, cont, porSeg };
}

// Monta a aba em duas seções. Os títulos ficam na coluna B com a coluna A vazia
// (o aviso do Slack e a contagem do Resumo só consideram linhas com Block ID na coluna A).
export function secoes(linhas, aba = '') {
  const atuais = linhas.filter(r => r[11] === 'Em curso'), prox = linhas.filter(r => r[11] !== 'Em curso');
  const t = txt => ['', txt, ...Array(HEAD.length - 2).fill('')], vazio = Array(HEAD.length).fill('');
  return [HEAD,
    t(`🔴 ATUAIS — em curso hoje, tratar (${atuais.length})`), ...(atuais.length ? atuais : [t('Nenhum bloqueio em curso')]),
    vazio,
    t(aba === 'Distrato' ? `🔵 PRÓXIMOS — saídas programadas (${prox.length})` : `🔵 PRÓXIMOS 3 DIAS — se preparar (${prox.length})`),
    ...(prox.length ? prox : [t('Nenhum bloqueio programado')])];
}

// Grava as abas dos times (substitui as fórmulas QUERY antigas) e o resumo auditável na aba Resumo.
export const TODAS_ABAS = ['Distrato', 'Locação longa', 'Manutenção', 'Limpeza', 'Comercial', 'Implantação', 'Reservas', 'Proprietário', 'Vistoria', 'Sem classificação'];
export async function distribuiPorTipo(sh, vfId, porTipoId, hoje, agora, log = console.log) {
  const r = await sh.api.spreadsheets.values.get({ spreadsheetId: vfId, range: 'Bloqueios!A2:AU', valueRenderOption: 'FORMATTED_VALUE' });
  const { porAba, cont, porSeg } = distribui({ linhas: r.data.values || [], hoje });
  if (!cont.total) throw new Error('VF sem linhas: distribuição não feita');
  await sh.api.spreadsheets.values.batchClear({ spreadsheetId: porTipoId, requestBody: { ranges: TODAS_ABAS.map(a => `'${a}'!A4:Q2000`) } });
  const data = TODAS_ABAS.map(a => ({ range: `'${a}'!A4`, values: secoes(porAba[a] || [], a) }));
  data.push({ range: 'Resumo!D4', values: [
    ['Auditoria da distribuição', ''], ['Atualizado em', agora], ['Registros na VF', cont.total], ['Descartados: removido da Guesty / encerrado', cont.removido], ['Descartados: fim antes de hoje', cont.fimPassado],
    ['Descartados: início depois de 3 dias (exceto distrato)', cont.inicioFuturo], ['Descartados: listing inativo na Guesty', cont.inativo], ['Descartados: nickname', cont.nickname], ['Descartados: Housi', cont.housi], ['Descartados: Operação Própria/Vabimob (SI, IP, RC)', cont.opPropria], ['Fora da aba Limpeza: prédios que o GOV não atende (IP, RC, SI)', cont.foraGov], ['Mantidos', cont.mantidos], ['', ''],
    ['Segmento', 'Bloqueios'], ...Object.entries(porSeg).sort((a, b) => b[1] - a[1])] });
  await sh.escrever(porTipoId, data);
  const txt = `Times: ${cont.mantidos} de ${cont.total} mantidos (removidos ${cont.removido}, fim passado ${cont.fimPassado}, início futuro ${cont.inicioFuturo}, inativos ${cont.inativo}, nickname ${cont.nickname}, Housi ${cont.housi}, Op. Própria ${cont.opPropria})`;
  log(txt); return txt;
}
