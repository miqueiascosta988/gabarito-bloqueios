import { segmento } from './distribui.js';
import { intocavel } from './gabarito.js';
import { preencheCodigo } from './codigo-reserva.js';
// Aba Sem classificação: bloqueio sem motivo, sem nota ou com motivo divergente da nota -> mensagem privada para quem criou.

const br = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
const PROBLEMA = [
  [/^Preencher/, 'sem motivo e sem regra para a nota'],
  [/^Sem nota/, 'bloqueio sem nota'],
  [/^Sem regra/, 'nota que não se encaixa em nenhum motivo'],
  [/^Divergente|^Revisar – motivo/, 'motivo diferente do que a nota indica'],
];
// Fonte: a aba "Sem classificação" da Bloqueios_por_tipo (A Block ID · B Unidade · D Início · E Última noite · G Nota · H Criado por · K Status).
// excluir: e-mails que nunca recebem mensagem privada (vão para o canal).
export function pendencias(linhas, excluir = []) {
  const ex = new Set(excluir.map(e => e.trim().toLowerCase()).filter(Boolean)), out = [];
  for (const r of linhas) {
    if (!/^[0-9a-f]{24}$/i.test(String(r[0] || ''))) continue;   // pula títulos de seção
    if (intocavel(r[6], r[7])) continue;                         // parceiro vabimob: nunca cobrar
    const st = String(r[10] || ''), nota = String(r[6] || '');
    const problema = (PROBLEMA.find(([re]) => re.test(st)) || [])[1] || (nota.trim() ? 'nota sem palavra-chave de nenhum motivo' : 'bloqueio sem nota');
    const por = String(r[7] || '').trim().toLowerCase();
    out.push({ id: r[0], un: r[1], ini: String(r[3] || ''), fim: String(r[4] || ''), nota: nota.replace(/\s+/g, ' ').slice(0, 60), mot: '', problema, por,
      humano: /@360suites\.com\.br$/.test(por) && !ex.has(por) });
  }
  return out;
}
// Motivo sugerido (nome da tela da Guesty) a partir da nota
const nrm = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const POR_SEG = { 'Distrato': 'Saída', 'Implantação': 'Integração', 'Limpeza': 'Limpeza', 'Visita': 'Bloqueio do proprietário', 'Condomínio': 'Bloqueio do proprietário',
  'Reservas': 'Outro', 'Comercial': 'Outro', 'Fotos': 'Integração', 'Venda': 'Não vender', 'Housi': 'Outro' };
export function sugereMotivo(nota) {
  const n = nrm(nota);
  if (!n.trim()) return null;
  if (/emergen|sem energia|sem luz|interdit|alagad/.test(n)) return 'Fora de serviço';
  // limpeza vence: o bloqueio existe para limpar (mesmo com troca, reserva cancelada, saída de mensalista ou checkout antecipado)
  if (/limpeza|limpar|sujo|suja\b|sem equipe|falta de prestador|higieniz|enxoval|saida (de )?mensalista|check[ -]?out antecipado/.test(n)) return 'Limpeza';
  if (/late[\s-]*check/.test(n)) return 'Outro';
  if (/geladeira|freezer|descongel|colchao/.test(n)) return 'Problemas de manutenção';
  if (/sem mob|sem move|somente loca|apenas long|long stay|mensal|locacao longa|contrato de \d+ mes/.test(n)) return 'Não vender';
  if (/processo de venda|negocia|venda|vendid/.test(n)) return 'Não vender';
  if (/distrat|churn|chrun/.test(n)) return 'Saída';
  if (/foto/.test(n)) return 'Integração';
  const seg = segmento(nota, '').seg;
  if (seg.startsWith('MNT-')) return 'Problemas de manutenção';
  if (/realoca|troca|reserva|hospede|late check|early check|prorroga/.test(n)) return 'Outro';
  return POR_SEG[seg] || null;
}

export function mensagemPessoa(itens, lembrete = false) {
  return [lembrete ? `:bell: Lembrete semanal: ${itens.length > 1 ? 'estes bloqueios continuam' : 'este bloqueio continua'} sem classificação na Guesty. Pode ajustar?` : `Oi! :wave: Sou o robô de bloqueios da 360. Encontrei ${itens.length > 1 ? `${itens.length} bloqueios criados por você na Guesty que precisam` : 'um bloqueio criado por você na Guesty que precisa'} de ajuste — pode me dizer o que houve e corrigir a nota/motivo?`,

    ...itens.map(b => {
      // ambígua sem opções (ex.: "contenção"): o robô não sabe o que a palavra significa, então PERGUNTA a quem bloqueou
      if (b.opcoes && !b.opcoes.length) return `• *${b.un}* · ${br(b.ini)}–${br(b.fim)} · nota: "${b.nota || '—'}"\n   :question: Não entendi o que significa *"${b.kw || b.nota}"* neste bloqueio. Pode me responder aqui o que é (manutenção, limpeza, hóspede/reserva, proprietário, comercial…)? Depois reescreva a nota no padrão \`CATEGORIA – DETALHE\` (ex.: \`MANUTENÇÃO – VAZAMENTO\`).`;
      if (b.opcoes) return `• *${b.un}* · ${br(b.ini)}–${br(b.fim)} · nota: "${b.nota || '—'}" → _${b.problema}_\n   :point_right: Reescreva a nota em um destes formatos (o robô ajusta o motivo sozinho depois): ${b.opcoes.map(o => '`' + o + '`').join(' ou ')}`;
      const m = sugereMotivo(b.nota); return `• *${b.un}* · ${br(b.ini)}–${br(b.fim)} · nota: "${b.nota || '—'}" → _${b.problema}_\n   :point_right: ${m ? `Sugestão: motivo *${m}*` : 'Sugestão: preencher a nota dizendo o motivo do bloqueio'}`; }),
    'Motivos válidos: Saída (distrato), Integração (implantação), Problemas de manutenção, Fora de serviço, Limpeza, Bloqueio do proprietário, Não vender, Outro (hóspede/reserva). Obrigado!'].join('\n');
}
export function mensagemCanal(itens) {
  return [`:mag: *Bloqueios sem classificação para triagem* (criados por sistema ou sem mensagem privada) — ${itens.length}:`,
    ...itens.map(b => `• *${b.un}* · ${br(b.ini)}–${br(b.fim)} · "${b.nota || '—'}" → _${b.problema}_ (${b.por || '?'})`)].join('\n');
}

