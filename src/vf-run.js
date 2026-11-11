// Etapa separada: lê a aba Bloqueios da planilha mãe e alimenta a Direcionamento VF.
import { CFG, agoraSP } from './config.js';
import { criaSheets } from './sheets.js';
import { sincronizaVF } from './vf.js';
import { distribuiPorTipo } from './distribui.js';
import { hojeSP } from './config.js';

const sh = await criaSheets();
const P = CFG.planilha;
try {
  if (!CFG.vfPlanilha) throw new Error('VF_PLANILHA_ID vazio');
  const [painel, gab] = await sh.ler(P, ['Painel!B4', 'Bloqueios!A2:Y']);
  const ultima = String((painel[0] || [])[0] || '');
  if (/^(⏳|❌)/.test(ultima)) throw new Error('A planilha mãe não terminou bem na última execução (Painel!B4: ' + ultima.slice(0, 80) + ') — VF não atualizada');
  if (!gab.length) throw new Error('Aba Bloqueios da planilha mãe está vazia — VF não atualizada');
  const txt = await sincronizaVF(sh, CFG.vfPlanilha, gab);
  let txt2 = '';
  const PT = (process.env.POR_TIPO_PLANILHA_ID || '').trim() || '1D2NTisJXnlwv7ywgcXPu8kKEnbqwPLVc9jttEuqsF88';
  try { txt2 = ' · ' + await distribuiPorTipo(sh, CFG.vfPlanilha, PT, hojeSP(), agoraSP()); }
  catch (e) { console.error(e); txt2 = ` · ❌ distribuição falhou: ${String(e.message || e).slice(0, 150)}`; process.exitCode = 1; }
  await sh.escrever(P, [{ range: 'Painel!B6', values: [[`${agoraSP()} · ${txt}${txt2}`]] }]);
} catch (e) {
  console.error(e);
  try { await sh.escrever(P, [{ range: 'Painel!B6', values: [[`❌ VF falhou em ${agoraSP()}: ${String(e.message || e).slice(0, 300)}`]] }]); } catch {}
  process.exit(1);
}
