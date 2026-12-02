// Etapa "email": lê a VF, monta o e-mail operacional e posta no webhook do Make (secret MAKE_WEBHOOK_EMAIL).
// EMAIL_MODO=OFICIAL envia a EMAIL_PARA/EMAIL_CC; qualquer outro valor (padrão) = TESTE, só para EMAIL_TESTE.
import { CFG, hojeSP, agoraSP } from './config.js';
import { criaSheets } from './sheets.js';
import { montaLinhas, montaEmail } from './email.js';

const env = (k, d = '') => (process.env[k] ?? '').trim() || d;
const lista = s => s.split(/[;,\s]+/).map(x => x.trim()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
const oficial = env('EMAIL_MODO').toUpperCase() === 'OFICIAL';
const to = oficial ? lista(env('EMAIL_PARA')) : lista(env('EMAIL_TESTE', 'miqueias.costa@360suites.com.br'));
const cc = oficial ? lista(env('EMAIL_CC')) : [];
const hook = env('MAKE_WEBHOOK_EMAIL'), simular = env('EMAIL_SIMULAR') === 'sim';

try {
  if (!to.length) throw new Error(oficial ? 'EMAIL_PARA vazio no modo OFICIAL' : 'EMAIL_TESTE vazio');
  if (!hook && !simular) throw new Error('MAKE_WEBHOOK_EMAIL não configurado');
  const sh = await criaSheets();
  const [vf] = await sh.ler(CFG.vfPlanilha, ['Bloqueios!A1:AW']);
  if ((vf || []).length < 2) throw new Error('Aba Bloqueios da VF vazia');
  const hoje = hojeSP(), base = montaLinhas(vf, hoje);
  const { assunto, html, n } = montaEmail(base, { hoje, teste: !oficial, geradoEm: agoraSP(),
    logoUrl: env('EMAIL_LOGO_URL', 'https://raw.githubusercontent.com/miqueiascosta988/gabarito-bloqueios/main/assets/logo-360.png'),
    painelUrl: 'https://docs.google.com/spreadsheets/d/1D2NTisJXnlwv7ywgcXPu8kKEnbqwPLVc9jttEuqsF88/edit#gid=70001' });
  console.log(`E-mail ${oficial ? 'OFICIAL' : 'TESTE'}: ${assunto}`, n, 'excluídos', base.excl, `para ${to.length}, cc ${cc.length}`);
  if (simular) { console.log('EMAIL_SIMULAR=sim → não enviado'); process.exit(0); }
  const r = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ to, cc, subject: assunto, html }) });
  if (!r.ok) throw new Error(`Webhook respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
  console.log('Enviado ao Make.');
} catch (e) {
  console.error(e);
  process.exit(1);
}
