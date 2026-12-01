// Lógica pura (sem rede): regras, montagem das linhas e aplicação dos resultados. Testável.
import { addDia } from './config.js';

export const HEAD = ['Block ID', 'Listing ID', 'Unidade', 'Prédio (tag)', 'Housi', 'Listing ativo', 'Início', 'Última noite', 'Checkout', 'Noites', 'Nota (Guesty)', 'Motivo atual (EN)', 'Categoria', 'Palavra-chave encontrada', 'Regra (prioridade)', 'Motivo pela regra (EN)', 'MOTIVO A APLICAR (preencher)', 'Status', 'Última ação', 'Data da última ação', 'Criado por', 'Criado em', 'Primeira leitura', 'Última leitura', 'Observações'];
export const I = Object.fromEntries(HEAD.map((h, i) => [h, i]));
export const nrm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Bloqueios de parceiro (vabimob, na nota ou em quem criou) nunca são alterados nem cobrados
export const intocavel = (nota, por) => /vabimob/i.test(`${nota || ''} ${por || ''}`);
// Cleaning no último dia (dedetização, vazamento/goteira, higienização, pintura): o pedaço Cleaning é proposital
export const KW_ULTIMO_DIA = ['dedetiza', 'barata', 'vazament', 'goteira', 'higieniz', 'pintura'];
export const ehUltimoDia = nota => { const n = nrm(nota); return KW_ULTIMO_DIA.some(k => n.includes(k)); };
const lista = s => String(s ?? '').split(';').map(x => nrm(x).trim()).filter(Boolean);

// Regras: Prioridade | Palavra-chave | Exceções | Categoria | Motivo (EN) | Motivo (PT) | Mín. noites | Ativa | Observação
export function lerRegras(raw) {
  return raw.filter(r => r[1] && r[3] && r[4] && nrm(r[7] || 'sim').trim() !== 'nao')
    .map(r => ({ p: Number(r[0]) || 99999, kw: lista(r[1]), ex: lista(r[2]), cat: String(r[3]).trim(), mot: String(r[4]).trim(), min: Number(r[6]) || 0 }))
    .filter(r => r.kw.length).sort((a, b) => a.p - b.p);
}
export function classifica(regras, nota, noites) {
  const n = nrm(nota); if (!n.trim()) return null;
  for (const r of regras) { const k = r.kw.find(k => n.includes(k)); if (k && !r.ex.some(e => n.includes(e)) && noites >= r.min) return { ...r, k }; }
  return null;
}
const noitesDe = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5) + 1;

