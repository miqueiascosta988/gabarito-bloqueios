// Rótulo do motivo na tela da Guesty (usado na planilha de regras) → valor que a API grava/retorna.
const API = { 'offboarding': 'Offboarded', 'maintenance issues': 'Maintenance', 'out of order': 'Emergency out of order', 'emergency': 'Emergency out of order' };
export const paraApi = m => { const x = String(m ?? '').trim(); return API[x.toLowerCase()] || x; };
