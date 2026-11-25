// Tratativa da aba Manutenção: prazo, SLA sugerido, como encurtar o bloqueio e os mais antigos.
import { segmento, aguardaProprietario } from './distribui.js';
const nrm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const dias = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// Tipo -> SLA (dias corridos) e dica para resolver mais rápido. A primeira palavra-chave que bater vence.
export const TIPOS = [
  { tipo: 'Fechadura/senha', kw: /fechadura|senha|livvi|tranca/, sla: 1, dica: 'troca/reprogramação no mesmo dia; bloquear só a noite do serviço e deixar fechadura reserva no estoque' },
  { tipo: 'Dedetização', kw: /dedetiz|detetiz|barata|cupim|praga/, sla: 1, dica: 'aplicar no dia do check-out e liberar após o tempo de carência do produto (normalmente 24h)' },
  { tipo: 'Desentupimento', kw: /desentup|entupi|esgoto|ralo/, sla: 1, dica: 'chamar desentupidora 24h; não precisa bloquear mais de 1 noite' },
  { tipo: 'Elétrica', kw: /eletri|tomada|disjuntor|lampada|chuveiro/, sla: 2, dica: 'eletricista com material em mãos; checar se é do condomínio antes de bloquear' },
  { tipo: 'Ar-condicionado', kw: /ar cond|ar-cond|\ba\/c\b|split/, sla: 3, dica: 'diagnóstico no 1º dia; se for aguardar peça, liberar a unidade e reagendar a instalação entre reservas' },
  { tipo: 'Eletrodoméstico/móvel', kw: /geladeira|frigobar|tv\b|televis|fogao|cooktop|microondas|maquina|sofa|cama|colchao/, sla: 3, dica: 'trocar por item reserva ou comprar com entrega expressa; reparo pode ser feito depois, com a unidade vendendo' },
  { tipo: 'Vazamento/infiltração', kw: /vazament|vazando|infiltra|umidade|mofo/, sla: 3, dica: 'conter no 1º dia (registro/vedação); acionar condomínio se vier de área comum; secagem e pintura só depois' },
  { tipo: 'Pintura', kw: /pintura|pintar/, sla: 5, dica: 'pintar por cômodo ou em janelas entre reservas; tinta de secagem rápida; avisar GOV para limpeza no último dia' },
  { tipo: 'Reforma/obra', kw: /reforma|obra|marcenaria|piso|revestimento/, sla: 30, dica: 'exigir cronograma com data de entrega e liberar por etapas; revisar o prazo toda semana' },
  { tipo: 'Preventiva', kw: /preventiv|higieniza/, sla: 2, dica: 'agendar em dias de baixa ocupação e agrupar unidades do mesmo prédio' },
];
const PADRAO = { tipo: 'Manutenção geral', sla: 5, dica: 'informar o que será feito na nota; com diagnóstico em 24h dá para definir o prazo real' };
export const tipoDe = nota => TIPOS.find(t => t.kw.test(nrm(nota))) || PADRAO;

export function ehManutencao(nota, motivo) {
  const s = segmento(nota, motivo).seg;
  return s.startsWith('MNT-') || (s === 'Sem classificação' && /^(maintenance|emergency out of order)$/i.test(String(motivo || '').trim()));
}

// Bloqueios de manutenção vigentes de listings ativos, com idade, duração e situação do SLA.
export function analisa(linhas, I, hoje) {
  const out = [];
  for (const r of linhas) {
    const nota = r[I['Nota (Guesty)']] || '', mot = r[I['Motivo atual (EN)']] || '';
    if (!r[I['Block ID']] || r[I['Listing ativo']] !== 'Sim' || /encerr|removid/i.test(r[I['Status']] || '')) continue;
    const ini = String(r[I['Início']] || ''), fim = String(r[I['Última noite']] || '');
    if (!(fim >= hoje) || !ehManutencao(nota, mot)) continue;
    const t = tipoDe(nota), idade = Math.max(0, dias(ini, hoje)), dur = dias(ini, fim) + 1;
    const semPrazo = dur > 60;
    out.push({ id: r[I['Block ID']], un: r[I['Unidade']], ini, fim, nota: nota.replace(/\s+/g, ' ').slice(0, 60), tipo: t.tipo, sla: t.sla, dica: t.dica,
      idade, dur, semPrazo, continuacao: /\[continua[cç][aã]o do bloqueio/i.test(nota), aguardaProp: aguardaProprietario(nota), estourado: ini <= hoje && idade > t.sla && !aguardaProprietario(nota), longo: dur > t.sla * 2, futuro: ini > hoje });
  }
  return out.sort((a, b) => b.idade - a.idade);
}

const br = d => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
export function mensagem({ novos, todos, grupo, max = 10 }) {
  const p = [`:wrench: <!subteam^${grupo}> — *tratativa de bloqueios de manutenção* (${todos.length} ativos)`];
  // novos agrupados por tipo: um SLA e uma dica por tipo, unidades em uma linha
  const nv = novos.filter(b => !b.continuacao);
  if (nv.length) {
    p.push(`\n*:new: Novos (${nv.length}) — respondam na thread com o prazo de conclusão de cada unidade:*`);
    const grupos = new Map(); for (const b of nv) { if (!grupos.has(b.tipo)) grupos.set(b.tipo, []); grupos.get(b.tipo).push(b); }
    for (const [tipo, bs] of grupos) {
      const t = bs[0];
      p.push(`*${tipo}* · SLA sugerido *${t.sla} dia${t.sla > 1 ? 's' : ''}*\n` + bs.map(b => `   • ${b.un} (${br(b.ini)}${b.dur > 1 ? ` · ${b.dur} noites` : ''})${b.longo ? ' :arrow_down: dá para encurtar?' : ''}${tipo === 'Manutenção geral' ? ` — ${b.nota}` : ''}`).join('\n') + `\n   :bulb: ${t.dica}`);
    }
  }
  const esperando = todos.filter(b => b.aguardaProp);
  if (esperando.length) {
    p.push(`\n*:hourglass_flowing_sand: Aguardando proprietário (não conta no SLA da manutenção — RP acompanha):*`);
    for (const b of esperando) p.push(`• *${b.un}* · ${b.nota} · parado há *${b.idade} dias*`);
  }
  const atras = todos.filter(b => (b.estourado || b.semPrazo) && !b.aguardaProp).slice(0, max);
  if (atras.length) {
    p.push(`\n*:hourglass: Há mais tempo ativos / fora do SLA:*`);
    for (const b of atras) p.push(`• *${b.un}* · ${b.nota || '(sem nota)'} · ativo há *${b.idade} dias* (SLA ${b.sla})${b.semPrazo ? ' · :warning: bloqueio de ' + b.dur + ' noites: qual a data real de entrega?' : ''}`);
    const resto = todos.filter(b => (b.estourado || b.semPrazo) && !b.aguardaProp).length - atras.length;
    if (resto > 0) p.push(`…e mais ${resto} na aba Manutenção.`);
  }
  return p.join('\n');
}