// Bloqueios ativos com nota ambígua (regra AMBÍGUA da planilha oficial), criados por pessoas → mesma fila da mensagem privada
// base = aba Bloqueios da mãe (com cabeçalho); detecta = notaAmbigua já ligada às regras ambíguas
export function pendenciasAmbiguas(base, detecta, hoje, excluir = []) {
  const h = (base[0] || []).map(x => String(x).trim()), c = n => h.indexOf(n), ex = new Set(excluir.map(e => e.trim().toLowerCase()));
  const [ID, UN, INI, FIM, NOTA, ST, POR, LID] = ['Block ID', 'Unidade', 'Início', 'Última noite', 'Nota (Guesty)', 'Status', 'Criado por', 'Listing ID'].map(c);
  const REGRA = Math.max(c('Regra (prioridade)'), c('Regra nº'));   // outra regra já classificou → não cobra
  const out = [];
  for (const r of base.slice(1)) {
    if (!r[ID] || /encerr|removid/i.test(String(r[ST] || '')) || String(r[FIM] || '') < hoje) continue;
    if (REGRA >= 0 && String(r[REGRA] ?? '').trim()) continue;
    if (intocavel(r[NOTA], r[POR])) continue;
    const a = detecta(String(r[NOTA] || '')); if (!a) continue;
    const por = String(r[POR] || '').trim().toLowerCase();
    out.push({ id: r[ID], lid: LID >= 0 ? r[LID] : '', un: r[UN], ini: String(r[INI] || ''), fim: String(r[FIM] || ''), nota: String(r[NOTA] || '').replace(/\s+/g, ' ').slice(0, 60), notaInteira: String(r[NOTA] || ''), mot: '',
      kw: a.kw, problema: `nota ambígua ("${a.kw}") — não dá para saber o motivo`, opcoes: (a.opcoes || []).map(o => preencheCodigo(o, r[NOTA])), por, humano: /@360suites\.com\.br$/.test(por) && !ex.has(por) });
  }
  return out;
}

// Escalada: pendência já avisada no privado e não corrigida em 1 dia corrido sobe para o canal do time, citando quem criou.
// avisos = { blockId: 'AAAA-MM-DD' do 1º aviso privado }
export function paraEscalar(pend, avisos, hoje, diasLimite = 1) {
  const lim = new Date(hoje + 'T12:00:00Z'); lim.setUTCDate(lim.getUTCDate() - diasLimite);
  const corte = lim.toISOString().slice(0, 10);
  return pend.filter(b => b.humano && avisos[b.id] && avisos[b.id] <= corte);
}
export function mensagemEscala(itens, ids = {}) {
  return [`:rotating_light: *Bloqueios sem correção há mais de 1 dia* — quem criou já foi avisado no privado. Corrijam a nota/motivo hoje:`,
    ...itens.map(b => { const m = b.opcoes ? (b.opcoes[0] ? `nota sugerida: \`${b.opcoes[0]}\`` : 'reescrever a nota no padrão') : (sugereMotivo(b.nota) ? `motivo sugerido: *${sugereMotivo(b.nota)}*` : 'preencher nota e motivo');
      return `• *${b.un}* · ${br(b.ini)}–${br(b.fim)} · "${b.nota || '—'}" → _${b.problema}_ · ${ids[b.por] ? `<@${ids[b.por]}>` : b.por} · ${m}`; })].join('\n');
}
// Escalada no PRIVADO: quem criou nem sempre está no canal do time, então a cobrança repetida vai sempre por mensagem privada.
export function mensagemEscalaPessoa(itens) {
  const corpo = mensagemPessoa(itens).split('\n').slice(1);   // mesmas linhas e sugestões da 1ª mensagem
  return [`:rotating_light: *Segundo aviso:* ${itens.length > 1 ? `estes ${itens.length} bloqueios continuam` : 'este bloqueio continua'} sem correção há mais de 1 dia. Pode ajustar a nota/motivo na Guesty hoje?`, ...corpo].join('\n');
}
// estado antigo (lista de IDs) vira { id: data } com a data de hoje
export function lerAvisos(txt, hoje) {
  let v; try { v = JSON.parse(txt || '{}'); } catch { v = {}; }
  return Array.isArray(v) ? Object.fromEntries(v.map(id => [id, hoje])) : (v || {});
}
