// Repasse/limpeza para o GOV: decide quais bloqueios que estão liberando a unidade pedem limpeza,
// prioriza pelo próximo check-in e monta a mensagem. Lógica pura (testável).
import { nrm } from './gabarito.js';

// Categoria da planilha mãe → precisa de repasse?  true = sim · false = não · ausente = olhar a nota
export const CATEGORIA = {
  'manutencao': true, 'manutencao corretiva': true, 'manutencao preventiva': true, 'manutencao estrutural': true,
  'manutencao (subtipo a definir)': true, 'reforma': true, 'emergencia': true, 'limpeza': true,
  'locacao longa': true, 'implantacao': true, 'virada de operacao': true, 'ocupada / prorrogacao': true, 'proprietario': true,
  'late checkout / early check-in': true, 'troca': true, 'reserva cancelada': false, 'vistoria': false, 'condominio': false,
  'distrato': false, 'venda': false, 'comercial - fotos': false, 'implantacao - fotos': false, 'fotos': false, 'desativada': false,
};
// Palavras na nota que indicam sujeira/obra (vence a categoria "não")
export const SUJA = ['early check', 'early-check', 'checkout antecipado', 'saiu antes', 'vazament', 'vazando', 'infiltra', 'pintura', 'pintar', 'obra', 'reforma', 'mofo', 'entupi', 'hidraul',
  'quebr', 'reparo', 'conserto', 'troca de', 'instalac', 'manutenc', 'dedetiza', 'higieniza', 'sujo', 'suja', 'poeira',
  'gesso', 'drywall', 'piso', 'marcenar', 'eletric', 'ar condicionado', 'morador', 'mensalista', 'hospedagem', 'proprietari'];

// Aba "Regras GOV" (A palavra-chave · B Precisa de repasse? · C Prioridade · D Quando · E Obs · F Ativo). Vence as regras fixas.
export function lerRegrasGov(linhas) {
  return (linhas || []).filter(r => r[0] && !/^n(ao|ão)$/i.test(String(r[5] || 'Sim').trim()))
    .map(r => ({ kw: nrm(r[0]).trim(), repasse: /^sim/i.test(String(r[1] || '').trim()), prio: Number(String(r[2] || '').match(/\d/)?.[0] || 3) }));
}
export function regraDaAba(regras, nota) {
  const n = nrm(nota), r = regras.find(x => x.kw && n.includes(x.kw));
  return r ? { repasse: r.repasse, prio: r.prio, porque: `Regras GOV: "${r.kw}"` } : null;
}
export const ehLate = nota => /late[\s-]*check/.test(nrm(nota));

export function decideRegra(categoria, nota) {
  const n = nrm(nota);
  const k = SUJA.find(p => n.includes(p));
  if (k) return { repasse: true, porque: `nota cita "${k}"` };
  const c = CATEGORIA[nrm(categoria).trim()];
  if (c === true) return { repasse: true, porque: `tipo ${categoria}` };
  if (c === false) return { repasse: false, porque: `tipo ${categoria}` };
  return null; // dúvida → IA
}

// Uma linha por unidade: fica a de maior prioridade (menor p), depois a que libera antes
export function porUnidade(itens) {
  const m = new Map();
  for (const i of itens) {
    const k = i.lid || i.un, a = m.get(k);
    if (!a || i.p < a.p || (i.p === a.p && i.checkout < a.checkout)) m.set(k, i);
  }
  return [...m.values()];
}

// Prédios que o GOV não atende (sigla da tag "IP - ..." ou prefixo da unidade "IP34")
export const foraDoGov = (un, tag, lista) => {
  const sig = (String(tag || '').match(/^\s*([A-Z]{2,4})\s*-/) || String(un || '').toUpperCase().match(/^([A-Z]{2,4})(?=\d)/) || [])[1] || '';
  return lista.includes(sig);
};

