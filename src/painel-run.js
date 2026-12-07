// Grava a planilha "Bloqueios 360 – Painel" (só 4 abas): Resumo, Painel diário, Base painel e Histórico.
// Resumo, Painel diário e Base painel são reescritos a cada execução; o Histórico ganha (ou substitui) a linha do dia.
export const PAINEL_ID = (process.env.PAINEL_PLANILHA_ID || '').trim() || '1cZyJlNWzCubvz_1D1nj8mRgYaL2jF9jfcH8YlwwIaTc';
const ABAS = { resumo: [70004, 'Resumo'], painel: [70001, 'Painel diário'], base: [70002, 'Base painel'], hist: [70003, 'Histórico'] };
const neg = (sheetId, r0, r1, size) => ({ repeatCell: { range: { sheetId, startRowIndex: r0, endRowIndex: r1, startColumnIndex: 0, endColumnIndex: 12 },
  cell: { userEnteredFormat: { textFormat: size ? { bold: true, fontSize: size } : { bold: true } } }, fields: 'userEnteredFormat.textFormat' } });
const pct = (sheetId, col) => ({ repeatCell: { range: { sheetId, startRowIndex: 1, startColumnIndex: col, endColumnIndex: col + 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'PERCENT', pattern: '0.0%' } } }, fields: 'userEnteredFormat.numberFormat' } });

export async function gravaPainel(sh, { resumo, painel, base, hist }, cabHist, id = PAINEL_ID) {
  const meta = await sh.api.spreadsheets.get({ spreadsheetId: id, fields: 'sheets.properties(sheetId,title)' });
  const tem = new Set(meta.data.sheets.map(s => s.properties.sheetId));
  const faltam = Object.values(ABAS).filter(([sid]) => !tem.has(sid)).map(([sheetId, title]) => ({ addSheet: { properties: { sheetId, title } } }));
  if (faltam.length) await sh.api.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests: faltam } });
  for (const k of ['resumo', 'painel', 'base']) await sh.api.spreadsheets.values.clear({ spreadsheetId: id, range: `'${ABAS[k][1]}'!A1:Z2000` });
  const [h] = await sh.ler(id, ["'Histórico'!A1:A2000"]);
  let linha = (h || []).findIndex(r => r[0] === hist[0]) + 1;
  if (!linha) linha = Math.max(2, (h || []).length + 1);
  await sh.escrever(id, [{ range: "'Resumo'!A1", values: resumo }, { range: "'Painel diário'!A1", values: painel }, { range: "'Base painel'!A1", values: base },
    { range: "'Histórico'!A1", values: [cabHist] }, { range: `'Histórico'!A${linha}`, values: [hist] }]);
  const [R, P, B, H] = ['resumo', 'painel', 'base', 'hist'].map(k => ABAS[k][0]);
  const f = [neg(R, 0, 1, 14), neg(R, 3, 4), neg(R, 6, 8), neg(P, 0, 1, 14), neg(B, 0, 1), neg(H, 0, 1), pct(H, 3), pct(H, 5), neg(R, resumo.length - 1, resumo.length)];
  painel.forEach((r, i) => { if (i > 0 && r.length === 1 && r[0] && r[0] !== 'Nenhum') f.push(neg(P, i, i + 2)); });
  f.push({ updateDimensionProperties: { range: { sheetId: R, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 280 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId: P, dimension: 'COLUMNS', startIndex: 0, endIndex: 2 }, properties: { pixelSize: 280 }, fields: 'pixelSize' } });
  await sh.api.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests: f } });
  return linha;
}
