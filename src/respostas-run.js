// Etapa "respostas": copia as respostas às cobranças do bot para a aba Respostas da planilha de revisão.
// Só lê o Slack e só acrescenta linhas (nunca apaga nem altera o que o Miqueias preencheu).
import { criaSheets } from './sheets.js';
import { coletaRespostas, CAB, MARCA } from './respostas.js';

const env = (k, d = '') => (process.env[k] ?? '').trim() || d;
const REV = env('REVISAO_PLANILHA_ID', '1b3sgaZ1jLHoa8_0XGLi9gsmHkAGDsIgeWwIZPnlQ3q8');
const tok = env('SLACK_BOT_TOKEN'), tokU = env('SLACK_USER_TOKEN');

try {
  if (!tok) throw new Error('SLACK_BOT_TOKEN não configurado');
  const sh = await criaSheets();
  const meta = await sh.api.spreadsheets.get({ spreadsheetId: REV, fields: 'sheets.properties.title' });
  if (!meta.data.sheets.some(s => s.properties.title === 'Respostas')) {
    await sh.api.spreadsheets.batchUpdate({ spreadsheetId: REV, requestBody: { requests: [{ addSheet: { properties: { title: 'Respostas', gridProperties: { frozenRowCount: 1 } } } }] } });
    await sh.escrever(REV, [{ range: 'Respostas!A1', values: [CAB] }]);
  }
  await sh.escrever(REV, [{ range: 'Respostas!M1', values: [['Origem']] }]);
  const [atual] = await sh.ler(REV, ['Respostas!A1:M']);
  const jaVistos = new Set((atual || []).slice(1).map(r => String(r[6] || '')).filter(Boolean));
  const dias = Number(env('RESPOSTAS_DIAS', '3')), excluir = ['vitor@360suites.com.br'];
  const novas = await coletaRespostas(tok, { dias, jaVistos, excluir });
  // cobranças enviadas pelo Slack do Miqueias: lê só as respostas às mensagens com a marca da cobrança
  if (tokU) {
    try { const u = await coletaRespostas(tokU, { dias, jaVistos, excluir, marca: MARCA }); u.forEach(l => { l[12] = 'DM (Slack do Miqueias)'; }); novas.push(...u); }
    catch (e) { console.warn('Não li as respostas no Slack do Miqueias (escopos im:read/im:history no User Token):', e.message); }
    novas.sort((a, b) => Number(a[6]) - Number(b[6]));
  }
  if (novas.length) {
    const ini = Math.max((atual || []).length, 1) + 1;
    await sh.escrever(REV, [{ range: `Respostas!A${ini}:M${ini + novas.length - 1}`, values: novas }]);
  }
  console.log(`Respostas: ${novas.length} nova(s) gravada(s) na aba Respostas (${jaVistos.size} já existiam).`);
} catch (e) {
  console.error(e);
  process.exit(1);
}
