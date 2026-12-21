// Liberação automática (reduzir bloqueio de manutenção) — só confiança ALTA, decidida pela conferência de manutenção das 09:00.
// Aba "Liberações" da planilha da conferência: A Data · B Block ID · C Listing ID (Guesty) · D Unidade · E Início · F Última noite atual ·
// G Nova última noite · H Motivo · I Nota · J Subcategoria · K Confiança · L Por quê · M Status · N Aplicado em
import { addDia } from './config.js';
export const MAX_DIA = 10;   // trava: no máximo 10 liberações automáticas por dia
const OP_PROPRIA = /^(SI|IP|RC)\d/i;
export function planejaLiberacoes(linhas, hoje) {
  const v = (r, i) => String(r[i] ?? '').trim(), dm = `${hoje.slice(8, 10)}/${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`;
  const plano = [], pulados = [];
  linhas.forEach((r, k) => {
    const linha = k + 2;
    if (v(r, 0) !== dm || v(r, 12) !== 'Pendente') return;
    const it = { linha, bid: v(r, 1), lid: v(r, 2), un: v(r, 3), ini: v(r, 4), fim: v(r, 5), nova: v(r, 6), conf: v(r, 10) };
    const pula = m => pulados.push({ ...it, porque: m });
    if (it.conf !== 'ALTA') return pula('confiança não é ALTA');
    if (OP_PROPRIA.test(it.un) || /vabimob/i.test(v(r, 8))) return pula('Operação Própria (Vabimob): nunca alterar');
    if (!it.bid || !it.lid || !/^\d{4}-\d{2}-\d{2}$/.test(it.fim) || it.nova !== hoje) return pula('linha incompleta ou de outro dia');
    if (!(it.ini <= hoje && hoje < it.fim)) return pula('bloqueio não está ativo ou já termina hoje');
    plano.push({ ...it, de: addDia(hoje, 1) });
  });
  return { plano: plano.slice(0, MAX_DIA), pulados: [...pulados, ...plano.slice(MAX_DIA).map(p => ({ ...p, porque: `acima do limite de ${MAX_DIA} por dia` }))] };
}
