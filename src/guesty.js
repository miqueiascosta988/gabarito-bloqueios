const BASE = 'https://open-api.guesty.com/v1';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Cliente com espaçamento entre chamadas, retry com backoff e respeito ao Retry-After
export function criaGuesty(token, intervaloMs = 600) {
  let last = 0, calls = 0;
  async function req(method, path, body) {
    for (let a = 0; a < 6; a++) {
      const w = last + intervaloMs - Date.now(); if (w > 0) await sleep(w); last = Date.now();
      let r = null;
      try {
        r = await fetch(BASE + path, {
          method,
          headers: { Authorization: 'Bearer ' + token, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(30000),
        });
      } catch { r = null; }
      calls++;
      if (r && r.ok) { const t = await r.text(); return t ? JSON.parse(t) : {}; }
      const code = r ? r.status : 'net';
      // PUT do calendário é idempotente (mesmas datas/motivo/nota), então pode repetir
      if (![408, 429, 500, 502, 503, 504, 'net'].includes(code)) {
        const e = new Error(`HTTP ${code} em ${method} ${path}: ${r ? (await r.text()).slice(0, 300) : ''}`); e.status = code; throw e;
      }
      const ra = r ? Number(r.headers.get('retry-after')) : 0;
      await sleep(ra > 0 ? ra * 1000 : Math.min(60000, 1000 * 2 ** a));
    }
    throw new Error(`Falhou após 6 tentativas: ${method} ${path}`);
  }
  return { get: p => req('GET', p), put: (p, b) => req('PUT', p, b), get calls() { return calls; } };
}

export async function listaListings(g) {
  const F = encodeURIComponent('_id nickname title type tags');
  const out = [];
  for (const active of ['true', 'false']) {
    for (let skip = 0, total = Infinity; skip < total; skip += 100) {
      const p = await g.get(`/listings?limit=100&sort=_id&active=${active}&skip=${skip}&fields=${F}`);
      total = p.count || 0;
      for (const x of p.results || []) {
        if (x.type === 'MTL') continue;
        const tags = x.tags || [];
        out.push({ id: x._id, n: (x.nickname || x.title || '').trim(), t: tags[0] || '', h: tags.some(t => /housi/i.test(t)) ? 'Sim' : 'Não', a: active === 'true' ? 'Sim' : 'Não' });
      }
      if (!(p.results || []).length) break;
    }
  }
  return out;
}

// Lê o calendário em grupos e extrai os bloqueios manuais (blockRefs tipo "m").
// Falha num grupo não derruba a execução: os listings do grupo viram "não lidos".
export async function lerBloqueios(g, listings, desde, ate, porChamada, log = console.log) {
  const DIAG = new Set((process.env.DIAG_UNIDADES || '').split(',').map(x => x.trim()).filter(Boolean)), raw = {};
  const info = Object.fromEntries(listings.map(x => [x.id, x]));
  const blocks = {}, naoLidos = [];
  for (let i = 0; i < listings.length; i += porChamada) {
    const grupo = listings.slice(i, i + porChamada);
    let r;
    try { r = await g.get(`/availability-pricing/api/calendar/listings?listingIds=${grupo.map(x => x.id).join(',')}&startDate=${desde}&endDate=${ate}`); }
    catch (e) { log(`  ! grupo ${i / porChamada + 1} não lido: ${e.message}`); naoLidos.push(...grupo); continue; }
    for (const d of (r.data || {}).days || []) for (const b of d.blockRefs || []) {
      if (!b || b.type !== 'm' || !b._id || blocks[b._id]) continue;
      const l = info[d.listingId] || {};
      if (DIAG.has(l.n)) (raw[l.n] ||= []).push(b);
      blocks[b._id] = { id: b._id, lid: d.listingId, un: l.n || '', tag: l.t || '', h: l.h || '', a: l.a || '',
        ini: String(b.startDate).slice(0, 10), fim: String(b.endDate).slice(0, 10), mot: b.blockReason || '', nota: b.note || '',
        por: b.createdBy || b.updatedBy || '', em: String(b.createdAt || '').slice(0, 10) };
    }
    if ((i / porChamada) % 10 === 9) log(`  … ${Math.min(i + porChamada, listings.length)}/${listings.length} listings`);
  }
  if (DIAG.size) diagnostico(raw, log);
  return { blocks: Object.values(blocks), naoLidos };
}

// Bloqueio "quebrado ao meio": quando entra uma reserva no meio de um bloqueio, a Guesty divide o bloqueio
// e a parte nova pode vir sem nota, sem motivo e com outro "criado por". Para essas partes, procura o bloqueio
// manual da mesma unidade que termina na véspera (encostado) e herda nota, motivo e criador para CLASSIFICAR.
// A nota real na Guesty não muda: a correção automática continua enviando a nota original (vazia).
export async function herdaDivididos(g, blocks, log = console.log) {
  const vazios = blocks.filter(b => !String(b.nota).trim());
  const addDia = (s, k) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
  let herdados = 0;
  for (const b of vazios) {
    try {
      const r = await g.get(`/availability-pricing/api/calendar/listings?listingIds=${b.lid}&startDate=${addDia(b.ini, -120)}&endDate=${addDia(b.ini, -1)}`);
      const vespera = addDia(b.ini, -1);
      const ant = ((r.data || {}).days || []).flatMap(d => d.blockRefs || [])
        .filter(x => x && x.type === 'm' && x._id !== b.id && String(x.endDate).slice(0, 10) === vespera && String(x.note || '').trim())
        .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))[0];
      if (!ant) continue;
      b.notaOrig = b.nota; b.herdado = ant._id;
      b.nota = `${ant.note} [continuação do bloqueio de ${String(ant.startDate).slice(8, 10)}/${String(ant.startDate).slice(5, 7)}]`;
      if (!b.mot) b.motClass = ant.blockReason || '';
      b.por = ant.createdBy || b.por; b.em = String(ant.createdAt || b.em).slice(0, 10);
      herdados++;
    } catch (e) { log(`  ! não consegui ver o bloqueio anterior de ${b.un}: ${e.message}`); }
  }
  if (vazios.length) log(`  ${vazios.length} bloqueios sem nota · ${herdados} herdaram a nota do bloqueio anterior (quebrado ao meio)`);
}

// Diagnóstico: mostra no log os campos crus dos bloqueios das unidades listadas em DIAG_UNIDADES (ex.: "LA508,HT709")
export function diagnostico(rawPorUnidade, log = console.log) {
  for (const [un, refs] of Object.entries(rawPorUnidade)) log(`  [diag] ${un}: ${JSON.stringify(refs).slice(0, 3000)}`);
}
