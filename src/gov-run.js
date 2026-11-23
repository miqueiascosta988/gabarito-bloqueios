// 08:30 e 16:00: unidades saindo de bloqueio hoje/amanhã (ou bloqueio retirado antes do previsto) que pedem repasse → aviso ao GOV.
// Lê a Guesty na hora (sem alterar nada), usa a planilha mãe para tipo/histórico, grava a aba "Repasse GOV" e envia ao Make (webhook → Slack).
import { CFG, hojeSP, agoraSP, addDia } from './config.js';
import { criaSheets } from './sheets.js';
import { criaGuesty, listaListings, lerBloqueios, herdaDivididos } from './guesty.js';
import { I } from './gabarito.js';
import { lerRegrasGov, regraDaAba, ehLate, decideRegra, prioridade, montaMensagem, porUnidade, foraDoGov } from './gov.js';
import { classificaIA } from './ia.js';

const log = console.log;
const GRUPO = (process.env.GOV_GRUPO || 'S0B45L13KDG').trim(), CANAL = (process.env.GOV_CANAL || 'C0CGD9MD078').trim();
const EXCLUIR = (process.env.GOV_EXCLUIR_PREDIOS || 'IP,RC,SI').split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
const WEBHOOK = (process.env.MAKE_WEBHOOK_GOV || '').trim();
const sh = await criaSheets(), P = CFG.planilha;
const hoje = hojeSP(), amanha = addDia(hoje, 1), agora = agoraSP();
const turno = Number(agora.slice(11, 13)) < 12 ? 'manhã' : 'tarde';
const ABA = 'Repasse GOV';
try {
  // aba de saída (cria se não existir)
  const meta = await sh.api.spreadsheets.get({ spreadsheetId: P, fields: 'sheets.properties.title' });
  if (!meta.data.sheets.some(s => s.properties.title === ABA))
    await sh.api.spreadsheets.batchUpdate({ spreadsheetId: P, requestBody: { requests: [{ addSheet: { properties: { title: ABA, gridProperties: { frozenRowCount: 3 } } } }] } });

  const [tk] = await sh.ler(CFG.tokensPlanilha, [`${CFG.tokensAba}!A1:Z`]);
  const linhas = tk.slice(1).filter(r => String(r[CFG.colConta] || '').trim() === CFG.conta);
  if (linhas.length !== 1) throw new Error(`Esperava 1 linha "${CFG.conta}" na aba ${CFG.tokensAba}, achei ${linhas.length}`);
  const g = criaGuesty(String(linhas[0][CFG.colToken] || '').trim(), CFG.intervaloMs);

  const [base, anterior, memRet] = await sh.ler(P, ['Bloqueios!A2:Y', `'${ABA}'!A5:A`, "'Tratativas'!B18"]).catch(async () => [...await sh.ler(P, ['Bloqueios!A2:Y', `'${ABA}'!A5:A`]), []]);
  // memória permanente dos encurtados/retirados já avisados ao GOV: { blockId: 'AAAA-MM-DD' } (guarda 45 dias)
  const semMemoria = !((memRet || [])[0] || [])[0];
  let retAvisados = {}; try { retAvisados = JSON.parse(((memRet || [])[0] || [])[0] || '{}'); } catch { retAvisados = {}; }
  const jaAvisados = new Set(anterior.map(r => r[0]).filter(Boolean));
  const mae = Object.fromEntries(base.filter(r => r[0]).map(r => [r[0], r]));

  // leitura na hora: só listings ativos, janela curta (hoje-1 .. amanhã+1)
  const listings = (await listaListings(g)).filter(l => l.a === 'Sim');
  const { blocks, naoLidos } = await lerBloqueios(g, listings, addDia(hoje, -1), addDia(amanha, 1), CFG.listingsPorChamada, log);
  await herdaDivididos(g, blocks.filter(b => { const c = addDia(b.fim, 1); return c === hoje || c === amanha; }), log);
  const vivos = new Set(blocks.map(b => b.id));
  // listings que AINDA têm bloqueio manual valendo hoje (editar um bloqueio na Guesty pode trocar o ID: não é retirada)
  const bloqueadoHoje = new Set(blocks.filter(b => b.ini <= hoje && addDia(b.fim, 1) > hoje).map(b => b.lid));
  const lidos = new Set(listings.filter(l => !naoLidos.some(n => n.id === l.id)).map(l => l.id));

  const cands = [];
  for (const b of blocks) {                         // liberando hoje ou amanhã
    const checkout = addDia(b.fim, 1);
    if (checkout !== hoje && checkout !== amanha) continue;
    const m = mae[b.id];
    if (foraDoGov(b.un, b.tag, EXCLUIR)) continue;
    const antes = m ? String(m[I['Última noite']] || '') : '';
    const encurtado = antes && antes > b.fim;   // a planilha tinha um fim maior: alguém encurtou o bloqueio
    if (encurtado && retAvisados[b.id]) continue;
    cands.push({ id: b.id, lid: b.lid, un: b.un, checkout, nota: b.nota, categoria: m ? m[I['Categoria']] : '', encurtado, eraAte: encurtado ? antes : '' });
  }
  for (const m of base) {                           // retirado antes do previsto: estava na base, sumiu da Guesty hoje
    if (!m[0] || vivos.has(m[0]) || !lidos.has(m[I['Listing ID']]) || bloqueadoHoje.has(m[I['Listing ID']])) continue;
    const ini = String(m[I['Início']]), checkout = String(m[I['Checkout']]);
    if (!(ini <= amanha && checkout > hoje)) continue;  // só se o bloqueio estava valendo agora
    if (String(m[I['Status']]).startsWith('Encerrado')) continue;
    // retirado antes do previsto só é avisado UMA vez: se já saiu num aviso anterior, não volta (antes voltava todo dia com "libera hoje")
    if (retAvisados[m[0]]) continue;  // já avisado uma vez: não volta
    if (semMemoria) { retAvisados[m[0]] = hoje; continue; }  // 1ª execução: os retirados antigos já foram avisados nos dias anteriores
    if (foraDoGov(m[I['Unidade']], m[I['Prédio (tag)']], EXCLUIR)) continue;
    cands.push({ id: m[0], lid: m[I['Listing ID']], un: m[I['Unidade']], checkout: hoje, nota: m[I['Nota (Guesty)']], categoria: m[I['Categoria']], retirado: true, eraAte: String(m[I['Última noite']] || '') });
  }

  // regra → IA só nas dúvidas
  const duvidas = [];
  const [rg] = await sh.ler(P, ["'Regras GOV'!A2:F"]).catch(() => [[]]);
  const regras = lerRegrasGov(rg);
  for (const c of cands) {
    c.late = ehLate(c.nota);
    const d = regraDaAba(regras, c.nota) || decideRegra(c.categoria, c.nota);
    if (d) Object.assign(c, d); else duvidas.push(c);
  }
  const ia = await classificaIA(duvidas, log);
  for (const c of duvidas) {
    const r = ia[c.id];
    if (r && typeof r.repasse === 'boolean') Object.assign(c, { repasse: r.repasse, porque: 'IA: ' + (r.motivo || ''), ia: true });
    else Object.assign(c, { repasse: true, porque: 'conferir (sem regra)', duvida: true }); // na dúvida, avisa
  }
  const itens = cands.filter(c => c.repasse);

  // próximo check-in de cada unidade
  for (const i of itens) {
    const f = JSON.stringify([{ field: 'listingId', operator: '$eq', value: i.lid }, { field: 'status', operator: '$in', value: ['confirmed', 'reserved'] },
      { field: 'checkIn', operator: '$gte', value: i.checkout }]);
    try {
      const r = await g.get('/reservations?limit=1&sort=checkIn&fields=checkIn%20confirmationCode&filters=' + encodeURIComponent(f));
      const x = (r.results || [])[0];
      if (x) { i.proximo = String(x.checkInDateLocalized || x.checkIn).slice(0, 10); i.conf = x.confirmationCode || ''; }
    } catch (e) { i.porque += ' · reserva não consultada'; }
    i.p = prioridade(i.checkout, i.proximo);
    // a urgência vem SEMPRE da data do próximo check-in; a prioridade da aba Regras GOV só ordena dentro do grupo e marca :star:
    i.destaque = i.prio === 1 || i.late;
    i.novo = !jaAvisados.has(i.id);
  }
  const unicos = porUnidade(itens);
  itens.length = 0; itens.push(...unicos);
  itens.sort((a, b) => a.p - b.p || (a.prio || 3) - (b.prio || 3) || (a.checkout + a.un).localeCompare(b.checkout + b.un));

  // aba Repasse GOV (sobrescreve; histórico fica no Slack)
  const PR = ['URGENTE', 'Check-in amanhã', 'Check-in adiante', 'Sem reserva'];
  const tabela = [[`Repasse/limpeza GOV — atualizado em ${agora} (${turno})`], ['Unidades saindo de bloqueio hoje/amanhã que pedem repasse. Não edite: é refeito a cada aviso.'], [],
    ['Block ID', 'Unidade', 'Libera em', 'Prioridade', 'Próximo check-in', 'Reserva', 'Retirado antes?', 'Tipo', 'Nota (Guesty)', 'Por que repasse'],
    ...itens.map(i => [i.id, i.un, i.checkout, PR[i.p], i.proximo || '', i.conf || '', i.retirado ? 'Sim' : '', i.categoria || '', i.nota || '', i.porque])];
  const W = 10, larg = Math.max(tabela.length, anterior.length + 4);
  while (tabela.length < larg) tabela.push([]);
  await sh.escrever(P, [{ range: `'${ABA}'!A1`, values: tabela.map(r => { const x = r.slice(); while (x.length < W) x.push(''); return x; }) }]);

  const url = `https://docs.google.com/spreadsheets/d/${(process.env.POR_TIPO_PLANILHA_ID || '').trim() || '1D2NTisJXnlwv7ywgcXPu8kKEnbqwPLVc9jttEuqsF88'}/edit#gid=${(process.env.GID_LIMPEZA || '').trim() || '1898613828'}`;
  const texto = montaMensagem({ itens, grupo: GRUPO, hoje, turno, urlPlanilha: url });
  log(`${cands.length} liberando · ${itens.length} unidades pedem repasse · ${duvidas.length} pela IA (${duvidas.filter(d => d.ia).length} respondidos) · ${naoLidos.length} listings não lidos · webhook GOV ${WEBHOOK ? 'ok' : 'NÃO configurado'}`);
  if (!texto) log('Nada para avisar.');
  else if (/^(sim|true|1)$/i.test(process.env.SLACK_SIMULAR || '')) log('--- SIMULAÇÃO, mensagem não enviada ---\n' + texto);
  else if (!WEBHOOK) log('[sem MAKE_WEBHOOK_GOV] mensagem:\n' + texto);
  else {
    const r = await fetch(WEBHOOK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ canal: CANAL, texto }), signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('Webhook do Make respondeu ' + r.status);
    log('Aviso enviado ao Make.');
  }
  if (!/^(sim|true|1)$/i.test(process.env.SLACK_SIMULAR || '')) {
    for (const i of itens) if (i.retirado || i.encurtado) retAvisados[i.id] = hoje;
    for (const [k, d] of Object.entries(retAvisados)) if (d < addDia(hoje, -45)) delete retAvisados[k];
    await sh.escrever(P, [{ range: "'Tratativas'!A18:B18", values: [['GOV – encurtados/retirados já avisados (não editar)', JSON.stringify(retAvisados)]] }]).catch(e => log('memória GOV não gravada: ' + e.message));
  }
  await sh.escrever(P, [{ range: 'Painel!B7', values: [[`${agora} · GOV: ${itens.length} unidades para repasse (${itens.filter(i => i.p === 0).length} urgentes)`]] }]);
} catch (e) {
  console.error(e);
  try { await sh.escrever(P, [{ range: 'Painel!B7', values: [[`❌ GOV falhou em ${agora}: ${String(e.message || e).slice(0, 300)}`]] }]); } catch {}
  process.exit(1);
}
