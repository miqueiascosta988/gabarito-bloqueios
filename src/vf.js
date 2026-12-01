// Gabarito (planilha mãe) → Bloqueios VF (Direcionamento). Substitui o cenário do Make "Gabarito → Bloqueios VF (diário)".
// Escreve SOMENTE na aba Bloqueios da VF, colunas A–Y:
//   A–L, R, U–X → copiados do Gabarito
//   M–P         → recalculados com as Regras da VF
//   Q, S, T, Y  → copiados do Gabarito só quando lá estiverem preenchidos
// Nunca toca da coluna Z em diante (fórmulas, BI e colunas do time).
import { nrm } from './gabarito.js';

const pad = n => String(n).padStart(2, '0');
export function txtData(v, comHora) {
  if (typeof v !== 'number') return v ?? '';
  const d = new Date(Math.round((v - 25569) * 864e5));
  const s = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  return comHora ? `${s} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : s;
}
const cel = v => (v === null || v === undefined) ? '' : v;
const igual = (a, b) => String(cel(a)) === String(cel(b));
const norm = s => nrm(s).replace(/\s+/g, ' ').trim();

// Regras da VF: só "SIM" na coluna H ativa (mesmo critério do cenário do Make).
// Palavra-chave aceita várias separadas por ";" (no Make só funcionava uma).
export function regrasVF(raw) {
  return (raw || []).filter(r => r && r[0] !== '' && r[0] != null && String(r[7]).trim().toUpperCase() === 'SIM')
    .map(r => ({ p: Number(r[0]), kws: String(r[1] || '').split(';').map(norm).filter(Boolean),
      ex: String(r[2] || '').split(';').map(norm).filter(Boolean), cat: r[3], min: Number(r[6] || 0), mot: r[4] }))
    .filter(r => r.kws.length).sort((a, b) => a.p - b.p);
}
function classifica(regras, nota, noites) {
  const n = norm(nota); if (!n) return null;
  for (const r of regras) {
    const kw = r.kws.find(k => n.includes(k)); if (!kw) continue;
    if (r.ex.some(e => n.includes(e))) continue;
    if (noites < r.min) continue;
    return [r.cat, kw, r.p, r.mot];
  }
  return null;
}

// gab = linhas da aba Bloqueios da mãe (sem cabeçalho, colunas A–Y); vf = Bloqueios!A2:Y da VF
export function planejaVF({ gab, vf, regras, limiteLinhas = 1500 }) {
  const linhaPorId = {}, linhaPorChave = {}, lacunas = [];
  vf.forEach((r, i) => {
    if (!r || (!r[0] && !r[2])) { lacunas.push(i + 2); return; }
    if (r[0]) linhaPorId[r[0]] = i + 2;
    else linhaPorChave[`${r[2]}|${txtData(r[6])}|${txtData(r[7])}`] = i + 2;
  });
  let proxLinha = vf.length + 2;
  const linhaLivre = () => lacunas.length ? lacunas.shift() : proxLinha++;
  const data = [];
  let novos = 0, atualizados = 0, iguais = 0, vinculadosBI = 0;
  const vistos = new Set();
  for (const g of gab) {
    if (!g || !g[0] || vistos.has(g[0])) continue;
    vistos.add(g[0]);
    const inicio = txtData(g[6]), fim = txtData(g[7]), checkout = txtData(g[8]);
    const noites = Number(g[9]) || 0;
    const c = classifica(regras, g[10], noites) || ['', '', '', ''];
    const AaP = [g[0], cel(g[1]), cel(g[2]), cel(g[3]), cel(g[4]), cel(g[5]), inicio, fim, checkout, noites, cel(g[10]), cel(g[11]), ...c];
    const R = cel(g[17]);
    const UaX = [cel(g[20]), txtData(g[21]), txtData(g[22], true), txtData(g[23], true)];
    let row = linhaPorId[g[0]];
    if (!row) {
      const chave = `${g[2]}|${inicio}|${fim}`;
      if (linhaPorChave[chave]) { row = linhaPorChave[chave]; delete linhaPorChave[chave]; vinculadosBI++; }
    }
    const novo = !row;
    if (novo) row = linhaLivre();
    const atual = novo ? [] : (vf[row - 2] || []);
    const mudou = AaP.some((v, i) => !igual(v, i >= 6 && i <= 8 ? txtData(atual[i]) : atual[i])) ||
      !igual(R, atual[17]) ||
      UaX.some((v, i) => !igual(v, i === 0 ? atual[20] : txtData(atual[20 + i], i >= 2)));
    if (mudou || novo) {
      data.push({ range: `Bloqueios!A${row}:P${row}`, values: [AaP] });
      data.push({ range: `Bloqueios!R${row}`, values: [[R]] });
      data.push({ range: `Bloqueios!U${row}:X${row}`, values: [UaX] });
    }
    [[16, 'Q'], [18, 'S'], [19, 'T'], [24, 'Y']].forEach(([i, col]) => {
      const v = cel(g[i]);
      if (novo || (v !== '' && !igual(v, atual[i]))) data.push({ range: `Bloqueios!${col}${row}`, values: [[i === 19 ? txtData(v, true) : v]] });
    });
    if (novo) novos++; else if (mudou) atualizados++; else iguais++;
  }
  const alerta = proxLinha - 1 > limiteLinhas
    ? `ATENÇÃO: a VF passou de ${limiteLinhas} linhas; estenda as fórmulas de Z em diante até a linha ${proxLinha + 200}.` : '';
  return { data, novos, atualizados, iguais, vinculadosBI, alerta };
}

export async function sincronizaVF(sh, vfId, gab, log = console.log) {
  // Regras centralizadas: a VF usa a mesma planilha oficial da mãe (se a oficial falhar, segue com a aba Regras atual da VF)
  if (!/^(sim|true|1)$/i.test(process.env.REGRAS_SEM_SYNC || '')) {
    try { const { leOficial, sincronizaMae } = await import('./regras-oficial.js');
      await sincronizaMae(sh, vfId, await leOficial(sh, (process.env.REGRAS_OFICIAL_ID || '').trim() || undefined), m => log('VF › ' + m)); }
    catch (e) { log(`⚠️ VF: Regras oficial não sincronizada (${e.message}) — usando a aba Regras atual da VF`); }
  }
  const [vf, regrasRaw] = (await sh.api.spreadsheets.values.batchGet({ spreadsheetId: vfId, ranges: ['Bloqueios!A2:Y', 'Regras!A2:I'], valueRenderOption: 'UNFORMATTED_VALUE' }))
    .data.valueRanges.map(v => v.values || []);
  const regras = regrasVF(regrasRaw);
  if (!regras.length) throw new Error('VF: nenhuma regra ativa (coluna H = SIM) na aba Regras — abortado por segurança');
  const r = planejaVF({ gab, vf, regras });
  // grava em blocos para não estourar o tamanho de requisição do Sheets
  // a aba Bloqueios da VF tem limite de linhas: se a base cresceu, aumenta antes de gravar (senão "exceeds grid limits")
  const maxLinha = Math.max(0, ...r.data.map(d => Number((d.range.match(/(\d+)(?::|$)/) || [])[1] || 0)));
  const meta = await sh.api.spreadsheets.get({ spreadsheetId: vfId, fields: 'sheets.properties(sheetId,title,gridProperties.rowCount)' });
  const aba = meta.data.sheets.find(x => x.properties.title === 'Bloqueios').properties;
  if (maxLinha > aba.gridProperties.rowCount)
    await sh.api.spreadsheets.batchUpdate({ spreadsheetId: vfId, requestBody: { requests: [{ appendDimension: { sheetId: aba.sheetId, dimension: 'ROWS', length: maxLinha - aba.gridProperties.rowCount + 1000 } }] } });
  for (let i = 0; i < r.data.length; i += 3000) await sh.escrever(vfId, r.data.slice(i, i + 3000));
  const txt = `VF: ${r.novos} novos · ${r.atualizados} atualizados · ${r.iguais} iguais · ${r.vinculadosBI} vinculados BI${r.alerta ? ' · ' + r.alerta : ''}`;
  log(txt);
  return txt;
}
