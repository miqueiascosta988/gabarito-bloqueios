// Aplica na Guesty as linhas aprovadas da planilha "Bloqueios 360 – Revisão" (aba Revisão).
// Colunas (linha 3 = cabeçalho): A Data · B Block ID · C Unidade · D Início · E Última noite · F Noites · G Nota atual ·
// H Motivo atual · I Status · J Motivo sugerido · K Nota sugerida · L Confiança · M Regra · N Por quê · O Cobrar quem ·
// P Motivo da cobrança · Q Já cobrado? · R DECISÃO · S Comentário · T Aplicado em
// Só aplica DECISÃO = OK e "Aplicado em" vazio. Nota sugerida que começa com "(manter)" mantém a nota atual.
export const MOTIVOS = ['Maintenance', 'Cleaning', 'Other', 'Owner block', 'Do not sell', 'Offboarded', 'Onboarding', 'Emergency out of order'];
const API = { offboarding: 'Offboarded' };

export function planejaRevisao(linhas, base) {
  // base: { [blockId]: { lid, ini, fim, nota } } vindo da aba Bloqueios da planilha mãe (datas ISO)
  const v = (r, i) => String(r[i] ?? '').trim();
  const plano = [], pulados = [];
  linhas.forEach((r, k) => {
    const linha = k + 4, id = v(r, 1);
    if (!id || v(r, 17).toUpperCase() !== 'OK' || v(r, 19)) return;
    const b = base[id];
    if (!b) { pulados.push({ linha, id, un: v(r, 2), porque: 'Block ID não encontrado na planilha mãe' }); return; }
    let mot = v(r, 9); mot = API[mot.toLowerCase()] || mot;
    if (!MOTIVOS.includes(mot)) { pulados.push({ linha, id, un: v(r, 2), porque: `motivo sugerido inválido ou proibido: "${mot}"` }); return; }
    const sug = v(r, 10), nota = !sug || /^\(manter\)/i.test(sug) ? b.nota : sug;
    plano.push({ linha, id, un: v(r, 2), lid: b.lid, ini: b.ini, fim: b.fim, mot, nota, deMot: v(r, 7), deNota: b.nota });
  });
  return { plano, pulados };
}
