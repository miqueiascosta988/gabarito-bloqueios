// Etapa "aplicar revisão": grava na Guesty (motivo + nota) as linhas com DECISÃO = OK da planilha de revisão,
// confere lendo o calendário de volta e preenche "Aplicado em" e o Log. O token vem da planilha de tokens (nunca é logado).
// APLICAR_SIMULAR=sim → só mostra o plano, sem gravar nada.
import { CFG, agoraSP } from './config.js';
import { criaSheets } from './sheets.js';
import { criaGuesty } from './guesty.js';
import { planejaRevisao } from './aplicar-revisao.js';

const env = (k, d = '') => (process.env[k] ?? '').trim() || d;
const REV = env('REVISAO_PLANILHA_ID', '1b3sgaZ1jLHoa8_0XGLi9gsmHkAGDsIgeWwIZPnlQ3q8');
const simular = env('APLICAR_SIMULAR') === 'sim';

try {
  const sh = await criaSheets();
  // Na fase B automática só aplica se o dia foi aprovado: B1 = OK e D1 = hoje.
  if (env('APLICAR_EXIGE_OK') === 'sim') {
    const [cab] = await sh.ler(REV, ['Revisão!A1:D1']);
    const c = (cab || [])[0] || [], d1 = String(c[3] || '').trim(), m = d1.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    const iso = m ? `${m[3]}-${m[2]}-${m[1]}` : d1.slice(0, 10), hoje = agoraSP().slice(0, 10);
    if (String(c[1] || '').trim().toUpperCase() !== 'OK' || iso !== hoje) { console.log(`Revisão de hoje não aprovada (B1="${c[1] || ''}", D1="${d1}") → nada aplicado.`); process.exit(0); }
  }
  const [rev] = await sh.ler(REV, ['Revisão!A4:T']);
  const [mae] = await sh.ler(CFG.planilha, ['Bloqueios!A1:K']);
  const [tk] = await sh.ler(CFG.tokensPlanilha, [`${CFG.tokensAba}!A1:Z`]);
  const h = (mae[0] || []).map(x => String(x).trim()), c = k => h.indexOf(k);
  const base = {};
  for (const r of mae.slice(1)) if (r[c('Block ID')]) base[r[c('Block ID')]] = { lid: r[c('Listing ID')], ini: r[c('Início')], fim: r[c('Última noite')], nota: String(r[c('Nota (Guesty)')] ?? '') };
  const { plano, pulados } = planejaRevisao(rev || [], base);
  console.log(`Revisão: ${plano.length} linha(s) OK para aplicar, ${pulados.length} pulada(s).`);
  pulados.forEach(p => console.log(`  pulada linha ${p.linha} ${p.un}: ${p.porque}`));
  if (simular) { plano.forEach(p => console.log(`  [simulado] ${p.un} ${p.ini}→${p.fim}: ${p.deMot} → ${p.mot} · nota: "${p.nota.slice(0, 60)}"`)); process.exit(0); }
  if (!plano.length) process.exit(0);

  const linhas = tk.slice(1).filter(r => String(r[CFG.colConta] || '').trim() === CFG.conta);
  if (linhas.length !== 1) throw new Error(`Esperava 1 linha "${CFG.conta}" na aba ${CFG.tokensAba}, achei ${linhas.length}`);
  const g = criaGuesty(String(linhas[0][CFG.colToken] || '').trim(), CFG.intervaloMs);

  const escrita = [], log = [];
  let ok = 0, falha = 0;
  for (const p of plano) {
    let st;
    try {
      await g.put('/availability-pricing/api/calendar/listings/' + p.lid, { startDate: p.ini, endDate: p.fim, status: 'unavailable', blockReason: p.mot, note: p.nota });
      const d = await g.get(`/availability-pricing/api/calendar/listings/${p.lid}?startDate=${p.ini}&endDate=${p.fim}`);
      const refs = (d.data?.days || []).flatMap(x => x.blockRefs || []).filter(b => b.type === 'm');
      const certo = refs.length && refs.every(b => b.blockReason === p.mot && (b.note || '') === p.nota);
      st = certo ? 'ok' : 'conferir';
      certo ? ok++ : falha++;
    } catch (e) { st = 'erro: ' + String(e.message).slice(0, 120); falha++; }
    console.log(`  ${st.padEnd(9)} ${p.un}: ${p.deMot} → ${p.mot} · "${p.nota.slice(0, 60)}"`);
    escrita.push({ range: `Revisão!T${p.linha}`, values: [[`${agoraSP()} · ${st}`]] });
    log.push([agoraSP(), 'Aplicação', `${p.deMot} → ${p.mot} · nota padronizada`, 1, `${p.un} (${p.id})`, st, `nota antes: ${p.deNota.slice(0, 120)}`]);
  }
  await sh.escrever(REV, escrita);
  const [lg] = await sh.ler(REV, ['Log!A1:A']);
  const ini = (lg || []).length + 1;
  await sh.garanteLinhas(REV, 'Log', ini + log.length);
  await sh.escrever(REV, [{ range: `Log!A${ini}:G${ini + log.length - 1}`, values: log }]);
  console.log(`Aplicado: ${ok} ok, ${falha} com erro/conferir.`);
  if (falha) process.exitCode = 1;
} catch (e) {
  console.error(e);
  process.exit(1);
}
