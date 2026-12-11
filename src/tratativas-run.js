// 10h: tratativas da aba Distrato, avisadas no #bloqueios-distrato.
// (1) Offboarded + listing ativo + reserva futura -> @team-customer realocar/cancelar.
// (2) Card na fase Concluído do pipe "Distrato [360 Full]" (qualquer data) + Offboarded + listing ativo -> @team-otas inativar.
// (3) Em distrato sem card em Concluído -> @team-otas NÃO inativar, com a fase atual do card.
// Só avisa o que é novo desde o último aviso (estado na aba "Tratativas" da planilha mãe).
import { CFG, hojeSP, agoraSP, addDia } from './config.js';
import { criaSheets } from './sheets.js';
import { criaGuesty } from './guesty.js';
import { postaSlack, dmPorEmail, idPorEmail } from './slack.js';
import { MARCA } from './respostas.js';
import { emailCompleto, linhasFila, CAB_FILA } from './fila-dms.js';
import { lerAbaTime, chavesTime, mudou, mensagemTime } from './detalhado.js';
import { segmento, ABAS } from './distribui.js';
import { pendencias, pendenciasAmbiguas, mensagemPessoa, mensagemCanal, paraEscalar, mensagemEscala, mensagemEscalaPessoa, lerAvisos } from './semclass.js';
import { leOficial, notaAmbigua } from './regras-oficial.js';
import { extraiCodigo, ehEarlyCheckout, lateOuEarly, notaLateEarly } from './codigo-reserva.js';
import { analisa, mensagem as msgMnt } from './manutencao.js';
import { bloqueioSobreReserva, reservasSobrepostas, mensagem as msgRes, chavesReservas } from './reservas.js';
import { offboardedAtivos, paraInativar, mensagem, chaves, sobrepoe, curta, emAndamento, chaveUnidade, mensagemAmbReservas } from './tratativas.js';

const env = (k, d) => (process.env[k] || '').trim() || d;
const CANAL = env('CANAL_DISTRATO', 'C0CGF34M2AE');           // #bloqueios-distrato
const CUSTOMER = env('GRUPO_CUSTOMER', 'S09KAJK51NZ');        // @team-customer
const OTAS = env('GRUPO_OTAS', 'S09E3LDLSSC');                // @team-otas
const CANAL_MNT = env('CANAL_MANUTENCAO', 'C0CG9VC6CHK'), GRUPO_MNT = env('GRUPO_MANUTENCAO', 'S0B1XJWRQQ4');
// #bloqueios-reservas: @team-customer, @team_madrugada, @team_manha, @team_tarde (mesmos grupos da linha Reservas da aba Slack)
const GRUPOS_RES = env('GRUPOS_RESERVAS', 'S09KAJK51NZ,S0AEE8U4W1Y,S0AF8HQ565N,S0AE7RXRU9H').split(',').map(x => x.trim());
const CANAL_RES = env('CANAL_RESERVAS', 'C0CGD9VG1PG'), JANELA_RES = Number(env('JANELA_RESERVAS', '90'));
const CANAL_SC = env('CANAL_SEM_CLASSIFICACAO', 'C0CG92BJVQT');
const PESSOAS = env('PESSOAS_CUSTOMER', '').split(',').filter(Boolean);  // pessoas avulsas (vazio: só grupos)
// Fase que libera a inativação: só Distrato [360 Full] › Concluído (card que está nela hoje, de qualquer mês).
// Para somar outra fase (ex.: Implantação › Unidade Distratada, 317568227), use a variável FASES_DISTRATO.
const FASES = env('FASES_DISTRATO', '318332815:Distrato').split(',').map(x => { const [id, nome] = x.split(':'); return { id: id.trim(), nome: (nome || '').trim() }; });
const DESDE = env('DISTRATO_DESDE', '');   // vazio = qualquer data de conclusão
const SIMULAR = /^(sim|true|1)$/i.test(env('SLACK_SIMULAR', ''));
// SO_DM: envia só as mensagens privadas (cobranças); nada é postado em canal e o estado dos canais não muda
const SO_DM = /^(sim|true|1)$/i.test(env('TRATATIVAS_SO_DM', ''));
const P = CFG.planilha, ABA = 'Tratativas';
const sh = await criaSheets(), hoje = hojeSP(), agora = agoraSP(), log = console.log;

