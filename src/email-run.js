// Etapa "email": lê a VF, monta o e-mail operacional e posta no webhook do Make (secret MAKE_WEBHOOK_EMAIL).
// EMAIL_MODO=OFICIAL envia a EMAIL_PARA/EMAIL_CC; qualquer outro valor (padrão) = TESTE, só para EMAIL_TESTE.
import { CFG, hojeSP, agoraSP } from './config.js';
import { criaSheets } from './sheets.js';
import { montaLinhas, montaEmail, montaEmailSimples, leInventario, indicadores, montaPainel, CAB_HIST, leTratativas, novasTratativas, CAB_TRAT } from './email.js';
import { gravaPainel, PAINEL_ID } from './painel-run.js';
import { criaGuesty, lerBloqueios } from './guesty.js';
import { filtraRemovidos, removidosDesde } from './email.js';
import { existsSync, readFileSync } from 'node:fs';
import { CAB_RESP, RESP_PADRAO, leResponsaveis, todosEmails } from './responsaveis.js';

const env = (k, d = '') => (process.env[k] ?? '').trim() || d;
const lista = s => s.split(/[;,\s]+/).map(x => x.trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
const oficial = env('EMAIL_MODO').toUpperCase() === 'OFICIAL';
const to = oficial ? lista(env('EMAIL_PARA')) : lista(env('EMAIL_TESTE', 'miqueias.costa@360suites.com.br'));
const cc = oficial ? lista(env('EMAIL_CC')) : [];
const hook = env('MAKE_WEBHOOK_EMAIL'), simular = env('EMAIL_SIMULAR') === 'sim', forcar = env('EMAIL_FORCAR') === 'sim';
const INV = env('INVENTARIO_PLANILHA_ID', '1-1u8TjVNy-WrMy_JAylNL-cjmw3ujKPyK0db9VYwFaM');
const REV = env('REVISAO_PLANILHA_ID', '1b3sgaZ1jLHoa8_0XGLi9gsmHkAGDsIgeWwIZPnlQ3q8');
// D1 pode vir como 2026-12-02 ou 02/12/2026
const isoDe = s => { const t = String(s || '').trim(); const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : t.slice(0, 10); };

// Janela de envio do disparo automático (agendado ou "fase b"): só envia entre EMAIL_JANELA (padrão 16-20, horário de São Paulo).
// Um agendamento do GitHub atrasado ou repetido fora da janela é ignorado e só fica registrado no log.
// Rodadas manuais ("email", "email (simular)") não têm janela.
const automatico = env('APLICAR_EXIGE_OK') === 'sim';
const [jIni, jFim] = (env('EMAIL_JANELA', '16-20').match(/^(\d{1,2})\s*-\s*(\d{1,2})$/) || [, '16', '20']).slice(1).map(Number);
const horaSP = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));

