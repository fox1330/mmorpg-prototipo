// ---------------------------------------------------------------------------
// Definição dos NPCs (aldeões) — dados puros, usados pelo jogo, pelo servidor e pelo editor (aba NPCs).
// Arquivo: assets/creatures/npcs.json  →  { version: 1, npcs: [ NPC, ... ] }
//
//   NPC = { id, name,
//           aparência: skin, cloth, pants, hair, beard, hood ('#rrggbb' ou '' = sem), hat: ''|'straw'|'cap'|'tall',
//                      skirt, apron (true/false), build: 'normal'|'kid'|'big', scale (multiplica a altura),
//           movimento: mode: 'village' (anda pelos caminhos do vilarejo, entra em casa, dorme)
//                            | 'fixed'   (sempre parado no ponto x,z olhando para facing)
//                            | 'roam'    (anda por aí, sempre perto do ponto x,z, até radius metros),
//                      x, z, facing, radius, speed (m/s andando), y (opcional: altura do piso, para subsolo e andares),
//           shop: id da loja (src/shop/items.js: padaria, boticario, quitanda) = é vendedor; '' = não vende
//           firm: true = nunca sai do lugar com vento/golpes e nunca morre (instrutor, vendedor importante)
//           falas: lines: [texto, ...] soltas: ele conta uma por vez quando o jogador puxa papo,
//                  talk: { role, greet, topics, chat, bye } a conversa com opções (opcional) → src/dialogue/data.js
//           look: modelo importado (opcional) → src/modelskin/defaults.js (useModel, model, animFiles, anims...)
//           quests: [id, ...]  quais quests ele dá e recebe (se ausente: as quests cujo "giver" é o nome dele) }
//
//   normalizeNpcs(json) → lista limpa · hexNum('#ff8800') → número · DEFAULT_NPCS (os 12 aldeões originais)
// ---------------------------------------------------------------------------
import { normalizeModelLook } from '../modelskin/defaults.js';
import { normalizeTalk } from '../dialogue/data.js';

const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const str = (v, d = '') => (v == null ? d : String(v));
const HEX = /^#[0-9a-fA-F]{6}$/;

export const MODES = [['village', 'Anda pelo vilarejo (caminhos, casas, dorme)'], ['roam', 'Anda por aí (perto de um ponto)'], ['fixed', 'Sempre parado no ponto']];
export const HATS = [['', 'Nenhum'], ['straw', 'Chapéu de palha'], ['cap', 'Boné'], ['tall', 'Cartola']];
export const BUILDS = [['normal', 'Adulto'], ['kid', 'Criança'], ['big', 'Grandão']];
export const BUILD_SCALE = { normal: 0.97, kid: 0.72, big: 1.08 };
export const BUILD_SPEED = { normal: 1.45, kid: 1.9, big: 1.45 };

export const hexStr = (c) => (typeof c === 'number' ? '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6) : HEX.test(str(c)) ? str(c).toLowerCase() : '');
export const hexNum = (c) => (hexStr(c) ? parseInt(hexStr(c).slice(1), 16) : null);

export function normalizeNpc(n, i = 0) {
  const build = BUILD_SCALE[n?.build] ? n.build : 'normal';
  const mode = MODES.some(([m]) => m === n?.mode) ? n.mode : 'village';
  const lines = (Array.isArray(n?.lines) ? n.lines : []).map((l) => str(l).trim()).filter(Boolean).slice(0, 12);
  const out = {
    id: str(n?.id, 'npc' + (i + 1)).replace(/[^\w-]/g, '_') || 'npc' + (i + 1),
    name: str(n?.name, 'Aldeão').slice(0, 30) || 'Aldeão',
    skin: hexStr(n?.skin) || '#f0c9a0',
    cloth: hexStr(n?.cloth) || '#6f8f3a',
    pants: hexStr(n?.pants) || '#4a3b2a',
    hair: hexStr(n?.hair), beard: hexStr(n?.beard), hood: hexStr(n?.hood),
    hat: HATS.some(([h]) => h === n?.hat) ? n.hat : '',
    skirt: !!n?.skirt, apron: !!n?.apron,
    ...(hexStr(n?.manto) ? { manto: hexStr(n.manto) } : {}), // sentado e todo coberto por um manto dessa cor (src/look/mantle.js)
    firm: !!n?.firm, // firme: o vento e os golpes não tiram do lugar e ele nunca morre
    build, scale: Math.max(0.4, Math.min(2.5, num(n?.scale, 1))),
    mode,
    x: num(n?.x, 0), z: num(n?.z, 0), facing: num(n?.facing, 0),
    ...(Number.isFinite(n?.y) ? { y: n.y } : {}), // altura do piso (m): só para quem fica embaixo da rua ou num andar de cima
    radius: Math.max(1, Math.min(80, num(n?.radius, 8))),
    speed: Math.max(0.2, Math.min(8, num(n?.speed, BUILD_SPEED[build]))),
    lines: lines.length ? lines : ['Olá, viajante!'],
  };
  const talk = normalizeTalk(n?.talk);
  if (talk) out.talk = talk;
  const shop = str(n?.shop).replace(/[^\w]/g, '').slice(0, 30);
  if (shop) out.shop = shop;
  if (Array.isArray(n?.quests)) out.quests = n.quests.map(String);
  if (n?.look && (n.look.useModel || n.look.model)) out.look = normalizeModelLook(n.look, 1.75 * out.scale);
  return out;
}

export function normalizeNpcs(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.npcs) ? data.npcs : null;
  if (!list) return DEFAULT_NPCS.map(normalizeNpc);
  const seen = new Set();
  return list.map(normalizeNpc).map((n) => { while (seen.has(n.id)) n.id += '_'; seen.add(n.id); return n; });
}

