import { normalizeGameModels } from './defaults.js';

// ---------------------------------------------------------------------------
// Modelos importados das criaturas do jogo (vaca, boi, ovelha, lobisomem, bosses) — quem usa
// se inscreve e é avisado quando o editor salva ou o servidor manda um arquivo novo.
//   gameModels.look('cow') → look ou null · gameModels.set(json) · gameModels.on(fn) → desinscreve
// ---------------------------------------------------------------------------
let data = normalizeGameModels(null);
const subs = new Set();

export const gameModels = {
  get data() { return data; },
  look(id) { return data.models[id] || null; },
  set(json) { data = normalizeGameModels(json); for (const fn of subs) { try { fn(data); } catch (e) { console.warn('[modelos]', e); } } },
  on(fn) { subs.add(fn); return () => subs.delete(fn); },
};
