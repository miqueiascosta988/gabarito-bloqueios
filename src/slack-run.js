// 11h: lê cada aba da Bloqueios_por_tipo, compara com o último aviso e avisa só os times com novidade.
// Configuração e estado ficam na aba "Slack" da própria Bloqueios_por_tipo:
//   A Aba | B Canal (ID) | C Grupo do Slack (ID) | D Ativo | E Último aviso | F Resultado | G Estado (não editar)
import { agoraSP } from './config.js';
import { criaSheets } from './sheets.js';
import { comparaAba, montaMensagem, postaSlack } from './slack.js';

const ID = (process.env.POR_TIPO_PLANILHA_ID || '').trim() || '1D2NTisJXnlwv7ywgcXPu8kKEnbqwPLVc9jttEuqsF88';
const TOKEN = (process.env.SLACK_BOT_TOKEN || '').trim();
const SIMULAR = /^(sim|true|1)$/i.test(process.env.SLACK_SIMULAR || '');
const URL = `https://docs.google.com/spreadsheets/d/${ID}/edit`;

const sh = await criaSheets();
const meta = await sh.api.spreadsheets.get({ spreadsheetId: ID, fields: 'sheets.properties(sheetId,title)' });
const gid = Object.fromEntries(meta.data.sheets.map(s => [s.properties.title, s.properties.sheetId]));
const [cfg] = await sh.ler(ID, ['Slack!A2:G']);
if (!cfg.length) throw new Error('Aba "Slack" vazia na Bloqueios_por_tipo');
if (!TOKEN && !SIMULAR) throw new Error('SLACK_BOT_TOKEN não configurado');

const abas = cfg.map((r, i) => ({ linha: i + 2, aba: String(r[0] || '').trim(), canal: String(r[1] || '').trim(), grupo: String(r[2] || '').trim(),
  ativo: !/^n(ao|ão)$/i.test(String(r[3] || 'Sim').trim()), estado: String(r[6] || '') })).filter(a => a.aba);
const dados = await sh.ler(ID, abas.map(a => `'${a.aba}'!A5:P`));

const agora = agoraSP(), escrita = [];
let falhas = 0;
for (const [i, a] of abas.entries()) {
  if (!(a.aba in gid)) { escrita.push({ range: `Slack!F${a.linha}`, values: [[`❌ ${agora}: aba não existe`]] }); falhas++; continue; }
  let anterior = null; try { anterior = a.estado ? JSON.parse(a.estado) : null; } catch { anterior = null; }
  const c = comparaAba(dados[i], anterior || {});
  const estado = JSON.stringify(c.atual);
  let res;
  if (!anterior) res = `Linha de base gravada (${c.ativos} ativos) — avisos a partir da próxima mudança`;
  else if (!c.novos && !c.alterados) res = `Sem novidade (${c.ativos} ativos)`;
  else if (!a.ativo) res = `Desativado — ${c.novos} novos, ${c.alterados} alterados`;
  else if (!a.canal || !a.grupo) { res = `❌ Falta Canal ou Grupo — ${c.novos} novos, ${c.alterados} alterados`; falhas++; }
  else {
    const texto = montaMensagem({ grupo: a.grupo, aba: a.aba, urlAba: `${URL}#gid=${gid[a.aba]}`, urlPlanilha: URL, ...c });
    if (SIMULAR) { console.log(`[simulação] ${a.canal}: ${texto}`); res = `Simulado — ${c.novos} novos, ${c.alterados} alterados`; }
    else {
      try { await postaSlack(TOKEN, a.canal, texto); res = `✅ Avisado — ${c.novos} novos, ${c.alterados} alterados`; }
      catch (e) { res = `❌ ${e.message}`; falhas++; }
    }
  }
  console.log(`${a.aba}: ${res}`);
  // Só avança o estado quando o aviso saiu (ou não era necessário); se falhou, tenta de novo amanhã com as mesmas novidades
  const avanca = !res.startsWith('❌') && !res.startsWith('Simulado');
  escrita.push({ range: `Slack!E${a.linha}:G${a.linha}`, values: [[res.startsWith('✅') ? agora : '', `${agora} · ${res}`, avanca ? estado : a.estado]] });
}
// E (Último aviso) só muda quando houve aviso de fato
for (const w of escrita) if (w.values[0].length === 3 && w.values[0][0] === '') {
  const linha = Number(w.range.match(/E(\d+)/)[1]); const old = cfg[linha - 2] || [];
  w.values[0][0] = old[4] || '';
}
await sh.escrever(ID, escrita);
if (falhas) { console.error(`${falhas} aba(s) com problema — veja a coluna F da aba Slack`); process.exit(1); }
