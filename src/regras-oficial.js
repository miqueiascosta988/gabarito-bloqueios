// Planilha de Regras OFICIAL (Gabarito_de_Bloqueios_360_Suites_v3_0 FINAL, aba "Regras").
// É a fonte única: a cada gabarito ela é copiada para a aba Regras da planilha mãe (layout antigo A–I),
// que continua existindo e sendo lida pelo resto do código.
// Colunas lidas pelo NOME do cabeçalho: Prioridade · Palavra-chave · Exceções · Categoria · Motivo Guesty (EN)
//   · Notas Padronizadas · Ações (GOV/MAN) · Ativa · Mín. noites (opcional)
// Regra AMBÍGUA = nota começa com "AMBÍGUA". Ela NÃO classifica: vai inativa para a mãe e o robô cobra
// quem criou o bloqueio no privado, sugerindo as notas listadas depois de "AMBÍGUA:" (separadas por "|").
import { nrm } from './gabarito.js';

export const OFICIAL_ID = '1gfKoMQ0LrCtimVnGbGcxz1PtUjxxXvmdti99llAit0M';
const lista = s => String(s ?? '').split(';').map(x => nrm(x).trim()).filter(Boolean);

export function converteOficial(valores) {
  const h = (valores[0] || []).map(x => nrm(x).trim());
  const col = (...ini) => h.findIndex(x => ini.some(i => x.startsWith(i)));
  const c = { p: col('prioridade'), kw: col('palavra'), ex: col('exce'), cat: col('categoria'), mot: col('motivo guesty', 'motivo (en)'),
    nota: col('notas'), acao: col('acoes', 'acao', 'justificativa'), ativa: col('ativa'), min: col('min') };
  for (const k of ['p', 'kw', 'cat', 'mot', 'ativa']) if (c[k] < 0) throw new Error(`Regras oficial: coluna "${k}" não encontrada no cabeçalho`);
  const v0 = (r, k) => (c[k] >= 0 ? String(r[c[k]] ?? '').trim() : '');
  // A planilha usa o rótulo "Offboarding"; o valor que a API da Guesty grava/retorna é "Offboarded".
  const API = { offboarding: 'Offboarded' };
  const v = (r, k) => { const x = v0(r, k); return k === 'mot' ? (API[x.toLowerCase()] || x) : x; };
  const mae = [], ambiguas = [], padrao = [];
  for (const r of valores.slice(1)) {
    const kw = v(r, 'kw'); if (!kw || !v(r, 'p')) continue;
    const nota = v(r, 'nota'), ativa = nrm(v(r, 'ativa')) === 'sim', amb = /^ambigua/.test(nrm(nota));
    if (amb && ativa) ambiguas.push({ p: Number(v(r, 'p')), kw: lista(kw), ex: lista(v(r, 'ex')),
      opcoes: nota.includes(':') ? nota.slice(nota.indexOf(':') + 1).split('|').map(x => x.trim()).filter(Boolean) : [] });
    else if (ativa && nota && !/^nota mantida|^desativada/i.test(nrm(nota))) padrao.push({ p: Number(v(r, 'p')), kw: lista(kw), ex: lista(v(r, 'ex')), min: Number(v(r, 'min')) || 0, nota });
    mae.push([Number(v(r, 'p')) || v(r, 'p'), kw, v(r, 'ex'), v(r, 'cat'), v(r, 'mot'), '', v(r, 'min'), ativa && !amb ? 'SIM' : 'NÃO',
      amb ? 'AMBÍGUA – cobrança no Slack' : v(r, 'acao')]);
  }
  mae.sort((a, b) => (Number(a[0]) || 99999) - (Number(b[0]) || 99999));
  padrao.sort((a, b) => a.p - b.p);
  return { mae, ambiguas, padrao, ativas: mae.filter(r => r[7] === 'SIM').length };
}

// Nota já no padrão "CATEGORIA – DETALHE …" (maiúsculas + travessão): não cobra de novo.
export const notaPadrao = nota => /^[A-ZÀ-Ü][A-ZÀ-Ü0-9 ./()-]{2,} [–-] /.test(String(nota || '').trim());

// Bloqueio com nota ambígua → { kw, opcoes } (ou null)
export function notaAmbigua(nota, ambiguas) {
  if (notaPadrao(nota)) return null;
  const n = nrm(nota);
  for (const a of ambiguas) { const k = a.kw.find(k => n.includes(k)); if (k && !a.ex.some(e => n.includes(e))) return { kw: k, opcoes: a.opcoes }; }
  return null;
}

// A aba pode ser renomeada (ex.: "Regras Oficias"): usa a primeira aba cujo nome começa com "Regras".
export async function leOficial(sh, id = OFICIAL_ID) {
  const meta = await sh.api.spreadsheets.get({ spreadsheetId: id, fields: 'sheets.properties.title' });
  const titulos = (meta.data.sheets || []).map(s => s.properties.title);
  const aba = titulos.find(t => /^regras/i.test(t.trim()));
  if (!aba) throw new Error(`Planilha oficial sem aba "Regras…" (abas: ${titulos.join(', ')})`);
  const [valores] = await sh.ler(id, [`'${aba.replace(/'/g, "''")}'!A1:Z`]);
  return converteOficial(valores || []);
}

// Copia a oficial para a aba Regras da mãe. Aborta (sem tocar na mãe) se vier pouca regra.
export async function sincronizaMae(sh, maeId, conv, log = console.log) {
  if (conv.ativas < 20) throw new Error(`Regras oficial com só ${conv.ativas} regras ativas — sincronização abortada por segurança`);
  await sh.api.spreadsheets.values.clear({ spreadsheetId: maeId, range: 'Regras!A2:I' });
  await sh.escrever(maeId, [{ range: 'Regras!A2:I' + (conv.mae.length + 1), values: conv.mae }]);
  log(`Regras: ${conv.mae.length} copiadas da planilha oficial (${conv.ativas} ativas, ${conv.ambiguas.length} ambíguas)`);
}
