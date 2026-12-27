// Põe no mapa o elevador da Torre Áurea como objeto editável (id "tw-lift"), se ainda não houver.
//   node tools/elevador-torre.mjs     (não mexe em mais nada do mapa; pode rodar de novo)
import fs from 'node:fs';
import { TOWER_LIFT } from '../src/world/tower.js';
const F = 'assets/map/map.json', txt = fs.readFileSync(F, 'utf8'), map = JSON.parse(txt);
if (map.objects.some((o) => o.id === TOWER_LIFT.id)) console.log('o elevador da torre já está no mapa');
else { map.objects.push(TOWER_LIFT); fs.writeFileSync(F, JSON.stringify(map, null, /^\{\n {2}"/.test(txt) ? 2 : 1) + (txt.endsWith('\n') ? '\n' : '')); console.log('elevador da torre posto no mapa ·', map.objects.length, 'objetos'); }
