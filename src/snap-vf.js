// Foto da VF antes da releitura das 16:30: serve para listar no e-mail o que foi removido desde a leitura da manhã.
import { writeFileSync } from 'node:fs';
import { CFG } from './config.js';
import { criaSheets } from './sheets.js';
const arq = (process.env.VF_MANHA || '/tmp/vf-manha.json').trim();
try {
  const sh = await criaSheets();
  const [vf] = await sh.ler(CFG.vfPlanilha, ['Bloqueios!A1:AW']);
  writeFileSync(arq, JSON.stringify(vf || []));
  console.log(`Foto da VF (leitura anterior): ${Math.max(0, (vf || []).length - 1)} linhas → ${arq}`);
} catch (e) { console.warn('Não tirei a foto da VF (e-mail sai sem a lista de removidos):', String(e.message || e).slice(0, 200)); }
