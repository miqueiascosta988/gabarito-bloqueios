// Classifica notas ambíguas com IA (uma chamada para todas). Sem chave configurada, devolve "dúvida".
export async function classificaIA(casos, log = console.log) {
  const key = (process.env.ANTHROPIC_API_KEY || '').trim(), modelo = (process.env.IA_MODELO || '').trim();
  if (!casos.length) return {};
  if (!key || !modelo) { log('  IA não configurada: casos ambíguos ficam como "conferir"'); return {}; }
  const prompt = 'Você ajuda a governança (limpeza) de apartamentos de aluguel por temporada. Para cada bloqueio de calendário abaixo, ' +
    'diga se, quando o bloqueio terminar, a unidade provavelmente precisa de repasse/limpeza antes do próximo hóspede ' +
    '(ex.: houve obra, reparo, vazamento, pintura, uso por morador/proprietário, sujeira). Responda SOMENTE JSON: ' +
    '{"<id>": {"repasse": true|false, "motivo": "até 8 palavras"}}.\n\n' +
    casos.map(c => `id=${c.id} | tipo=${c.categoria || '-'} | nota=${(c.nota || '').slice(0, 300)}`).join('\n');
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: AbortSignal.timeout(60000),
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: modelo, max_tokens: 2000, messages: [{ role: 'user', content: prompt }] }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || 'HTTP ' + r.status);
    const txt = (j.content || []).map(c => c.text || '').join('');
    return JSON.parse(txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
  } catch (e) { log('  IA falhou (' + e.message + '): casos ambíguos ficam como "conferir"'); return {}; }
}
