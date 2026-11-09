const env = (k, d) => (process.env[k] ?? '').trim() || d;
export const CFG = {
  planilha: env('PLANILHA_ID', '1PYllo_S6fxO8FL_wk0d4Ek44Oliqc001m9GyPHn2pJc'),
  tokensPlanilha: env('TOKENS_PLANILHA_ID', '1Undd4w72D-b7vUrtsvSRXMf14nXTcL--mqQSOdIG9-8'),
  tokensAba: env('TOKENS_ABA', 'Tokens'),
  colConta: Number(env('TOKENS_COL_CONTA', '0')),
  colToken: Number(env('TOKENS_COL_TOKEN', '3')),
  vfPlanilha: env('VF_PLANILHA_ID', '1ipH-gRjvW--TB8tWdaJvPHkSYK7FivRdP9K0Qt-kvVg'), // vazio desliga
  vfJunto: env('VF_JUNTO', 'nao').toLowerCase() === 'sim',
  conta: env('CONTA_GUESTY', '360 Suítes'),
  modoForcado: env('MODO_FORCADO', ''),
  diasAntes: Number(env('DIAS_ANTES', '1')),
  diasDepois: Number(env('DIAS_DEPOIS', '400')),
  listingsPorChamada: Number(env('LISTINGS_POR_CHAMADA', '10')),
  intervaloMs: Number(env('INTERVALO_MS', '600')), // ~100 req/min, abaixo do limite da Guesty
};
const tz = 'America/Sao_Paulo';
export const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
export const agoraSP = () => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(new Date());
export const addDia = (s, k) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
