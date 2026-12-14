import { google } from 'googleapis';

export async function criaSheets() {
  const scopes = ['https://www.googleapis.com/auth/spreadsheets'];
  const raw = (process.env.GOOGLE_CREDENTIALS || '').trim();
  const auth = new google.auth.GoogleAuth(raw ? { credentials: JSON.parse(raw), scopes } : { scopes });
  const api = google.sheets({ version: 'v4', auth });
  return {
    api,
    async ler(id, ranges) {
      const r = await api.spreadsheets.values.batchGet({ spreadsheetId: id, ranges, valueRenderOption: 'FORMATTED_VALUE' });
      return (r.data.valueRanges || []).map(v => v.values || []);
    },
    // Garante que a aba tenha pelo menos `linhas` linhas (a escrita fora da grade falha: "exceeds grid limits")
    async garanteLinhas(id, aba, linhas, folga = 2000) {
      const m = await api.spreadsheets.get({ spreadsheetId: id, fields: 'sheets.properties(sheetId,title,gridProperties.rowCount)' });
      const sp = (m.data.sheets || []).map(x => x.properties).find(x => x.title === aba);
      if (!sp || sp.gridProperties.rowCount >= linhas) return;
      await api.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests: [{ appendDimension: { sheetId: sp.sheetId, dimension: 'ROWS', length: linhas - sp.gridProperties.rowCount + folga } }] } });
    },
    async escrever(id, data) {
      await api.spreadsheets.values.batchUpdate({ spreadsheetId: id, requestBody: { valueInputOption: 'RAW', data } });
    },
  };
}
