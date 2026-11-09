// Cria/garante a estrutura da planilha mãe. Não apaga nada: só cria abas faltantes e cabeçalhos vazios.
import { CFG } from './config.js';
import { criaSheets } from './sheets.js';
import { HEAD } from './gabarito.js';

const ESTRUTURA = {
  Regras: [['Prioridade', 'Palavra-chave', 'Exceções', 'Categoria', 'Motivo (EN)', 'Motivo (PT)', 'Mín. noites', 'Ativa', 'Observação']],
  Bloqueios: [HEAD],
  Painel: [['Gabarito de bloqueios – 360 Suítes'], [''], ['Modo', 'SIMULAÇÃO'], ['Última execução', ''], ['Resumo', ''], ['Envio VF', '']],
  Log: [['Data', 'Modo', 'Unidade', 'Block ID', 'Início', 'Última noite', 'Nota', 'De', 'Para', 'Origem', 'Resultado']],
};
const sh = await criaSheets();
const meta = await sh.api.spreadsheets.get({ spreadsheetId: CFG.planilha, fields: 'sheets.properties' });
const abas = Object.fromEntries(meta.data.sheets.map(s => [s.properties.title, s.properties.sheetId]));
const faltam = Object.keys(ESTRUTURA).filter(n => !(n in abas));
if (faltam.length) {
  const r = await sh.api.spreadsheets.batchUpdate({ spreadsheetId: CFG.planilha, requestBody: { requests: faltam.map(title => ({ addSheet: { properties: { title } } })) } });
  r.data.replies.forEach((x, i) => { abas[faltam[i]] = x.addSheet.properties.sheetId; });
  console.log('Abas criadas:', faltam.join(', '));
}
const data = [];
for (const [aba, vals] of Object.entries(ESTRUTURA)) {
  const [atual] = await sh.ler(CFG.planilha, [`${aba}!A1:Z${vals.length}`]);
  if (atual.some(r => r.some(c => String(c).trim()))) { console.log(`${aba}: já tem conteúdo, mantido`); continue; }
  data.push({ range: `${aba}!A1`, values: vals }); console.log(`${aba}: cabeçalho gravado`);
}
if (data.length) await sh.escrever(CFG.planilha, data);
// Validação do modo + congelar cabeçalhos
const req = [
  { setDataValidation: { range: { sheetId: abas.Painel, startRowIndex: 2, endRowIndex: 3, startColumnIndex: 1, endColumnIndex: 2 },
    rule: { condition: { type: 'ONE_OF_LIST', values: [{ userEnteredValue: 'SIMULAÇÃO' }, { userEnteredValue: 'AUTOMÁTICO' }] }, strict: true, showCustomUi: true } } },
  ...['Regras', 'Bloqueios', 'Log'].map(n => ({ updateSheetProperties: { properties: { sheetId: abas[n], gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } })),
];
await sh.api.spreadsheets.batchUpdate({ spreadsheetId: CFG.planilha, requestBody: { requests: req } });
console.log('Estrutura OK');
