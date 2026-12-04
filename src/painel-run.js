// Grava o painel na planilha Bloqueios_por_tipo: "Painel diário" (recriado todo dia, sem tabelas dinâmicas),
// "Base painel" (lista completa) e "Histórico" (uma linha por dia; reescreve a linha do dia se rodar de novo).
export const PAINEL_ID = '1D2NTisJXnlwv7ywgcXPu8kKEnbqwPLVc9jttEuqsF88';
const IDS = { painel: 70001, base: 70002, hist: 70003 };
const negrito = (sheetId, r0, r1, c1 = 18) => ({ repeatCell: { range: { sheetId, startRowIndex: r0, endRowIndex: r1, startColumnIndex: 0, endColumnIndex: c1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });

export async function gravaPainel(sh, { painel, base, hist }, cabHist, id = PAINEL_ID) {
  const meta = await sh.api.spreadsheets.get({ spreadsheetId: id, fields: 'sheets.properties(sheetId,title)' });
  const tem = new Set(meta.data.sheets.map(s => s.properties.sheetId));
  const req = [];
  if (tem.has(IDS.painel)) req.push({ deleteSheet: { sheetId: IDS.painel } });   // remove as tabelas dinâmicas antigas
  req.push({ addSheet: { properties: { sheetId: IDS.painel, title: 'Painel diário', index: 0, gridProperties: { rowCount: 400, columnCount: 12 } } } });
  if (!tem.has(IDS.hist)) req.push({ addSheet: { properties: { sheetId: IDS.hist, title: 'Histórico', index: 1, gridProperties: { rowCount: 2000, columnCount: 20, frozenRowCount: 1 } } } });
  await sh.api.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests: req } });
  await sh.api.spreadsheets.values.clear({ spreadsheetId: id, range: "'Base painel'!A1:Q2000" });
  if (tem.has(IDS.hist)) await sh.api.spreadsheets.values.clear({ spreadsheetId: id, range: `'Histórico'!${String.fromCharCode(65 + cabHist.length)}1:Z2000` });  // colunas antigas
  // histórico: substitui a linha do dia, se já existir
  const [h] = await sh.ler(id, ["'Histórico'!A1:A2000"]);
  let linha = (h || []).findIndex(r => r[0] === hist[0]) + 1;
  if (!linha) linha = Math.max(2, (h || []).length + 1);
  await sh.escrever(id, [{ range: "'Painel diário'!A1", values: painel }, { range: "'Base painel'!A1", values: base },
    { range: "'Histórico'!A1", values: [cabHist] }, { range: `'Histórico'!A${linha}`, values: [hist] }]);
  // formatação leve: título, cabeçalhos das tabelas e percentuais do histórico
  const fmt = [negrito(IDS.painel, 0, 1), negrito(IDS.base, 0, 1), negrito(IDS.hist, 0, 1),
    { repeatCell: { range: { sheetId: IDS.painel, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true, fontSize: 14 } } }, fields: 'userEnteredFormat.textFormat' } },
    { repeatCell: { range: { sheetId: IDS.hist, startRowIndex: 1, startColumnIndex: 3, endColumnIndex: 4 }, cell: { userEnteredFormat: { numberFormat: { type: 'PERCENT', pattern: '0.0%' } } }, fields: 'userEnteredFormat.numberFormat' } },
    { repeatCell: { range: { sheetId: IDS.hist, startRowIndex: 1, startColumnIndex: 5, endColumnIndex: 6 }, cell: { userEnteredFormat: { numberFormat: { type: 'PERCENT', pattern: '0.0%' } } }, fields: 'userEnteredFormat.numberFormat' } },
    { updateDimensionProperties: { range: { sheetId: IDS.painel, dimension: 'COLUMNS', startIndex: 0, endIndex: 3 }, properties: { pixelSize: 260 }, fields: 'pixelSize' } }];
  painel.forEach((r, i) => { if (r.length === 1 && i > 1 && r[0]) fmt.push(negrito(IDS.painel, i, i + 1)); else if (painel[i - 1]?.length === 1 && painel[i - 1][0] && r.length > 1) fmt.push(negrito(IDS.painel, i, i + 1)); });
  await sh.api.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests: fmt } });
  return linha;
}
