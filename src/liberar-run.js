// Etapa "liberar": aplica na Guesty as liberações ALTA do dia (aba "Liberações" da planilha da conferência de manutenção).
// Antes de cada uma confere ao vivo que o bloqueio ainda é o mesmo (mesmo ID e mesma última noite). Depois lê de volta.
// Nada além disso: não cria, não apaga bloqueio inteiro, não mexe em motivo ou nota. LIBERAR_SIMULAR=sim só mostra o plano.
import { CFG, agoraSP, hojeSP, addDia } from './config.js';
import { criaSheets } from './sheets.js';
import { criaGuesty } from './guesty.js';
import { planejaLiberacoes } from './liberar.js';
const env = (k, d = '') => (process.env[k] ?? '').trim() || d;
const CONF = env('CONFERENCIA_PLANILHA_ID', '1H5SWxVtaMsmdSP2zfXYngl4SkT_b93lLzvSiJfAv5Uw');
const simular = env('LIBERAR_SIMULAR') === 'sim';
const refs = d => (d.data?.days || []).flatMap(x => (x.blockRefs || []).map(b => ({ ...b, dia: x.date })));
try {
  const sh = await criaSheets(), hoje = hojeSP();
  let lin;
  try { [lin] = await sh.ler(CONF, ["'Liberações'!A2:N"]); } catch (e) { console.log('Aba "Liberações" não encontrada (a conferência das 09:00 ainda não gravou) → nada a fazer.'); process.exit(0); }
  const { plano, pulados } = planejaLiberacoes(lin || [], hoje);
  console.log(`Liberações ALTA de hoje: ${plano.length}; puladas: ${pulados.length}.`);
  pulados.forEach(p => console.log(`  pulada ${p.un}: ${p.porque}`));
  if (!plano.length) process.exit(0);
  if (simular) { plano.forEach(p => console.log(`  [simulado] ${p.un}: última noite ${p.fim} → ${hoje} (libera ${p.de} a ${p.fim})`)); process.exit(0); }
  const [tk] = await sh.ler(CFG.tokensPlanilha, [`${CFG.tokensAba}!A1:Z`]);
  const lt = (tk || []).slice(1).filter(r => String(r[CFG.colConta] || '').trim() === CFG.conta);
  if (lt.length !== 1) throw new Error(`Esperava 1 linha "${CFG.conta}" na aba de tokens, achei ${lt.length}`);
  const g = criaGuesty(String(lt[0][CFG.colToken] || '').trim(), CFG.intervaloMs);
  const w = [];
  for (const p of plano) {
    let st;
    try {
      const antes = refs(await g.get(`/availability-pricing/api/calendar/listings/${p.lid}?startDate=${hoje}&endDate=${p.fim}`)).filter(b => b.type === 'm');
      const meu = antes.find(b => b._id === p.bid);
      if (!meu || String(meu.endDate).slice(0, 10) !== p.fim) st = 'Não aplicado – bloqueio mudou na Guesty desde as 09:00';
      else if (antes.some(b => b._id !== p.bid)) st = 'Não aplicado – há outro bloqueio manual no período';
      else {
        await g.put('/availability-pricing/api/calendar/listings/' + p.lid, { startDate: p.de, endDate: p.fim, status: 'available' });
        const depois = refs(await g.get(`/availability-pricing/api/calendar/listings/${p.lid}?startDate=${hoje}&endDate=${p.fim}`)).filter(b => b.type === 'm');
        const futuro = depois.filter(b => b.dia >= p.de), hojeOk = depois.some(b => b.dia === hoje);
        st = !futuro.length && hojeOk ? 'Aplicado' : !futuro.length ? 'Aplicado – conferir: hoje também ficou livre' : 'Conferir – ainda há bloqueio depois de hoje';
      }
    } catch (e) { st = 'Erro: ' + String(e.message).slice(0, 120); }
    console.log(`  ${st.padEnd(12)} ${p.un}: ${p.fim} → ${hoje}`);
    w.push({ range: `'Liberações'!M${p.linha}:N${p.linha}`, values: [[st, agoraSP()]] });
  }
  await sh.escrever(CONF, w);
  if (w.some(x => !/^Aplicado$/.test(x.values[0][0]))) process.exitCode = 1;
} catch (e) { console.error(e); process.exit(1); }
