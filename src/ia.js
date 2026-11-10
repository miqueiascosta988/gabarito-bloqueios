// Classifica notas ambíguas com IA, em uma chamada para todos os casos.
// Caminho 1 (padrão): agente de IA do Make, via webhook com resposta (MAKE_WEBHOOK_IA).
// Caminho 2 (opcional): API da Anthropic direto (ANTHROPIC_API_KEY + IA_MODELO).
// Sem nenhum configurado, ou se falhar, devolve {} e os casos ficam como "conferir".
const valida = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v && typeof v.repasse === 'boolean'));
const extraiJSON = t => { const s = String(t); const a = s.indexOf('{'), b = s.lastIndexOf('}'); return a >= 0 && b > a ? JSON.parse(s.slice(a, b + 1)) : {}; };

export async function classificaIA(casos, log = console.log) {
  if (!casos.length) return {};
  const hook = (process.env.MAKE_WEBHOOK_IA || '').trim();
  const key = (process.env.ANTHROPIC_API_KEY || '').trim(), modelo = (process.env.IA_MODELO || '').trim();
  const lista = casos.map(c => ({ id: c.id, unidade: c.un, tipo: c.categoria || '', nota: String(c.nota || '').slice(0, 300) }));
  try {
    if (hook) {
      const r = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ casos: lista }), signal: AbortSignal.timeout(170000) });
      const t = await r.text();
      if (!r.ok) throw new Error(`Make respondeu ${r.status}: ${t.slice(0, 150)}`);
      let j; try { j = JSON.parse(t); } catch { j = extraiJSON(t); }
      const out = valida(j.resultado ? (typeof j.resultado === 'string' ? extraiJSON(j.resultado) : j.resultado) : j);
      log(`  IA (Make): ${Object.keys(out).length}/${casos.length} classificados`);
      return out;
    }
    if (key && modelo) {
      const prompt = 'Para cada bloqueio abaixo, diga se ao terminar a unidade precisa de repasse/limpeza antes do próximo hóspede. ' +
        'Responda SOMENTE JSON: {"<id>": {"repasse": true|false, "motivo": "até 8 palavras"}}.\n\n' + JSON.stringify(lista);
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: AbortSignal.timeout(60000),
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: modelo, max_tokens: 2000, messages: [{ role: 'user', content: prompt }] }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error?.message || 'HTTP ' + r.status);
      return valida(extraiJSON((j.content || []).map(c => c.text || '').join('')));
    }
    log('  IA não configurada: casos ambíguos ficam como "conferir"'); return {};
  } catch (e) { log('  IA falhou (' + e.message + '): casos ambíguos ficam como "conferir"'); return {}; }
}
