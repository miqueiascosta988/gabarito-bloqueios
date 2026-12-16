// Responsáveis pela tratativa por área (2 por área). Fonte: aba "Responsáveis" da planilha de revisão:
// Área | Nome 1 | E-mail 1 | Nome 2 | E-mail 2. Se a aba não existir, é criada com o padrão abaixo (nomes tirados do e-mail;
// troque pelo nome que deve aparecer). No e-mail vira a marcação do Gmail: link azul "@Nome" (mailto do e-mail).
export const CAB_RESP = ['Área', 'Nome 1', 'E-mail 1', 'Nome 2', 'E-mail 2'];
const N = e => e.split('@')[0].split('.').map(x => x[0].toUpperCase() + x.slice(1)).join(' ');
const P = (area, a, b) => [area, a === 'ops@360suites.com.br' ? 'Ops' : N(a), a, N(b), b];
export const RESP_PADRAO = [
  P('Manutenção', 'ops@360suites.com.br', 'junior.moreira@360suites.com.br'),
  P('Governança (Limpeza)', 'ops@360suites.com.br', 'julia.assis@360suites.com.br'),
  P('Reservas / Atendimento', 'daiana.moroni@360suites.com.br', 'leticia.marangon@360suites.com.br'),
  P('Relacionamento c/ Proprietário (RP)', 'julia.santos@360suites.com.br', 'miqueias.costa@360suites.com.br'),
];
const ok = x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x);
// devolve Map área → [{ nome, email }]
export function leResponsaveis(valores) {
  const m = new Map();
  for (const r of (valores || []).slice(1)) {
    const area = String(r[0] || '').trim(), l = [];
    for (const [n, e] of [[r[1], r[2]], [r[3], r[4]]]) {
      const email = String(e || '').trim().toLowerCase();
      if (ok(email)) l.push({ nome: String(n || '').trim() || N(email), email });
    }
    if (area && l.length) m.set(area, l);
  }
  return m;
}
export const todosEmails = m => [...new Set([...m.values()].flat().map(x => x.email))];