// Todo aviso aponta para a aba do time na Bloqueios_por_tipo_360Suites
const POR_TIPO_ID = env('POR_TIPO_PLANILHA_ID', '1D2NTisJXnlwv7ywgcXPu8kKEnbqwPLVc9jttEuqsF88');
let GIDS = null;
async function link(aba) {
  if (!GIDS) { const m = await sh.api.spreadsheets.get({ spreadsheetId: POR_TIPO_ID, fields: 'sheets.properties(sheetId,title)' }); GIDS = Object.fromEntries(m.data.sheets.map(x => [x.properties.title, x.properties.sheetId])); }
  const u = `https://docs.google.com/spreadsheets/d/${POR_TIPO_ID}/edit`;
  return `\n:bar_chart: Detalhes na planilha *<${u}${aba in GIDS ? '#gid=' + GIDS[aba] : ''}|Bloqueios_por_tipo_360Suites › ${aba}>*`;
}

async function envia(canal, texto) {
  if (SIMULAR) { log(`--- SIMULAÇÃO (${canal}), mensagem não enviada ---\n` + texto); return 'Simulado'; }
  if (SO_DM) { log(`--- SÓ DMs: canal ${canal} não recebeu mensagem ---`); return 'Simulado'; }
  let falhaBot = '';
  if (env('SLACK_BOT_TOKEN', '')) {
    try { await postaSlack(env('SLACK_BOT_TOKEN', ''), canal, texto); return '✅ Avisado'; }
    catch (e) { falhaBot = e.message; log(`bot do Slack falhou (${e.message}); tentando pelo Make`); if (!env('MAKE_WEBHOOK_SLACK', '')) throw e; }
  }
  if (env('MAKE_WEBHOOK_SLACK', '')) {
    const r = await fetch(env('MAKE_WEBHOOK_SLACK', ''), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ canal, texto }), signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`Webhook do Make respondeu HTTP ${r.status}`); return '✅ Avisado (via Make' + (falhaBot ? `; bot: ${falhaBot}` : '') + ')';
  }
  throw new Error('Configure o secret SLACK_BOT_TOKEN ou MAKE_WEBHOOK_SLACK');
}

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function gql(token, query, variables = {}) {
  const r = await fetch('https://api.pipefy.com/graphql', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(30000) });
  const j = await r.json(); if (j.errors) throw new Error('Pipefy: ' + JSON.stringify(j.errors).slice(0, 300)); return j.data;
}
// fase atual de cada card do pipe de Distrato: Map(chave da unidade -> nome da fase)
async function fasesDoPipe(token, faseRef) {
  const pid = env('PIPE_DISTRATO', '') || (await gql(token, `query{phase(id:${faseRef}){cards(first:1){edges{node{pipe{id}}}}}}`)).phase.cards.edges[0]?.node?.pipe?.id;
  if (!pid) return new Map();
  const fases = (await gql(token, `query{pipe(id:${pid}){phases{id name}}}`)).pipe.phases, out = new Map();
  for (const f of fases) for (const c of await pipefy(token, f.id, f.name, true)) { const k = chaveUnidade(c.title); if (k && (!out.has(k) || /^conclu/i.test(norm(out.get(k))))) out.set(k, f.name); }
  return out;
}
async function pipefy(token, FASE, origem, todos = false) {
  const out = []; let cur = null;
  do {
    const r = await fetch('https://api.pipefy.com/graphql', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'query($c:String){phase(id:' + FASE + '){cards(first:50,after:$c){pageInfo{hasNextPage endCursor} edges{node{id title finished_at}}}}}', variables: { c: cur } }),
      signal: AbortSignal.timeout(30000) });
    const j = await r.json(); if (j.errors) throw new Error('Pipefy: ' + JSON.stringify(j.errors).slice(0, 300));
    const c = j.data.phase.cards; out.push(...c.edges.map(e => ({ ...e.node, origem }))); cur = c.pageInfo.hasNextPage ? c.pageInfo.endCursor : null;
  } while (cur);
  return todos || !DESDE ? out : out.filter(c => String(c.finished_at || '') >= DESDE);
}

