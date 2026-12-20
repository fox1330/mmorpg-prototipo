import os from 'node:os';
import path from 'node:path';
// quadros gravados (temporários): TRAILER_QUADROS muda o lugar
export const QUADROS = process.env.TRAILER_QUADROS || path.join(os.tmpdir(), 'mmorpg-trailer');