const D = (name, o, lines) => ({ name, mode: 'village', lines, ...o });
// os aldeões que já existiam no jogo (arquivo ausente = estes)
export const DEFAULT_NPCS = [
  D('Dona Benta', { cloth: '#b0413e', pants: '#5a3b2a', skirt: true, hair: '#d8d8d8', apron: true }, ['Bom dia, viajante! O pão acabou de sair do forno.', 'Meus netos vivem correndo pela praça. Cuidado para não tropeçar neles!', 'Se tiver fome, passe lá em casa. Sempre sobra uma broa.']),
  D('Seu Joaquim', { cloth: '#5b5b5b', pants: '#2e2a26', hair: '#2a1d14', apron: true, build: 'big', speed: 1.45 }, ['Sou o ferreiro daqui. Se precisar de uma espada, é só pedir.', 'O martelo não descansa: ferradura, prego, enxada... tudo passa por mim.', 'Prata é bonita, mas entorta à toa. Ferro não faz charme e aguenta o tranco.']),
  D('Marta', { cloth: '#6f8f3a', pants: '#4a3b2a', skirt: true, hat: 'straw', hair: '#8a5a2b' }, ['A colheita deste ano promete, se o vento deixar.', 'Plantei abóbora atrás da minha casa. Vê se não pisa!', 'Tem dias que o vento sopra tão forte que até as galinhas voam.']),
  D('Tonico', { cloth: '#d9a03a', pants: '#3c4f7a', hair: '#3b2314', build: 'kid' }, ['Ei! Quer apostar uma corrida até o poço?', 'Minha mãe disse para eu não sair da praça quando escurece.', 'Uma vez eu vi um sapo do tamanho de um pão. Do pão grande! É verdade!']),
  D('Irmã Clara', { cloth: '#2b2b3a', pants: '#2b2b3a', skirt: true, hood: '#e8e4da' }, ['Que a luz guie seus passos, filho.', 'Os lampiões da praça são acesos toda noite. Ninguém fica no escuro aqui.', 'Reze antes de dormir. E apague a vela, que reza não apaga incêndio.']),
  D('Velho Bento', { cloth: '#7a6a50', pants: '#3a3024', hair: '#eeeeee', beard: '#eeeeee', speed: 1.05 }, ['Na minha época, essa planície era só mato.', 'Já vi muito inverno passar por estas montanhas.', 'Vento que muda de lado traz visita. Hoje trouxe você. Escute o que eu digo.']),
  D('Rosa', { cloth: '#c46aa0', pants: '#4a3b2a', skirt: true, hair: '#1e1410' }, ['Tecidos finos, tingidos aqui mesmo! Dá uma olhada na barraca.', 'O vermelho é o mais vendido. Deve ser porque combina com os telhados.', 'Volte amanhã, vou ter tecido novo.']),
  D('Zé da Roça', { cloth: '#a88a5a', pants: '#3c4f7a', hat: 'straw' }, ['Ô de casa! Tá perdido, moço?', 'Meu feno é o mais cheiroso do vilarejo, pode perguntar.', 'Quando o vento aperta, eu amarro tudo. Já perdi um monte de feno assim.']),
  D('Lúcia', { cloth: '#3f6f8f', pants: '#2e2a26', hair: '#b8862b', hat: 'cap' }, ['Sou a guarda do portão. Nada passa sem eu ver.', 'Se der confusão, corra para dentro de uma casa e feche a tranca. Depois eu resolvo.', 'A estrada até o portão é segura de dia. De noite... nem tanto.']),
  D('Mestre Otávio', { cloth: '#5a3a7a', pants: '#2a2030', hair: '#555555', hat: 'tall', build: 'big' }, ['Compro, vendo, troco. Qual é o seu interesse?', 'Os viajantes contam que além das montanhas existe outro reino.', 'Preço justo para todos. Bom, quase todos.']),
  D('Pedrinho', { cloth: '#4f9a5a', pants: '#5a3b2a', hair: '#d8b060', build: 'kid' }, ['Você é um aventureiro de verdade?', 'Quando eu crescer, vou ter uma espada igual à do Seu Joaquim!', 'Shhh... estou brincando de esconde-esconde.']),
  D('Ana', { cloth: '#e0d6c0', pants: '#6a4a3a', skirt: true, hair: '#6a3a1a', apron: true }, ['Estou levando água do poço. Ele nunca seca!', 'Dizem que o poço é mais antigo que o próprio vilarejo.', 'Se precisar de algo, estou sempre por aqui.']),
].map((n, i) => ({ id: 'npc' + (i + 1), skin: ['#f0c9a0', '#d9a87a', '#a8754a', '#7a5030'][i % 4], ...n }));
