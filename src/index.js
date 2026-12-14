import { CFG, hojeSP, agoraSP, addDia } from './config.js';
import { criaSheets } from './sheets.js';
import { criaGuesty, listaListings, lerBloqueios, herdaDivididos } from './guesty.js';
import { HEAD, lerRegras, montaBase, aplicaResultados, resumo } from './gabarito.js';
import { corrigir } from './corrigir.js';
import { sincronizaVF } from './vf.js';
import { leOficial, sincronizaMae } from './regras-oficial.js';
import { planejaUltimoDia, aplicaUltimoDia } from './ultimo-dia.js';

const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);
const sh = await criaSheets();
const P = CFG.planilha;

try {
  const hoje = hojeSP();
  await sh.escrever(P, [{ range: 'Painel!B4', values: [[`⏳ Rodando desde ${agoraSP()}…`]] }]);

  // 1) Token (mesma aba Tokens que o Make usava)
  const [tk] = await sh.ler(CFG.tokensPlanilha, [`${CFG.tokensAba}!A1:Z`]);
  const linhas = tk.slice(1).filter(r => String(r[CFG.colConta] || '').trim() === CFG.conta);
  if (linhas.length !== 1) throw new Error(`Esperava 1 linha "${CFG.conta}" na aba ${CFG.tokensAba}, achei ${linhas.length}`);
  const g = criaGuesty(String(linhas[0][CFG.colToken] || '').trim(), CFG.intervaloMs);
  const me = await g.get('/accounts/me');
  if (me.name !== CFG.conta) throw new Error('Token não é da conta esperada: ' + me.name);

  // 2) Listings + calendário
  const listings = await listaListings(g);
  log(`${listings.length} listings`);
  const { blocks, naoLidos } = await lerBloqueios(g, listings, addDia(hoje, -CFG.diasAntes), addDia(hoje, CFG.diasDepois), CFG.listingsPorChamada, log);
  await herdaDivididos(g, blocks, log);
  log(`${blocks.length} bloqueios manuais lidos · ${naoLidos.length} listings não lidos`);

  // 2b) Regras: a planilha oficial manda; a aba Regras da mãe é uma cópia (se a oficial falhar, segue com a cópia atual)
  if (!/^(sim|true|1)$/i.test(process.env.REGRAS_SEM_SYNC || '')) {
    try { await sincronizaMae(sh, P, await leOficial(sh, (process.env.REGRAS_OFICIAL_ID || '').trim() || undefined), log); }
    catch (e) { log(`⚠️ Regras oficial não sincronizada (${e.message}) — usando a aba Regras atual da mãe`); }
  }

  // 3) Leitura FRESCA da planilha (depois da Guesty, para não perder edições feitas durante a execução)
  const [regrasRaw, atual, painel, logCol] = await sh.ler(P, ['Regras!A2:I', 'Bloqueios!A1:Z', 'Painel!B3', 'Log!A:A']);
  const modo = (CFG.modoForcado || String((painel[0] || [])[0] || 'SIMULAÇÃO')).trim().toUpperCase();
  const regras = lerRegras(regrasRaw);
  if (!regras.length) throw new Error('Nenhuma regra ativa na aba Regras — abortado por segurança');
  const agora = agoraSP();
  const { rows, acoes, nNovos } = montaBase({ blocks, naoLidos, regras, atual, hoje, agora });
  log(`modo ${modo} · ${regras.length} regras · ${acoes.length} divergentes · ${nNovos} novos`);

  // 4) Correções
  const resultados = await corrigir(g, acoes, modo, log);
  const { log: logRows, cont } = aplicaResultados({ rows, resultados, agora, modo });
  const txt = resumo({ total: rows.length, nNovos, cont, naoLidos });

  // 5) Escrita única: sobrescreve (sem limpar antes) + Log + Painel
  const W = 26;
  const tabela = [HEAD, ...rows].map(r => { const x = r.slice(0, W); while (x.length < W) x.push(''); return x; });
  while (tabela.length < atual.length) tabela.push(Array(W).fill(''));
  const lr = logRows.length ? logRows : [[agora, modo, '', '', '', '', '', '', '', '', 'Nenhuma alteração enviada']];
  await sh.garanteLinhas(P, 'Log', logCol.length + lr.length + 1);
  await sh.garanteLinhas(P, 'Bloqueios', tabela.length + 1);
  await sh.escrever(P, [
    { range: 'Bloqueios!A1', values: tabela },
    { range: `Log!A${logCol.length + 1}`, values: lr },
    { range: 'Painel!B4:B5', values: [[`${agora} · modo ${modo} · ${g.calls} chamadas Guesty · ${Math.round((Date.now() - t0) / 1000)}s`], [txt]] },
  ]);
  log('OK · ' + txt);

  // 5b) Cleaning no último dia (começa em SIMULAÇÃO; ULTIMO_DIA_MODO=AUTOMÁTICO aplica na Guesty)
  try {
    const modoUD = (process.env.ULTIMO_DIA_MODO || 'SIMULAÇÃO').trim().toUpperCase();
    const ud = await aplicaUltimoDia(g, planejaUltimoDia(rows, hoje), modoUD, log);
    const lista = ud.map(x => `${x.un} ${x.fim.slice(8, 10)}/${x.fim.slice(5, 7)} (${x.st})`).join(' · ');
    await sh.escrever(P, [{ range: "'Tratativas'!A20:B20", values: [['Cleaning no último dia – último resultado', `${agoraSP()} · modo ${modoUD} · ${ud.length} bloqueio(s)${lista ? ': ' + lista : ''}`]] }]);
  } catch (e) { log('⚠️ Cleaning no último dia falhou: ' + e.message); }

  // 6) Opcional (VF_JUNTO=sim): alimenta a VF na mesma execução. No agendamento, a VF roda separada às 10h (src/vf-run.js).
  if (CFG.vfPlanilha && CFG.vfJunto) {
    try {
      const vfTxt = await sincronizaVF(sh, CFG.vfPlanilha, rows, log);
      await sh.escrever(P, [{ range: 'Painel!B6', values: [[`${agoraSP()} · ${vfTxt}`]] }]);
    } catch (e) {
      console.error(e);
      await sh.escrever(P, [{ range: 'Painel!B6', values: [[`❌ VF falhou em ${agoraSP()}: ${String(e.message || e).slice(0, 300)}`]] }]);
      process.exitCode = 1;
    }
  }
} catch (e) {
  console.error(e);
  try { await sh.escrever(P, [{ range: 'Painel!B4', values: [[`❌ Falhou em ${agoraSP()}: ${String(e.message || e).slice(0, 300)}`]] }]); } catch {}
  process.exit(1); // GitHub Actions marca como falha e envia e-mail
}
