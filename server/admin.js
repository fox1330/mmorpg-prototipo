import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

// Configuração do servidor (NÃO fica na pasta servida para o navegador):
//   server/config.json  { "adminPassword": "...", "port": 5173 }
// Na primeira vez cria o arquivo com uma senha aleatória e mostra no terminal.
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'config.json');

export function loadServerConfig() {
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* ainda não existe */ }
  if (!cfg.adminPassword) {
    cfg.adminPassword = crypto.randomBytes(6).toString('base64url');
    fs.writeFileSync(FILE, JSON.stringify(cfg, null, 2) + '\n');
    console.log(`[admin] criei server/config.json com uma senha de administrador nova.`);
  }
  return cfg;
}

// compara sem vazar tempo
export function checkPassword(cfg, given) {
  if (!given || typeof given !== 'string') return false;
  const a = Buffer.from(cfg.adminPassword), b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