const dm = s => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
export function prioridade(checkout, proximo) {
  if (!proximo) return 3;
  const d = (new Date(proximo + 'T00:00:00Z') - new Date(checkout + 'T00:00:00Z')) / 864e5;
  return d <= 0 ? 0 : d <= 1 ? 1 : 2;
}

export function montaMensagem({ itens, grupo, hoje, turno, urlPlanilha }) {
  if (!itens.length) return '';
  itens = itens.slice();
  const nota = i => (i.nota || i.categoria || 'sem nota').replace(/\s*\n+\s*/g, ' / ').slice(0, 80);
  const linha = i => `• ${i.destaque ? ':star: ' : ''}*${i.un}* · libera ${dm(i.checkout)}${i.proximo ? ` · próximo check-in ${dm(i.proximo)}${i.conf ? ` (${i.conf})` : ''}` : ''}` +
    ` · _${nota(i)}_${i.ia ? ' :robot_face:' : ''}${i.duvida ? ' :grey_question:' : ''}${i.novo ? ' :new:' : ''}`;
  const ord = xs => xs.slice().sort((a, b) => (a.prio || 3) - (b.prio || 3) || (a.checkout + a.un).localeCompare(b.checkout + b.un));
  // à tarde, late check-out vai no topo com prioridade máxima
  const late = turno === 'tarde' ? itens.filter(i => i.late) : [];
  itens = itens.filter(i => !late.includes(i));
  // encurtados/retirados em seção própria: o bloqueio não existe mais (ou acabou antes) e o GOV não deve procurar por ele na Guesty
  const antes = itens.filter(i => i.retirado || i.encurtado);
  itens = itens.filter(i => !antes.includes(i));
  const urg = itens.filter(i => i.p === 0), dia = itens.filter(i => i.p === 1), resto = itens.filter(i => i.p >= 2);
  const out = [`Olá, <!subteam^${grupo}>! :broom: *Repasse/limpeza — unidades saindo de bloqueio* (${turno}, ${dm(hoje)}) · ${itens.length + late.length} unidades, ${urg.length + late.length} urgentes`];
  if (late.length) out.push('', ':alarm_clock: *LATE CHECK-OUT — prioridade máxima: limpeza só depois do horário combinado*', ...ord(late).map(linha));
  if (urg.length) out.push('', ':rotating_light: *URGENTE — próximo hóspede entra no mesmo dia da liberação*', ...ord(urg).map(linha));
  if (dia.length) out.push('', ':large_orange_circle: *Check-in no dia seguinte*', ...ord(dia).map(linha));
  if (antes.length) out.push('', ':scissors: *Liberou ANTES do previsto — bloqueio retirado ou encurtado na Guesty* (não procurar o bloqueio: ele não existe mais ou já terminou; só fazer o repasse)',
    ...ord(antes).map(i => `• ${i.p === 0 ? ':red_circle: ' : ''}*${i.un}* · ${i.retirado ? 'bloqueio retirado' : 'bloqueio encurtado'}${i.eraAte ? ` (era até ${dm(i.eraAte)})` : ''} · liberou ${dm(i.checkout)}${i.proximo ? ` · próximo check-in ${dm(i.proximo)}` : ' · sem reserva'} · _${nota(i)}_`));
  // check-in mais adiante ou sem reserva: só os nomes (detalhe fica na planilha) para a mensagem não ficar longa
  if (resto.length) out.push('', `:white_circle: *Sem pressa (check-in mais adiante ou sem reserva) — ${resto.length}:* ` + ord(resto).map(i => i.un).join(', '));
  out.push('', `:scissors: liberou antes do previsto · :red_circle: check-in hoje · :robot_face: classificado pela IA · :grey_question: conferir · :new: novo desde o último aviso · :star: prioridade máxima (Regras GOV) · <${urlPlanilha}|Bloqueios_por_tipo_360Suites › Limpeza>`);
  return out.join('\n');
}
