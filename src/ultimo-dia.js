// Cleaning no último dia: dedetização, vazamento/goteira, higienização e pintura ficam como Manutenção
// e o ÚLTIMO dia do bloqueio vira Cleaning (mesma nota) — é isso que gera a limpeza antes da próxima entrada.
// Roda depois das correções do gabarito. Começa em SIMULAÇÃO: só aplica com ULTIMO_DIA_MODO=AUTOMÁTICO.
import { I, intocavel, ehUltimoDia } from './gabarito.js';
import { addDia } from './config.js';

export { ehUltimoDia };

// rows = linhas da aba Bloqueios (formato HEAD) já montadas pelo gabarito
export function planejaUltimoDia(rows, hoje) {
  const v = (r, k) => String(r[I[k]] ?? '').trim();
  const ativos = rows.filter(r => v(r, 'Block ID') && v(r, 'Listing ativo') === 'Sim' && !/encerr|removid/i.test(v(r, 'Status')) && v(r, 'Última noite') >= hoje);
  const out = [];
  for (const r of ativos) {
    const nota = v(r, 'Nota (Guesty)'), fim = v(r, 'Última noite');
    if (!ehUltimoDia(nota) || intocavel(nota, v(r, 'Criado por')) || v(r, 'Motivo atual (EN)') === 'Cleaning') continue;
    if (/sem data|aguardando/i.test(nota)) continue;   // fim provisório: o último dia ainda não é real
    // já dividido: existe o pedaço Cleaning começando no dia seguinte, mesma unidade e mesma nota
    const jaDividido = ativos.some(x => v(x, 'Listing ID') === v(r, 'Listing ID') && v(x, 'Início') === addDia(fim, 1)
      && v(x, 'Motivo atual (EN)') === 'Cleaning' && v(x, 'Nota (Guesty)') === nota);
    if (jaDividido) continue;
    out.push({ id: v(r, 'Block ID'), lid: v(r, 'Listing ID'), un: v(r, 'Unidade'), ini: v(r, 'Início'), fim, nota, de: v(r, 'Motivo atual (EN)') });
  }
  return out;
}

export async function aplicaUltimoDia(g, itens, modo, log = console.log) {
  const real = ['AUTOMÁTICO', 'AUTOMATICO'].includes(String(modo).toUpperCase());
  const res = [];
  for (const it of itens) {
    let st = real ? '' : 'simulado';
    if (real) {
      try {
        await g.put('/availability-pricing/api/calendar/listings/' + it.lid, { startDate: it.fim, endDate: it.fim, status: 'unavailable', blockReason: 'Cleaning', note: it.nota });
        const d = await g.get(`/availability-pricing/api/calendar/listings/${it.lid}?startDate=${it.fim}&endDate=${it.fim}`);
        const ok = (((d.data?.days || [])[0]?.blockRefs) || []).some(b => b.blockReason === 'Cleaning' && (b.note || '') === it.nota);
        st = ok ? 'ok' : 'conferir';
      } catch (e) { st = 'erro: ' + String(e.message).slice(0, 120); }
    }
    log(`  último dia ${st.padEnd(9)} ${it.un} ${it.fim} → Cleaning ("${it.nota.slice(0, 40)}")`);
    res.push({ ...it, st });
  }
  return res;
}