// atual = valores da aba Bloqueios (com cabeçalho). Colunas lidas pelo nome.
export function montaBase({ blocks, naoLidos, regras, atual, hoje, agora }) {
  const h0 = (atual[0] || []).map(x => String(x).trim());
  const ALIAS = { 'Categoria': ['Categoria', 'Categoria (regra)'], 'Regra (prioridade)': ['Regra (prioridade)', 'Regra nº'] };
  const col = nome => { for (const n of ALIAS[nome] || [nome]) { const i = h0.indexOf(n); if (i >= 0) return i; } return -1; };
  const map = HEAD.map(col);
  const prev = {}, ordem = [];
  for (const r of atual.slice(1)) { if (!r[0] || prev[r[0]]) continue; prev[r[0]] = HEAD.map((_, j) => map[j] >= 0 ? (r[map[j]] ?? '') : ''); ordem.push(r[0]); }
  const novos = Object.fromEntries(blocks.map(b => [b.id, b]));
  const naoLidosSet = new Set(naoLidos.map(x => x.id ?? x));
  const rows = [], acoes = [];
  const monta = (b, p) => {
    const noites = noitesDe(b.ini, b.fim), checkout = addDia(b.fim, 1);
    const rg = classifica(regras, b.nota, noites);
    const manual = p ? String(p[I['MOTIVO A APLICAR (preencher)']] || '').trim() : '';
    const alvo = manual || (rg ? rg.mot : '');
    const temNota = String(b.nota).trim() !== '';
    let st;
    if (checkout <= hoje) st = 'Encerrado';
    else if (intocavel(b.nota, b.por)) st = 'Parceiro (vabimob) – não alterar';
    else if (!alvo) st = b.mot ? (temNota ? 'Sem regra – conferir' : 'Sem nota – conferir') : (temNota ? 'Preencher – sem regra e sem motivo' : 'Preencher – sem nota e sem motivo');
    else if (alvo === b.mot) st = 'OK';
    else if (b.mot === 'Cleaning' && !manual && ehUltimoDia(b.nota)) st = 'OK – último dia como Cleaning';
    else if (b.a !== 'Sim') st = 'Listing inativo – não alterado';
    else { st = 'Divergente'; acoes.push({ id: b.id, lid: b.lid, un: b.un, ini: b.ini, fim: b.fim, nota: b.herdado ? (b.notaOrig || '') : b.nota, de: b.mot, para: alvo, origem: manual ? 'manual' : 'regra ' + rg.p }); }
    const g = k => (p ? p[I[k]] : '');
    return [b.id, b.lid, b.un, b.tag, b.h, b.a, b.ini, b.fim, checkout, noites, b.nota, b.mot, rg ? rg.cat : '', rg ? rg.k : '', rg ? rg.p : '', rg ? rg.mot : '', manual, st,
      g('Última ação'), g('Data da última ação'), b.por, b.em, g('Primeira leitura') || agora, agora, g('Observações')];
  };
  for (const id of ordem) {
    if (novos[id]) { rows.push(monta(novos[id], prev[id])); delete novos[id]; continue; }
    const r = prev[id].slice(), s = I['Status'];
    if (naoLidosSet.has(r[I['Listing ID']])) { rows.push(r); continue; }
    if (r[s] !== 'Encerrado' && r[s] !== 'Removido da Guesty') r[s] = String(r[I['Checkout']]) <= hoje ? 'Encerrado' : 'Removido da Guesty';
    rows.push(r);
  }
  const entrou = Object.values(novos).sort((a, b) => (a.un + a.ini).localeCompare(b.un + b.ini));
  for (const b of entrou) rows.push(monta(b, null));
  return { rows, acoes, nNovos: entrou.length };
}

export function aplicaResultados({ rows, resultados, agora, modo }) {
  const MOT = I['Motivo atual (EN)'], ST = I['Status'], ACAO = I['Última ação'], DT = I['Data da última ação'];
  const res = Object.fromEntries(resultados.map(r => [r.id, r]));
  const dm = agora.slice(8, 10) + '/' + agora.slice(5, 7);
  const log = [], cont = {};
  for (const row of rows) {
    const r = res[row[0]];
    if (r) {
      const acao = `${r.de || '(vazio)'} → ${r.para} (${r.origem})`;
      if (r.tipo === 'ok') { row[MOT] = r.para; row[ST] = `Corrigido em ${dm}`; row[ACAO] = acao; row[DT] = agora; }
      else if (r.tipo === 'sobrepoe') row[ST] = `Revisar – sobrepõe reserva ${r.msg}`;
      else if (r.tipo === 'simulacao') row[ST] = `Divergente – seria corrigido para ${r.para}`;
      else { row[ST] = `Erro: ${r.msg}`; row[ACAO] = acao; row[DT] = agora; }
      if (r.tipo !== 'simulacao') log.push([agora, modo, r.un, r.id, r.ini, r.fim, r.nota, r.de, r.para, r.origem,
        r.tipo === 'ok' ? 'Corrigido' : r.tipo === 'sobrepoe' ? 'Pulado – sobrepõe reserva ' + r.msg : 'Erro: ' + r.msg]);
    }
    const k = String(row[ST]).split(' –')[0].split(' em ')[0].split(':')[0];
    cont[k] = (cont[k] || 0) + 1;
  }
  return { log, cont };
}

export function resumo({ total, nNovos, cont, naoLidos }) {
  const ordem = ['Corrigido', 'Erro', 'Revisar', 'Preencher', 'Divergente', 'Sem regra', 'Sem nota', 'Listing inativo', 'OK', 'Encerrado', 'Removido da Guesty'];
  const nl = naoLidos.map(x => x.n || x.id).join(', ').slice(0, 300);
  return `${total} bloqueios na base · ${nNovos} novos hoje · ` + ordem.filter(k => cont[k]).map(k => `${k}: ${cont[k]}`).join(' · ') + (nl ? ` · ATENÇÃO: listings não lidos: ${nl}` : '');
}