try {
  const meta = await sh.api.spreadsheets.get({ spreadsheetId: P, fields: 'sheets.properties.title' });
  if (!meta.data.sheets.some(s => s.properties.title === ABA))
    await sh.api.spreadsheets.batchUpdate({ spreadsheetId: P, requestBody: { requests: [{ addSheet: { properties: { title: ABA } } }] } });

  const [tk, pf] = await sh.ler(CFG.tokensPlanilha, [`${CFG.tokensAba}!A1:Z`, 'Pipefy!A1:B']);
  const linha = tk.slice(1).find(r => String(r[CFG.colConta] || '').trim() === CFG.conta);
  const g = criaGuesty(String(linha?.[CFG.colToken] || '').trim(), CFG.intervaloMs);
  const pfToken = env('PIPEFY_TOKEN', String((pf.find(r => r[0] === 'Claude') || [])[1] || '').trim());
  if (!pfToken) throw new Error('Token do Pipefy não encontrado (secret PIPEFY_TOKEN ou aba Pipefy, linha "Claude")');

  const [base, est, estM, estR, estS, ultLemb, estD, estAR] = await sh.ler(P, ['Bloqueios!A1:V', `'${ABA}'!B2`, `'${ABA}'!B6`, `'${ABA}'!B10`, `'${ABA}'!B14`, `'${ABA}'!B16`, `'${ABA}'!B22`, `'${ABA}'!B25`]);
  const I = Object.fromEntries(base[0].map((h, i) => [h, i]));
  const off = offboardedAtivos(base.slice(1), I, hoje);
  log(`${off.size} unidades ativas com bloqueio Saída (Offboarded)`);

  const reservas = [], todas = new Map();  // todas: lid -> reservas futuras (qualquer data), para travar a inativação
  for (const u of off.values()) {
    const f = encodeURIComponent(JSON.stringify([{ field: 'listingId', operator: '$eq', value: u.lid }, { field: 'checkOut', operator: '$gt', value: hoje },
      { field: 'status', operator: '$in', value: ['confirmed', 'reserved'] }]));
    const r = await g.get(`/reservations?fields=confirmationCode%20checkIn%20checkOut%20source&limit=100&filters=${f}`);
    // curta duração (< 28 noites e fora do canal "Aluguel"); qualquer ano. Só as que caem DENTRO do bloqueio Saída pedem realocação.
    const fut = (r.results || []).map(x => ({ cod: x.confirmationCode, in: String(x.checkIn).slice(0, 10), out: String(x.checkOut).slice(0, 10), canal: x.source || '' }))
      .filter(curta).sort((a, b) => a.in.localeCompare(b.in));
    todas.set(u.lid, fut);
    const res = fut.filter(x => sobrepoe(x, u.blocos));
    if (res.length) reservas.push({ ...u, res });
  }
  const cards = [];
  for (const f of FASES) cards.push(...await pipefy(pfToken, f.id, f.nome));
  // confirma na Guesty, agora, que o listing continua ativo (a planilha mãe é da leitura das 08:00)
  // fase atual de cada unidade no pipe de Distrato (um card em andamento vence um card antigo já concluído)
  let fases = null;
  try { fases = await fasesDoPipe(pfToken, FASES[0].id); } catch (e) { log(`⚠️ fases do Pipefy não lidas: ${e.message}`); }
  const inativar = [];
  // e que NÃO há nenhuma reserva futura: com reserva, a unidade fica aguardando (aparece na lista do team-customer)
  for (const u of paraInativar(cards, off).filter(u => !fases || !fases.has(chaveUnidade(u.un)) || /^conclu/i.test(norm(fases.get(chaveUnidade(u.un)))))) {
    const l = await g.get(`/listings/${u.lid}?fields=active`); if (!l.active) continue;
    const fut = todas.get(u.lid) || []; inativar.push({ ...u, aguardando: fut.length });
  }
  const andamento = fases ? emAndamento(off, inativar, fases) : emAndamento(off, inativar, new Map()).map(u => ({ ...u, fase: '(Pipefy indisponível)' }));
  log(`${reservas.length} unidades com reserva futura · ${andamento.length} em distrato não concluído · ${cards.length} cards em Concluído${DESDE ? ' desde ' + DESDE : ''} (${FASES.map(f => f.nome).join(' + ')}) · ${inativar.length} para inativar`);

  const atual = chaves(reservas, inativar, andamento), antes = new Set(JSON.parse((est[0] || [])[0] || '[]'));
  const novo = atual.some(k => !antes.has(k));
  const texto = mensagem({ reservas, inativar, customer: GRUPOS_RES, otas: OTAS, pessoas: PESSOAS, andamento });
  let res = 'Sem novidade';
  if (novo && texto) res = await envia(CANAL, texto + await link('Distrato'));
  await sh.escrever(P, [{ range: `'${ABA}'!A1:B3`, values: [['Distrato – último resultado', `${agora} · ${res} · ${reservas.length} com reserva · ${inativar.length} para inativar`],
    ['Estado (não editar)', (SIMULAR || SO_DM) ? ((est[0] || [])[0] || '[]') : JSON.stringify(atual)], ['Mensagem', texto || '(nada a avisar)']] }]);
  log('Distrato: ' + res);

  // ---------- Manutenção: pede prazo dos NOVOS + lista os mais antigos/fora do SLA. Sem novo bloqueio, só manda na segunda-feira.
  const todos = analisa(base.slice(1), I, hoje);
  const antesM = new Set(JSON.parse((estM[0] || [])[0] || '[]'));
  // 1ª execução (sem estado): considera novos os que começaram nos últimos 2 dias
  const novosM = antesM.size ? todos.filter(b => !antesM.has(b.id)) : todos.filter(b => b.ini >= addDia(hoje, -2) && b.ini <= addDia(hoje, 7));
  const segunda = new Date(hoje + 'T12:00:00Z').getUTCDay() === 1;
  const textoM = msgMnt({ novos: novosM, todos, grupo: GRUPO_MNT });
  let resM = 'Sem novidade';
  if (novosM.length || segunda || !antesM.size) resM = await envia(CANAL_MNT, textoM + await link('Manutenção'));
  await sh.escrever(P, [{ range: `'${ABA}'!A5:B7`, values: [['Manutenção – último resultado', `${agora} · ${resM} · ${todos.length} ativos · ${novosM.length} novos · ${todos.filter(b => b.estourado).length} fora do SLA`],
    ['Estado manutenção (não editar)', (SIMULAR || SO_DM) ? ((estM[0] || [])[0] || '[]') : JSON.stringify(todos.map(b => b.id))], ['Mensagem manutenção', textoM]] }]);
  log('Manutenção: ' + resM);

  // ---------- Reservas: overbooking (reserva x reserva) e bloqueio manual em cima de reserva, próximos JANELA_RES dias
  const lim = addDia(hoje, JANELA_RES), todasR = [];
  for (let skip = 0, total = 1; skip < total; skip += 100) {
    const f = encodeURIComponent(JSON.stringify([{ field: 'checkOut', operator: '$gt', value: hoje }, { field: 'checkIn', operator: '$lt', value: lim },
      { field: 'status', operator: '$in', value: ['confirmed'] }]));
    const r = await g.get(`/reservations?fields=_id%20confirmationCode%20checkIn%20checkOut%20source%20listingId%20listing.nickname%20listing.type&limit=100&sort=_id&skip=${skip}&filters=${f}`);
    total = r.count || 0;
    todasR.push(...(r.results || []).filter(x => x.listing?.type !== 'MTL').map(x => ({ id: x._id, lid: x.listingId, un: x.listing?.nickname || x.listingId, cod: x.confirmationCode,
      in: String(x.checkIn).slice(0, 10), out: String(x.checkOut).slice(0, 10), canal: x.source || '' })));
  }
  // a API repete itens entre páginas: uma vez por _id. Listing "MTL" (prédio/grupo) não é unidade: fica fora.
  const unicas = [...new Map(todasR.map(x => [x.id, x])).values()]; todasR.length = 0; todasR.push(...unicas);
  const blocos = base.slice(1).filter(r => r[I['Block ID']] && r[I['Listing ativo']] === 'Sim' && !/encerr|removid/i.test(r[I['Status']] || '')
    && String(r[I['Última noite']] || '') >= hoje && String(r[I['Início']] || '') < lim)
    .map(r => ({ id: r[I['Block ID']], lid: r[I['Listing ID']], un: r[I['Unidade']], ini: r[I['Início']], fim: r[I['Última noite']],
      mot: r[I['Motivo atual (EN)']], nota: String(r[I['Nota (Guesty)']] || '').replace(/\s+/g, ' ').slice(0, 50), por: String(r[I['Criado por']] || '').split('@')[0] }));
  const bloq = bloqueioSobreReserva(blocos, todasR), dupl = reservasSobrepostas(todasR);
  const chR = chavesReservas(bloq, dupl), antesR = new Set(JSON.parse((estR[0] || [])[0] || '[]'));
  const textoR = msgRes({ bloq, dupl, customer: GRUPOS_RES, pessoas: [], hoje });
  let resR = 'Sem novidade';
  if (textoR && chR.some(k => !antesR.has(k))) resR = await envia(CANAL_RES, textoR + await link('Reservas'));
  await sh.escrever(P, [{ range: `'${ABA}'!A9:B11`, values: [['Reservas – último resultado', `${agora} · ${resR} · ${todasR.length} reservas lidas (${JANELA_RES} dias) · ${dupl.length} overbooking · ${bloq.length} bloqueios sobre reserva`],
    ['Estado reservas (não editar)', (SIMULAR || SO_DM) ? ((estR[0] || [])[0] || '[]') : JSON.stringify(chR)], ['Mensagem reservas', textoR || '(nada a avisar)']] }]);
  log('Reservas: ' + resR);

  // ---------- Sem classificação: mensagem privada para quem criou (só bloqueios ainda não perguntados)
  const POR_TIPO = POR_TIPO_ID;
  const [abaSC] = await sh.ler(POR_TIPO, ["'Sem classificação'!A5:Q"]);
  const EXCLUIR = env('DM_EXCLUIR', 'vitor@360suites.com.br').split(',');
  const pend = pendencias(abaSC, EXCLUIR);
  // notas ambíguas (regras AMBÍGUA da planilha oficial): cobra quem criou, sugerindo a nota padronizada
  try {
    const { ambiguas } = await leOficial(sh, env('REGRAS_OFICIAL_ID', undefined));
    const ja = new Set(pend.map(b => b.id)), amb = pendenciasAmbiguas(base, n => notaAmbigua(n, ambiguas), hoje, EXCLUIR).filter(b => !ja.has(b.id));
    // "early check-out" não existe: acha a reserva citada na nota e decide pela data (depois da reserva = late check-out; antes = early check-in)
    let resolvidas = 0;
    for (const b of amb.filter(x => ehEarlyCheckout(x.notaInteira))) {
      const cod = extraiCodigo(b.notaInteira); if (!cod) continue;
      try {
        const f = encodeURIComponent(JSON.stringify([{ field: 'confirmationCode', operator: '$eq', value: cod }]));
        const r = await g.get(`/reservations?fields=confirmationCode%20checkIn%20checkOut%20listingId&limit=5&filters=${f}`);
        const res = (r.results || []).map(x => ({ lid: x.listingId, in: String(x.checkIn).slice(0, 10), out: String(x.checkOut).slice(0, 10) }))
          .find(x => !b.lid || x.lid === b.lid);
        const tipo = lateOuEarly(b, res); if (!tipo) continue;
        b.opcoes = [notaLateEarly(tipo, cod)];
        b.problema = `"early check-out" não existe — pela data da reserva ${cod} é ${tipo === 'LATE' ? 'late check-out' : 'early check-in'}; motivo Outro`;
        resolvidas++;
      } catch (e) { log(`⚠️ reserva ${cod} não consultada: ${e.message}`); }
    }
    // ambíguas de reserva (palavra-chave "ocupada"): também no #bloqueios-reservas, com @team-customer, uma vez por bloqueio
    try {
      const reAR = new RegExp(env('AMBIGUAS_RESERVAS', 'ocupada'), 'i'), ambR = amb.filter(b => reAR.test(b.kw || ''));
      const jaAR = new Set(JSON.parse((estAR[0] || [])[0] || '[]')), novosAR = ambR.filter(b => !jaAR.has(b.id));
      let rAR = 'Sem novidade';
      if (novosAR.length) rAR = await envia(CANAL_RES, mensagemAmbReservas(novosAR, CUSTOMER) + await link('Reservas'));
      const okAR = (SIMULAR && !SO_DM) || /Avisado/.test(rAR) || !novosAR.length;
      await sh.escrever(P, [{ range: `'${ABA}'!A24:B25`, values: [['Ambíguas de reserva – último resultado', `${agora} · ${rAR} · ${ambR.length} ambíguas de reserva · ${novosAR.length} novas`],
        ['Estado ambíguas de reserva (não editar)', SIMULAR || SO_DM || !okAR ? ((estAR[0] || [])[0] || '[]') : JSON.stringify(ambR.map(b => b.id))]] }]);
      log(`Ambíguas de reserva: ${ambR.length} (${novosAR.length} novas) · ${rAR}`);
    } catch (e) { log(`⚠️ Ambíguas de reserva não avisadas: ${e.message}`); }
    pend.push(...amb); log(`Notas ambíguas: ${amb.length} (${resolvidas} early check-out resolvidos pela reserva)`);
  } catch (e) { log(`⚠️ Notas ambíguas não verificadas: ${e.message}`); }
  const avisos = lerAvisos((estS[0] || [])[0], hoje), antesS = new Set(Object.keys(avisos));
  // lembrete: segunda-feira e no máximo 1 por semana (B16 guarda a data do último envio de mensagens privadas)
  const ultimoEnvio = String((ultLemb[0] || [])[0] || '');
  const segundaS = new Date(hoje + 'T12:00:00Z').getUTCDay() === 1 && !(ultimoEnvio > addDia(hoje, -6));
  // novos sempre; às segundas, lembrete para quem ainda tem pendência já perguntada
  const novosS = pend.filter(b => !antesS.has(b.id) || (segundaS && b.humano)), porPessoa = new Map(), sistema = [];
  for (const b of novosS) { if (antesS.has(b.id) && !b.humano) continue; if (b.humano) { if (!porPessoa.has(b.por)) porPessoa.set(b.por, []); porPessoa.get(b.por).push(b); } else sistema.push(b); }
  // DMs de cobrança saem pelo Slack do Miqueias (SLACK_USER_TOKEN); sem ele, pelo bot. A marca no rodapé permite ler as respostas depois.
  // DM_PELO=claude (padrão): o robô NÃO envia DM. Grava cada mensagem na aba "Fila DMs" da planilha de revisão e a tarefa
  // agendada do Claude envia pelo Slack do Miqueias (10:30 e 14:00, seg–sex). DM_PELO=bot volta ao envio pelo bot.
  const PELO = env('DM_PELO', 'claude').toLowerCase(), REVP = env('REVISAO_PLANILHA_ID', '1b3sgaZ1jLHoa8_0XGLi9gsmHkAGDsIgeWwIZPnlQ3q8'), fila = [];
  const tokU = env('SLACK_USER_TOKEN', ''), tok = tokU || env('SLACK_BOT_TOKEN', ''), enviados = new Set(), log2 = [];
  const assina = t => tokU ? `${t}\n\n_${MARCA}_` : t;
  const dm = async (email, texto, tipo, itens) => {
    email = emailCompleto(email);
    if (PELO === 'claude') { fila.push({ email, tipo, uns: itens.map(b => b.un), ids: itens.map(b => b.id), texto }); return; }
    await dmPorEmail(tok, email, assina(texto));
  };
  log(`Cobranças privadas: ${PELO === 'claude' ? 'vão para a aba "Fila DMs" (envio pela tarefa agendada do Claude, Slack do Miqueias)' : tokU ? 'pelo Slack do Miqueias (token de usuário)' : 'pelo bot'}.`);
  for (const [email, itens] of porPessoa) {
    const t = mensagemPessoa(itens, itens.every(b => antesS.has(b.id))) + await link('Sem classificação') + '\n_Se tiver dúvida ou precisar explicar algum caso, responda aqui nesta conversa._';
    if (SIMULAR || (!tok && PELO !== 'claude')) { log2.push(`[${SIMULAR ? 'simulado' : 'sem SLACK_BOT_TOKEN'}] DM ${email}: ${itens.length}`); if (SIMULAR) log(`--- DM ${email} ---\n` + t); continue; }
    try { await dm(email, t, '1º aviso', itens); itens.forEach(b => enviados.add(b.id)); log2.push(`${PELO === 'claude' ? 'fila ' : ''}DM ${email}: ${itens.length}`); }
    catch (e) { log2.push(`falhou ${email}: ${e.slack || e.message}`); sistema.push(...itens); }  // não achou a pessoa: vai para o canal
  }
  if (sistema.length) { const t = mensagemCanal(sistema) + await link('Sem classificação'); const r = await envia(CANAL_SC, t); if (/Avisado/.test(r)) sistema.forEach(b => enviados.add(b.id)); log2.push(`canal: ${sistema.length} (${r})`); }
  // ---------- Escalada: avisado no privado e não corrigido em 1 dia corrido -> NOVA mensagem privada (quem criou pode não estar no canal).
  // Só vai para o canal do time (citando a pessoa) se a mensagem privada falhar.
  const [cfgSlack] = await sh.ler(POR_TIPO, ["'Slack'!A2:D"]);
  const CFG_T = Object.fromEntries((cfgSlack || []).filter(r => r[0]).map(r => [String(r[0]).trim(), { canal: String(r[1] || '').trim(), grupos: String(r[2] || '').split(/[,;\s]+/).filter(Boolean), ativo: !/^n(ao|ão)$/i.test(String(r[3] || 'Sim').trim()) }]));
  const canalDe = b => { const a = b.opcoes ? (ABAS[segmento(b.nota, '').seg] || ['Sem classificação'])[0] : 'Sem classificação'; const c = CFG_T[a]; return c && c.ativo && /^[CG]/.test(c.canal) ? c.canal : CANAL_SC; };
  const esc = paraEscalar(pend, avisos, hoje), ids = {};
  if (tok) for (const b of esc) if (!(b.por in ids)) ids[b.por] = await idPorEmail(tok, b.por).catch(() => null);
  const escPorPessoa = new Map(), escFalhou = [];
  for (const b of esc) { if (!escPorPessoa.has(b.por)) escPorPessoa.set(b.por, []); escPorPessoa.get(b.por).push(b); }
  for (const [email, itens] of escPorPessoa) {
    const t = mensagemEscalaPessoa(itens) + await link('Sem classificação') + '\n_Se tiver dúvida ou precisar explicar algum caso, responda aqui nesta conversa._';
    if (SIMULAR || (!tok && PELO !== 'claude')) { log2.push(`[${SIMULAR ? 'simulado' : 'sem SLACK_BOT_TOKEN'}] 2º aviso DM ${email}: ${itens.length}`); if (SIMULAR) log(`--- 2º aviso DM ${email} ---\n` + t); continue; }
    try { await dm(email, t, '2º aviso', itens); log2.push(`${PELO === 'claude' ? 'fila ' : ''}2º aviso DM ${email}: ${itens.length}`); }
    catch (e) { log2.push(`2º aviso falhou ${email}: ${e.slack || e.message}`); escFalhou.push(...itens); }
  }
  const porCanalF = new Map();
  for (const b of escFalhou) { const c = canalDe(b); if (!porCanalF.has(c)) porCanalF.set(c, []); porCanalF.get(c).push(b); }
  for (const [c, itens] of porCanalF) { const r = await envia(c, mensagemEscala(itens, ids) + await link('Sem classificação')); log2.push(`escalado no canal (DM falhou) ${c}: ${itens.length} (${r})`); }
  if (PELO === 'claude' && !SIMULAR) {
    // a aba existe sempre (mesmo sem cobrança no dia); uma linha por pessoa: 1º e 2º aviso da mesma pessoa vão juntos
    const meta = await sh.api.spreadsheets.get({ spreadsheetId: REVP, fields: 'sheets.properties.title' });
    if (!meta.data.sheets.some(x => x.properties.title === 'Fila DMs'))
      await sh.api.spreadsheets.batchUpdate({ spreadsheetId: REVP, requestBody: { requests: [{ addSheet: { properties: { title: 'Fila DMs', gridProperties: { frozenRowCount: 1 } } } }] } });
    const linhas = linhasFila(fila, agora);
    const [fv] = await sh.ler(REVP, ["'Fila DMs'!A1:A"]);
    const ini = Math.max((fv || []).length, 1) + 1;
    await sh.escrever(REVP, [{ range: "'Fila DMs'!A1:I1", values: [CAB_FILA] },
      ...(linhas.length ? [{ range: `'Fila DMs'!A${ini}:I${ini + linhas.length - 1}`, values: linhas }] : [])]);
    const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    if (linhas.length && h >= 13) log('ATENÇÃO: fila gravada depois das 13:00; o envio fica para a tarefa das 13:00 do próximo dia útil.');
    log2.push(`${linhas.length} pessoa(s) na Fila DMs`);
  }
  const novoAvisos = Object.fromEntries(pend.filter(b => avisos[b.id] || enviados.has(b.id)).map(b => [b.id, avisos[b.id] || hoje]));
  await sh.escrever(P, [{ range: `'${ABA}'!A13:B15`, values: [['Sem classificação – último resultado', `${agora} · ${pend.length} pendentes · ${novosS.length} novos · ${esc.length} escalados · ${log2.join(' · ') || 'nada a enviar'}`],
    ['Estado sem classificação (não editar)', SIMULAR ? ((estS[0] || [])[0] || '{}') : JSON.stringify(novoAvisos)], ['Pessoas avisadas', [...porPessoa.keys()].join(', ')]] },
    ...(!SIMULAR && porPessoa.size ? [{ range: `'${ABA}'!A16:B16`, values: [['Último envio de mensagens privadas', hoje]] }] : [])]);
  log('Sem classificação: ' + (log2.join(' · ') || 'nada a enviar'));

  // ---------- Avisos DETALHADOS dos demais times (uma linha por unidade), só quando algo entrou ou mudou
  const JA_DETALHADOS = new Set(['Distrato', 'Manutenção', 'Reservas', 'Sem classificação']);
  const abasD = Object.entries(CFG_T).filter(([a, c]) => c.ativo && /^[CG]/.test(c.canal) && !JA_DETALHADOS.has(a));
  let estadoD = {}; try { estadoD = JSON.parse((estD[0] || [])[0] || '{}'); } catch {}
  const novoD = { ...estadoD }, logD = [];
  if (abasD.length) {
    const tabs = await sh.ler(POR_TIPO, abasD.map(([a]) => `'${a}'!A5:Q`));
    for (let i = 0; i < abasD.length; i++) {
      const [aba, c] = abasD[i], itens = lerAbaTime(tabs[i]);
      if (!mudou(itens, estadoD[aba])) { logD.push(`${aba}: sem novidade`); novoD[aba] = chavesTime(itens); continue; }
      const t = mensagemTime({ aba, grupos: c.grupos, itens, antes: estadoD[aba] || {}, hoje });
      const r = t ? await envia(c.canal, t + await link(aba)) : 'vazio';
      logD.push(`${aba}: ${itens.length} (${r})`);
      if (SIMULAR || /Avisado/.test(r) || r === 'vazio') novoD[aba] = chavesTime(itens);
    }
  }
  await sh.escrever(P, [{ range: `'${ABA}'!A21:B22`, values: [['Avisos detalhados – último resultado', `${agora} · ${logD.join(' · ') || 'nenhuma aba'}`],
    ['Estado avisos detalhados (não editar)', (SIMULAR || SO_DM) ? ((estD[0] || [])[0] || '{}') : JSON.stringify(novoD)]] }]);
  log('Detalhados: ' + (logD.join(' · ') || 'nenhuma aba'));
} catch (e) {
  await sh.escrever(P, [{ range: `'${ABA}'!A1:B1`, values: [['Distrato – último resultado', `❌ Falhou em ${agora}: ${e.message}`]] }]).catch(() => {});
  console.error(e); process.exit(1);
}
