// Aviso por time no Slack quando a aba do time na Bloqueios_por_tipo tem bloqueio novo ou alterado.
import { createHash } from 'node:crypto';

// Colunas das abas (cabeçalho na linha 4): A Block ID … L Situação temporal … N Alerta, O Severidade, P Status do tratamento
// "Situação temporal" (L) fica de fora da comparação: muda sozinha com a data e geraria aviso todo dia.
const IGNORAR = new Set([11]);
const assinatura = r => createHash('sha1').update(r.map((v, i) => IGNORAR.has(i) ? '' : String(v ?? '').trim()).join('␟')).digest('base64').slice(0, 8);

export function comparaAba(linhas, estadoAnterior) {
  const atual = {};
  for (const r of linhas) if (r[0]) atual[r[0]] = assinatura(r);
  let novos = 0, alterados = 0, alertas = 0;
  for (const r of linhas) if (r[0] && String(r[13] || '').trim()) alertas++;
  for (const [id, h] of Object.entries(atual)) {
    if (!(id in estadoAnterior)) novos++;
    else if (estadoAnterior[id] !== h) alterados++;
  }
  return { atual, ativos: Object.keys(atual).length, novos, alterados, alertas };
}

export function montaMensagem({ grupo, aba, urlAba, urlPlanilha, ativos, novos, alterados, alertas }) {
  const mencao = /^S[A-Z0-9]+$/.test(grupo) ? `<!subteam^${grupo}>` : (grupo || '');
  const nums = [`${ativos} ativos`, novos && `${novos} novo${novos > 1 ? 's' : ''}`, alterados && `${alterados} alterado${alterados > 1 ? 's' : ''}`,
    alertas && `${alertas} com alerta`].filter(Boolean).join(' · ');
  return `Olá, ${mencao}! Houve uma atualização nos bloqueios, por favor, os bloqueios estão disponíveis na aba *<${urlAba}|${aba}>* (${nums})!\n<${urlPlanilha}|Bloqueios_por_tipo_360Suites>`;
}

export async function postaSlack(token, canal, texto) {
  const r = await fetch('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ channel: canal, text: texto, unfurl_links: false, unfurl_media: false }),
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error('Slack: ' + (j.error || 'HTTP ' + r.status));
}

// Mensagem privada: acha a pessoa pelo e-mail (users:read.email), abre a conversa (im:write) e posta (chat:write).
export async function dmPorEmail(token, email, texto) {
  const api = async (m, body, get) => {
    const r = await fetch('https://slack.com/api/' + m + (get ? '?' + new URLSearchParams(body) : ''), { method: get ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + token, ...(get ? {} : { 'content-type': 'application/json; charset=utf-8' }) }, body: get ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const j = await r.json(); if (!j.ok) { const e = new Error(`Slack ${m}: ${j.error}`); e.slack = j.error; throw e; } return j;
  };
  const u = await api('users.lookupByEmail', { email }, true);
  const c = await api('conversations.open', { users: u.user.id });
  await api('chat.postMessage', { channel: c.channel.id, text: texto, unfurl_links: false });
  return u.user.id;
}

// ID do usuário no Slack pelo e-mail (users:read.email), para citar <@ID> no canal
export async function idPorEmail(token, email) {
  const r = await fetch('https://slack.com/api/users.lookupByEmail?' + new URLSearchParams({ email }), { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({})); return j.ok ? j.user.id : null;
}
