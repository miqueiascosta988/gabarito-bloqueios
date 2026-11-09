import { addDia } from './config.js';

// Para cada divergente: confere reserva sobreposta -> PUT do motivo (mesmas datas e nota) -> conferência
export async function corrigir(g, acoes, modo, log = console.log) {
  const automatico = ['AUTOMÁTICO', 'AUTOMATICO'].includes(modo);
  const out = [];
  for (const it of acoes) {
    const res = { ...it, tipo: '', msg: '' };
    try {
      const f = JSON.stringify([
        { field: 'listingId', operator: '$eq', value: it.lid },
        { field: 'status', operator: '$in', value: ['confirmed', 'reserved'] },
        { field: 'checkIn', operator: '$lt', value: addDia(it.fim, 1) },
        { field: 'checkOut', operator: '$gt', value: it.ini },
      ]);
      const rs = await g.get('/reservations?limit=3&fields=confirmationCode&filters=' + encodeURIComponent(f));
      const conf = (rs.results || []).map(x => x.confirmationCode).filter(Boolean);
      if (conf.length) { res.tipo = 'sobrepoe'; res.msg = conf.join(', '); out.push(res); continue; }
      if (!automatico) { res.tipo = 'simulacao'; out.push(res); continue; }
      await g.put('/availability-pricing/api/calendar/listings/' + it.lid, { startDate: it.ini, endDate: it.fim, status: 'unavailable', blockReason: it.para, note: it.nota || '' });
      const v = await g.get(`/availability-pricing/api/calendar/listings/${it.lid}?startDate=${it.ini}&endDate=${it.ini}`);
      const day = (v.data?.days || [])[0];
      const ref = day && (day.blockRefs || []).find(b => b._id === it.id);
      if (!ref) { res.tipo = 'erro'; res.msg = 'PUT ok, mas o bloqueio não foi encontrado na conferência (pode ter sido recriado com outro ID)'; }
      else if ((ref.blockReason || '') !== it.para) { res.tipo = 'erro'; res.msg = `PUT ok, mas o motivo não mudou (${ref.blockReason || 'vazio'})`; }
      else if ((ref.note || '') !== (it.nota || '')) { res.tipo = 'erro'; res.msg = 'Motivo corrigido, mas a nota mudou: confira'; }
      else if (String(ref.startDate).slice(0, 10) !== it.ini || String(ref.endDate).slice(0, 10) !== it.fim) { res.tipo = 'erro'; res.msg = 'Motivo corrigido, mas as datas mudaram: confira'; }
      else res.tipo = 'ok';
    } catch (e) { res.tipo = 'erro'; res.msg = String(e.message || e).slice(0, 200); }
    log(`  ${res.tipo.padEnd(9)} ${it.un} ${it.ini}→${it.fim}: ${it.de || '(vazio)'} → ${it.para}${res.msg ? ' · ' + res.msg : ''}`);
    out.push(res);
  }
  return out;
}
