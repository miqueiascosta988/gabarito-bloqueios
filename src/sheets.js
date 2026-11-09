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
    async escrever(id, data) {
      await api.spreadsheets.values.batchUpdate({ spreadsheetId: id, requestBody: { valueInputOption: 'RAW', data } });
    },
  };
}
