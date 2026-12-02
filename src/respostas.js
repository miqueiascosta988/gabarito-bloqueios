// Respostas às cobranças: lê o que as pessoas responderam no privado do bot (Suporte Hub360)
// e grava na aba "Respostas" da planilha Bloqueios 360 – Revisão, para o Miqueias decidir.
// Escopos do app Slack: im:read, im:history, users:read, users:read.email.
export const CAB = ['Data/hora', 'Pessoa', 'Slack ID', 'Unidade(s) citada(s)', 'Resposta', 'Cobrança do robô (trecho)', 'ts',
  'DECISÃO PADRÃO (o que fazer)', 'Motivo correto', 'Nota padrão', 'Vale para casos iguais?', 'Aprendido em'];

const UN = /\b[A-Z]{2,5}\d{2,5}\b/g;
export const unidades = (...txt) => [...new Set(txt.join(' ').match(UN) || [])].join(', ');
const dataSP = ts => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(Number(ts) * 1000));

// msgs: histórico de UMA conversa privada, do mais novo para o mais antigo (formato da API do Slack)
export function extraiRespostas(msgs, botUser, jaVistos) {
  const ord = [...msgs].sort((a, b) => Number(a.ts) - Number(b.ts));
  const out = []; let ultimaDoBot = '';
  for (const m of ord) {
    const doBot = m.bot_id || m.user === botUser;
    if (doBot) { ultimaDoBot = m.text || ''; continue; }
    if (!m.user || m.subtype || !String(m.text || '').trim() || jaVistos.has(m.ts)) continue;
    out.push({ ts: m.ts, user: m.user, texto: m.text.trim(), contexto: ultimaDoBot });
  }
  return out;
}

async function api(token, metodo, params) {
  const r = await fetch('https://slack.com/api/' + metodo + '?' + new URLSearchParams(params), {
    headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Slack ${metodo}: ${j.error || 'HTTP ' + r.status}${j.needed ? ' (falta escopo ' + j.needed + ')' : ''}`);
  return j;
}

export async function coletaRespostas(token, { dias = 3, jaVistos = new Set(), excluir = [] } = {}) {
  const bot = (await api(token, 'auth.test', {})).user_id;
  const oldest = String(Math.floor(Date.now() / 1000) - dias * 86400);
  const ims = []; let cursor = '';
  do {
    const j = await api(token, 'users.conversations', { types: 'im', limit: '200', ...(cursor ? { cursor } : {}) });
    ims.push(...j.channels); cursor = j.response_metadata?.next_cursor || '';
  } while (cursor);
  const emails = new Map(), linhas = [];
  for (const c of ims) {
    const h = await api(token, 'conversations.history', { channel: c.id, oldest, limit: '200' });
    for (const r of extraiRespostas(h.messages || [], bot, jaVistos)) {
      if (!emails.has(r.user)) emails.set(r.user, (await api(token, 'users.info', { user: r.user }).catch(() => ({}))).user?.profile?.email || '');
      const email = emails.get(r.user);
      if (excluir.includes(email)) continue;
      linhas.push([dataSP(r.ts), email || r.user, r.user, unidades(r.texto, r.contexto), r.texto.slice(0, 1000),
        r.contexto.replace(/\s+/g, ' ').slice(0, 300), r.ts, '', '', '', '', '']);
    }
  }
  return linhas.sort((a, b) => Number(a[6]) - Number(b[6]));
}
