// 10h: tratativas da aba Distrato, avisadas no #bloqueios-distrato.
// (1) Offboarded + listing ativo + reserva futura -> @team-customer realocar/cancelar.
// (2) Card concluído no pipe "Distrato [360 Full]" desde 01/09 + Offboarded + listing ativo -> @team-otas inativar.
// Só avisa o que é novo desde o último aviso (estado na aba "Tratativas" da planilha mãe).
import { CFG, hojeSP, agoraSP } from './config.js';
import { criaSheets } from './sheets.js';
import { criaGuesty } from './guesty.js';
import { postaSlack } from './slack.js';
import { offboardedAtivos, paraInativar, mensagem, chaves, sobrepoe, curta } from './tratativas.js';

const env = (k, d) => (process.env[k] || '').trim() || d;
const CANAL = env('CANAL_DISTRATO', 'C0CGF34M2AE');           // #bloqueios-distrato
const CUSTOMER = env('GRUPO_CUSTOMER', 'S09KAJK51NZ');        // @team-customer
const OTAS = env('GRUPO_OTAS', 'S09E3LDLSSC');                // @team-otas
const PESSOAS = env('PESSOAS_CUSTOMER', 'U0930HJEBPC,U06RCDACJ07').split(',');  // Jeniffer, Stella
const PIPE = env('PIPE_DISTRATO', '302907056'), FASE = env('FASE_CONCLUIDO', '318332815'), DESDE = env('DISTRATO_DESDE', '2026-09-01');
const SIMULAR = /^(sim|true|1)$/i.test(env('SLACK_SIMULAR', ''));
const P = CFG.planilha, ABA = 'Tratativas';
const sh = await criaSheets(), hoje = hojeSP(), agora = agoraSP(), log = console.log;

async function pipefy(token) {
  const out = []; let cur = null;
  do {
    const r = await fetch('https://api.pipefy.com/graphql', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'query($c:String){phase(id:' + FASE + '){cards(first:50,after:$c){pageInfo{hasNextPage endCursor} edges{node{id title finished_at}}}}}', variables: { c: cur } }),
      signal: AbortSignal.timeout(30000) });
    const j = await r.json(); if (j.errors) throw new Error('Pipefy: ' + JSON.stringify(j.errors).slice(0, 300));
    const c = j.data.phase.cards; out.push(...c.edges.map(e => e.node)); cur = c.pageInfo.hasNextPage ? c.pageInfo.endCursor : null;
  } while (cur);
  return out.filter(c => String(c.finished_at || '') >= DESDE);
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

  const [base, est] = await sh.ler(P, ['Bloqueios!A1:V', `'${ABA}'!B2`]);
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
  const cards = await pipefy(pfToken);
  // confirma na Guesty, agora, que o listing continua ativo (a planilha mãe é da leitura das 08:00)
  const inativar = [];
  // e que NÃO há nenhuma reserva futura: com reserva, a unidade fica aguardando (aparece na lista do team-customer)
  for (const u of paraInativar(cards, off)) {
    const l = await g.get(`/listings/${u.lid}?fields=active`); if (!l.active) continue;
    const fut = todas.get(u.lid) || []; inativar.push({ ...u, aguardando: fut.length });
  }
  log(`${reservas.length} unidades com reserva futura · ${cards.length} cards concluídos desde ${DESDE} · ${inativar.length} para inativar`);

  const atual = chaves(reservas, inativar), antes = new Set(JSON.parse((est[0] || [])[0] || '[]'));
  const novo = atual.some(k => !antes.has(k));
  const texto = mensagem({ reservas, inativar, customer: CUSTOMER, otas: OTAS, pessoas: PESSOAS });
  let res = 'Sem novidade';
  if (novo && texto) {
    if (SIMULAR) { log('--- SIMULAÇÃO, mensagem não enviada ---\n' + texto); res = 'Simulado'; }
    else if (env('SLACK_BOT_TOKEN', '')) { await postaSlack(env('SLACK_BOT_TOKEN', ''), CANAL, texto); res = '✅ Avisado'; }
    else if (env('MAKE_WEBHOOK_SLACK', '')) {  // sem token do bot: o Make posta pela conexão "360 BOT"
      const r = await fetch(env('MAKE_WEBHOOK_SLACK', ''), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ canal: CANAL, texto }), signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`Webhook do Make respondeu HTTP ${r.status}`); res = '✅ Avisado (via Make)';
    } else throw new Error('Configure o secret SLACK_BOT_TOKEN ou MAKE_WEBHOOK_SLACK');
  }
  await sh.escrever(P, [{ range: `'${ABA}'!A1:B3`, values: [['Distrato – último resultado', `${agora} · ${res} · ${reservas.length} com reserva · ${inativar.length} para inativar`],
    ['Estado (não editar)', SIMULAR ? ((est[0] || [])[0] || '[]') : JSON.stringify(atual)], ['Mensagem', texto || '(nada a avisar)']] }]);
  log(res);
} catch (e) {
  await sh.escrever(P, [{ range: `'${ABA}'!A1:B1`, values: [['Distrato – último resultado', `❌ Falhou em ${agora}: ${e.message}`]] }]).catch(() => {});
  console.error(e); process.exit(1);
}