try {
  if (automatico && !forcar && !(horaSP >= jIni && horaSP < jFim)) {
    console.log(`Disparo automático às ${String(horaSP).padStart(2, '0')}h (São Paulo), fora da janela ${jIni}h–${jFim}h → e-mail NÃO enviado.`);
    process.exit(0);
  }
  if (!to.length) throw new Error(oficial ? 'EMAIL_PARA vazio no modo OFICIAL' : 'EMAIL_TESTE vazio');
  if (!hook && !simular) throw new Error('MAKE_WEBHOOK_EMAIL não configurado');
  const sh = await criaSheets();
  const [vf] = await sh.ler(CFG.vfPlanilha, ['Bloqueios!A1:AW']);
  if ((vf || []).length < 2) throw new Error('Aba Bloqueios da VF vazia');
  const hoje = hojeSP(), dm = `${hoje.slice(8, 10)}/${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`;
  let base = montaLinhas(vf, hoje), remAoVivo = [];
  // Cautela: confere na Guesty, na hora do envio, se cada bloqueio ainda existe (ex.: NT31 removido na véspera e enviado em 09/12)
  if (env('CONFERIR_GUESTY', 'sim') !== 'nao') {
    const [tk] = await sh.ler(CFG.tokensPlanilha, [`${CFG.tokensAba}!A1:Z`]);
    const linha = (tk || []).slice(1).find(r => String(r[CFG.colConta] || '').trim() === CFG.conta);
    const token = String(linha?.[CFG.colToken] || '').trim();
    if (!token) throw new Error('Token da 360Suites ausente: e-mail não enviado (não dá para conferir bloqueios removidos)');
    const g = criaGuesty(token, CFG.intervaloMs);
    const lids = [...new Set(base.rows.map(r => r.lid).filter(Boolean))].map(id => ({ id }));
    // período lido = do menor "fim" ao maior "fim": cobre o último dia de cada bloqueio, inclusive os que terminaram ontem
    // (liberam hoje). Ler só a partir de hoje marcava esses como "removidos" por engano.
    const fins = base.rows.map(r => r.fim).filter(Boolean).sort();
    const desde = fins[0] && fins[0] < hoje ? fins[0] : hoje, ate = fins.length && fins[fins.length - 1] > hoje ? fins[fins.length - 1] : hoje;
    const { blocks, naoLidos } = await lerBloqueios(g, lids, desde, ate, 20);
    const nl = new Set(naoLidos.map(x => x.id));
    const r = filtraRemovidos(base, blocks, new Set(lids.map(x => x.id).filter(id => !nl.has(id))), hoje);
    base = r.base;
    remAoVivo = r.removidos;
    console.log(`Conferência Guesty: ${lids.length} unidades, ${r.removidos.length} bloqueio(s) já removido(s) fora do e-mail${r.removidos.length ? ': ' + r.removidos.map(x => `${x.un} ${x.ini}–${x.fim}`).join(', ') : ''}${nl.size ? `; ${nl.size} unidade(s) não lida(s), mantidas` : ''}.`);
    if (r.idMudou.length) console.log(`  Mantidos (ID mudou na Guesty, mas a unidade segue bloqueada no período): ${r.idMudou.map(x => `${x.un} ${x.ini}–${x.fim}`).join(', ')}`);
  }
  // Removidos desde a leitura da manhã (foto da VF tirada antes da releitura das 16:30) + os que a conferência ao vivo tirou agora
  let removidos = remAoVivo.length ? [...remAoVivo] : null;
  const fotoArq = env('VF_MANHA', '/tmp/vf-manha.json');
  if (existsSync(fotoArq)) {
    try {
      const manha = montaLinhas(JSON.parse(readFileSync(fotoArq, 'utf8')), hoje).rows;
      removidos = removidosDesde(manha, base.rows, hoje);
      for (const r of remAoVivo) if (!removidos.some(x => x.bid === r.bid)) removidos.push(r);
      console.log(`Removidos desde a leitura da manhã: ${removidos.length}${removidos.length ? ' → ' + removidos.map(x => `${x.un} ${x.ini}–${x.fim}`).join(', ') : ''}`);
    } catch (e) { console.warn('Não li a foto da manhã:', String(e.message || e).slice(0, 150)); }
  }
  // inventário ativo (Unidades Ativas Guesty, Status = Ativa) → % bloqueado e noites do mês
  let ind = null, indEmail = null;
  try { const [iv] = await sh.ler(INV, ["'Unidades Ativas Guesty'!A3:P"]); const inv = leInventario(iv); if (inv.size) { ind = indicadores(vf, inv, hoje); indEmail = indicadores(vf, inv, hoje, { soOperacional: true }); } console.log('Inventário (painel):', ind, '· e-mail (só operacional):', indEmail); }
  catch (e) { console.warn('Não li o inventário ativo (compartilhe a planilha com a conta de serviço):', String(e.message || e).slice(0, 150)); }
  const modo = oficial ? 'oficial' : 'teste';
  // Revisão: B1 = OK e D1 = hoje → e-mail revisado. F1 = marca de envio (impede e-mail em dobro no mesmo dia).
  let rev = [];
  try { [rev] = await sh.ler(REV, ['Revisão!A1:F1']); rev = (rev || [])[0] || []; }
  catch (e) { console.warn('Não li a planilha de revisão (compartilhe com a conta de serviço):', String(e.message || e).slice(0, 150)); }
  const revisado = String(rev[1] || '').trim().toUpperCase() === 'OK' && isoDe(rev[3]) === hoje;
  const marca = String(rev[5] || '');
  if (!forcar && marca.includes(dm) && marca.includes(modo)) { console.log(`E-mail ${modo} de hoje já enviado (${marca}) → nada a fazer.`); process.exit(0); }
  // Tratativas (aba da planilha de revisão): o que cada time registrou em cada bloqueio que pede ação
  let tratV = null, trat = null;
  try { [tratV] = await sh.ler(REV, ['Tratativas!A1:O']); trat = leTratativas(tratV || []); console.log(`Tratativas: ${trat.bids.size} bloqueios registrados, ${trat.porBid.size} com ação.`); }
  catch (e) { console.warn('Não li a aba Tratativas da revisão (crie a aba "Tratativas"):', String(e.message || e).slice(0, 150)); }
  // Responsáveis por área (aba "Responsáveis" da revisão; criada com o padrão se não existir). No OFICIAL entram em cópia (EMAIL_CC_RESP=nao desliga).
  let resp = leResponsaveis([CAB_RESP, ...RESP_PADRAO]);
  try {
    const meta = await sh.api.spreadsheets.get({ spreadsheetId: REV, fields: 'sheets.properties.title' });
    if (!meta.data.sheets.some(x => x.properties.title === 'Responsáveis')) {
      if (!simular) {
        await sh.api.spreadsheets.batchUpdate({ spreadsheetId: REV, requestBody: { requests: [{ addSheet: { properties: { title: 'Responsáveis', gridProperties: { frozenRowCount: 1 } } } }] } });
        await sh.escrever(REV, [{ range: "'Responsáveis'!A1", values: [CAB_RESP, ...RESP_PADRAO] }]);
        console.log('Aba "Responsáveis" criada na planilha de revisão com o padrão.');
      }
    } else { const [rv] = await sh.ler(REV, ["'Responsáveis'!A1:E"]); const m = leResponsaveis(rv); if (m.size) resp = m; }
  } catch (e) { console.warn('Não li a aba Responsáveis (uso o padrão):', String(e.message || e).slice(0, 150)); }
  if (oficial && env('EMAIL_CC_RESP', 'sim') !== 'nao') for (const x of todosEmails(resp)) if (!to.includes(x) && !cc.includes(x)) cc.push(x);
  console.log(`Responsáveis: ${[...resp].map(([a, l]) => `${a} → ${l.map(x => x.email).join(' / ')}`).join(' | ')}${oficial ? ` · em cópia: ${cc.length}` : ' · TESTE: sem cópia'}`);
  const { assunto, html, n } = (env('EMAIL_LAYOUT').toLowerCase() === 'detalhado' ? montaEmail : montaEmailSimples)(base, { hoje, teste: !oficial, revisado, geradoEm: agoraSP(), ind: indEmail || ind, trat, removidos, resp,
    logoUrl: env('EMAIL_LOGO_URL', 'https://raw.githubusercontent.com/miqueiascosta988/gabarito-bloqueios/main/assets/logo-360.png'),
    painelUrl: `https://docs.google.com/spreadsheets/d/${PAINEL_ID}/edit` });
  console.log(`E-mail ${oficial ? 'OFICIAL' : 'TESTE'}: ${assunto}`, n, 'excluídos', base.excl, `para ${to.length}, cc ${cc.length}`);
  // painel da planilha (Painel diário + Base painel + Histórico); falha aqui não impede o e-mail
  if (!simular && env('PAINEL') !== 'nao') {
    try { const l = await gravaPainel(sh, montaPainel(base, { hoje, ind, geradoEm: agoraSP() }), CAB_HIST); console.log(`Painel atualizado (Histórico linha ${l}).`); }
    catch (e) { console.warn('Não atualizei o painel:', String(e.message || e).slice(0, 200)); }
  }
  // grava na aba Tratativas: linhas novas (A–I e O) e "Encerrado" para bloqueios que já não estão ativos. Nunca toca J–N.
  if (!simular && trat) {
    try {
      const novas = novasTratativas(base.rows, hoje, trat), ativos = new Set(base.rows.filter(r => r.ativoHoje).map(r => r.bid));
      const fecha = [...trat.bids.values()].filter(x => x.sit === 'Aberto' && !ativos.has(x.bid)).map(x => ({ range: `Tratativas!O${x.linha}`, values: [[`Encerrado em ${dm}`]] }));
      const ini = Math.max(2, (tratV || []).length + 1), w = [...fecha];
      if (!(tratV || []).length) w.push({ range: 'Tratativas!A1', values: [CAB_TRAT] });
      if (novas.length) w.push({ range: `Tratativas!A${ini}`, values: novas });
      if (w.length) await sh.escrever(REV, w);
      console.log(`Tratativas: ${novas.length} novas linhas, ${fecha.length} encerradas.`);
    } catch (e) { console.warn('Não gravei a aba Tratativas:', String(e.message || e).slice(0, 150)); }
  }
  if (simular) { console.log('EMAIL_SIMULAR=sim → não enviado'); process.exit(0); }
  const r = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ to, cc, subject: assunto, html }) });
  if (!r.ok) throw new Error(`Webhook respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
  console.log(`Enviado ao Make (${revisado ? 'revisado' : 'NÃO revisado'}).`);
  try { await sh.escrever(REV, [{ range: 'Revisão!F1', values: [[`${modo} enviado em ${agoraSP().replace(/^(\d{4})-(\d{2})-(\d{2})/, '$3/$2/$1')} · ${revisado ? 'revisado' : 'não revisado'}`]] }]); }
  catch (e) { console.warn('Não gravei a marca de envio em Revisão!F1:', String(e.message || e).slice(0, 150)); }
} catch (e) {
  console.error(e);
  process.exit(1);
}
