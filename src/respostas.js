// Respostas às cobranças: lê o que as pessoas responderam no privado do bot (Suporte Hub360)
// e grava na aba "Respostas" da planilha Bloqueios 360 – Revisão, para o Miqueias decidir.
// Escopos do app Slack: im:read, im:history, users:read, users:read.email;
// para threads nos canais: channels:read, channels:history, groups:read, groups:history (o bot precisa estar no canal).
export const CAB = ['Data/hora', 'Pessoa', 'Slack ID', 'Unidade(s) citada(s)', 'Resposta', 'Cobrança do robô (trecho)', 'ts',
  'DECISÃO PADRÃO (o que fazer)', 'Motivo correto', 'Nota padrão', 'Vale para casos iguais?', 'Aprendido em', 'Origem'];

const UN = /\b[A-Z]{2,5}\d{2,5}\b/g;
export const unidades = (...txt) => [...new Set(txt.join(' ').match(UN) || [])].join(', ');
const dataSP = ts => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(Number(ts) * 1000));

// msgs: histórico de UMA conversa privada, do mais novo para o mais antigo (formato da API do Slack)
// marca: no modo "Slack do Miqueias" (token de usuário) só conta resposta a uma mensagem que tenha a marca da cobrança;
// qualquer outra mensagem do Miqueias na conversa encerra o contexto (conversa pessoal nunca entra na planilha).
export const MARCA = 'Cobrança Bloqueios 360';
export function extraiRespostas(msgs, botUser, jaVistos, marca = '') {
  const ord = [...msgs].sort((a, b) => Number(a.ts) - Number(b.ts));
  const out = []; let ultimaDoBot = '';
  for (const m of ord) {
    const doBot = (!marca && m.bot_id) || m.user === botUser;
    if (doBot) { ultimaDoBot = !marca || String(m.text || '').includes(marca) ? (m.text || '') : ''; continue; }
    if (marca && !ultimaDoBot) continue;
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

export async function coletaRespostas(token, { dias = 3, jaVistos = new Set(), excluir = [], marca = '' } = {}) {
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
    for (const r of extraiRespostas(h.messages || [], bot, jaVistos, marca)) {
      if (!emails.has(r.user)) emails.set(r.user, (await api(token, 'users.info', { user: r.user }).catch(() => ({}))).user?.profile?.email || '');
      const email = emails.get(r.user);
      if (excluir.includes(email)) continue;
      linhas.push([dataSP(r.ts), email || r.user, r.user, unidades(r.texto, r.contexto), r.texto.slice(0, 1000),
        r.contexto.replace(/\s+/g, ' ').slice(0, 300), r.ts, '', '', '', '', '', 'DM']);
    }
  }
  if (marca) return linhas.sort((a, b) => Number(a[6]) - Number(b[6]));   // token de usuário: só as DMs de cobrança
  // Threads das mensagens do bot nos canais (escaladas e avisos detalhados)
  const canais = []; cursor = '';
  try {
    do {
      const j = await api(token, 'users.conversations', { types: 'public_channel,private_channel', limit: '200', ...(cursor ? { cursor } : {}) });
      canais.push(...j.channels); cursor = j.response_metadata?.next_cursor || '';
    } while (cursor);
  } catch (e) { console.warn('Threads nos canais puladas:', e.message); }
  for (const c of canais) {
    let h; try { h = await api(token, 'conversations.history', { channel: c.id, oldest, limit: '200' }); }
    catch (e) { console.warn(`#${c.name}: ${e.message}`); continue; }
    for (const m of (h.messages || []).filter(m => (m.bot_id || m.user === bot) && m.reply_count)) {
      const t = await api(token, 'conversations.replies', { channel: c.id, ts: m.ts, oldest, limit: '200' }).catch(() => ({ messages: [] }));
      for (const r of (t.messages || []).filter(x => x.ts !== m.ts && !x.bot_id && x.user !== bot && !x.subtype && String(x.text || '').trim() && !jaVistos.has(x.ts))) {
        if (!emails.has(r.user)) emails.set(r.user, (await api(token, 'users.info', { user: r.user }).catch(() => ({}))).user?.profile?.email || '');
        const email = emails.get(r.user);
        if (excluir.includes(email)) continue;
        linhas.push([dataSP(r.ts), email || r.user, r.user, unidades(r.text, m.text || ''), r.text.trim().slice(0, 1000),
          String(m.text || '').replace(/\s+/g, ' ').slice(0, 300), r.ts, '', '', '', '', '', `thread #${c.name}`]);
      }
    }
  }
  return linhas.sort((a, b) => Number(a[6]) - Number(b[6]));
}
