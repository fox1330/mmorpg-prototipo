// ---------------------------------------------------------------------------
// Põe no mapa o Centro de Treino, embaixo da rua, atrás da porta de aço do subsolo da Torre Áurea.
//   node tools/treino.mjs      muda SÓ as peças "dj..." e abre a passagem; pode rodar de novo.
// Medidas em src/world/dojo.js. Os aparelhos são desenhados pelo jogo (src/training/gym-view.js).
// ---------------------------------------------------------------------------
import { abre, NS } from './lib-mapa.mjs';
import { HALL, ROOMS, DUEL, DOJO_Y as Y, DOJO_F as F, DOJO_C as C } from '../src/world/dojo.js';
import { MACHINES } from '../src/training/gym.js';
import { SPOTS } from '../src/world/dojo.js';
const m = abre('dj', 'treino'), { wall, prop, add } = m, T = C + 0.4;
const BR = '#e3ecff', PISO = '#cdd6e2', CZ = '#3a3f49', AZ = '#8fd0ff';
const base = 'Cidade/Torre/', H = F + 2.8; // altura das portas
const sign = (txt, x, y, z, w, ry, color) => add(txt, 'letreiro', x, z, y, ry === 'x' ? 0.06 : w, 0.42, ry === 'x' ? w : 0.06, { color, solid: false });

// ---------- passagem no subsolo (a porta de aço agora fica aberta) ----------
m.tira('tw641'); m.tira('tw696'); m.tira('tw700');
m.folder = base + 'Subsolo';
wall('Parede', 'int-concreto', 10, 10.5, 437, 449.4, F, -1, '#9a958c'); wall('Parede', 'int-concreto', 10, 10.5, 452.6, 465, F, -1, '#9a958c'); wall('Parede', 'int-concreto', 10, 10.5, 449.4, 452.6, F + 3, -1, '#9a958c');
wall('Porta de aço (aberta)', 'int-metal', 10.52, 10.66, 453, 456.2, F, F + 3, '#6a7076');
sign('CENTRO DE TREINO', 10.74, F + 3.42, 451, 3.2, 'x', '#9fe0ff');

// ---------- corredor ----------
m.folder = base + 'Centro de Treino';
const X0 = HALL.x0 - 0.5, h0 = HALL.z0, h1 = HALL.z1;
wall('Piso do corredor', 'int-azulejo', X0, 10.5, h0 - 0.6, h1 + 0.6, Y, F, PISO); wall('Teto do corredor', 'int-teto', X0, 10, h0 - 0.6, h1 + 0.6, C, T, BR);
for (const side of [1, -1]) { // paredes do corredor, com as portas das salas
  const a = side > 0 ? h1 : h0 - 0.6, b = a + 0.6; let x = X0;
  for (const r of ROOMS.filter((q) => q.side === side).sort((p, q) => p.x0 - q.x0)) {
    const [d0, d1] = r.door; wall('Parede branca', 'int-parede', x, d0, a, b, F, C, BR); wall('Parede branca', 'int-parede', d0, d1, a, b, H, C, BR); x = d1;
    const zi = side > 0 ? a - 0.05 : b + 0.05; // moldura e nome
    for (const q of [d0 - 0.05, d1 + 0.05]) wall('Moldura', 'int-metal', q - 0.09, q + 0.09, a - 0.05, b + 0.05, F, H + 0.12, CZ); wall('Moldura', 'int-metal', d0, d1, a - 0.05, b + 0.05, H - 0.04, H + 0.12, CZ, NS);
    const need = MACHINES.filter((q) => { const s = SPOTS[q.id]; return s.x > r.x0 && s.x < r.x1 && s.z > r.z0 && s.z < r.z1; }).map((q) => q.need);
    sign(r.name.toUpperCase() + (need[0] ? `|RESISTÊNCIA ${Math.min(...need)}+` : ''), (d0 + d1) / 2, H + 0.24, zi, 3.6, 'z', '#bfe6ff');
  }
  wall('Parede branca', 'int-parede', x, 10, a, b, F, C, BR);
  const s = side > 0 ? h1 - 0.03 : h0 + 0.03; wall('Faixa', 'int-metal', X0 + 0.5, 10, Math.min(s, s - side * 0.02), Math.max(s, s - side * 0.02), F + 0.02, F + 0.16, CZ, NS);
}
wall('Parede branca', 'int-parede', X0, HALL.x0, h0, 449.4, F, C, BR); wall('Parede branca', 'int-parede', X0, HALL.x0, 452.6, h1, F, C, BR); wall('Parede branca', 'int-parede', X0, HALL.x0, 449.4, 452.6, H, C, BR);
sign('SALA DE COMBATE', HALL.x0 + 0.06, H + 0.24, 451, 3.6, 'x', '#d9b8ff');
for (let x = 7; x > HALL.x0; x -= 5.2) prop('int-luz', x, 451, C - 0.1, 90, { ...NS, s: 1.1 });
for (const x of [-9.8, -20.8, -34.6]) for (const z of [h0 + 0.45, h1 - 0.45]) prop('int-planta', x, z, F, x * 9, { s: 0.95 });
for (const [x, z, r] of [[1.6, h1 - 0.4, 180], [1.6, h0 + 0.4, 0]]) prop('banco', x, z, F, r, {});

// ---------- salas ----------
for (const r of ROOMS) {
  m.folder = base + r.name; const a = r.x0, b = r.x1, zf = r.side > 0 ? r.z1 : r.z0, zp = r.side > 0 ? r.z0 : r.z1;
  wall('Piso da sala', 'int-azulejo', a, b, r.z0, r.z1, Y, F, '#d5deea'); wall('Teto da sala', 'int-teto', a - 0.4, b + 0.4, r.z0 - 0.4, r.z1 + 0.4, C + 0.6, C + 1, BR);
  wall('Parede branca', 'int-parede', a - 0.4, a, r.z0, r.z1, F, C + 0.6, BR); wall('Parede branca', 'int-parede', b, b + 0.4, r.z0, r.z1, F, C + 0.6, BR);
  wall('Parede branca', 'int-parede', a - 0.4, b + 0.4, Math.min(zf, zf + r.side * 0.4), Math.max(zf, zf + r.side * 0.4), F, C + 0.6, BR);
  wall('Parede branca', 'int-parede', a, b, Math.min(zp, zp + r.side * 0.02), Math.max(zp, zp + r.side * 0.02), C, C + 0.6, BR, NS);
  for (const x of [a + 0.03, b - 0.03]) wall('Faixa', 'int-metal', x - 0.02, x + 0.02, r.z0, r.z1, F + 0.02, F + 0.14, CZ, NS); wall('Faixa', 'int-metal', a, b, zf - 0.03, zf + 0.03, F + 0.02, F + 0.14, CZ, NS);
  const cx = (a + b) / 2, cz = (r.z0 + r.z1) / 2; for (const x of [cx - 7.4, cx, cx + 7.4]) for (const z of [cz - 3.8, cz + 3.8]) prop('int-luz', x, z, C + 0.5, 0, { ...NS, s: 1.7 });
  // painel de vidro com leituras, na parede do lado, e armário
  wall('Painel', 'int-metal', a + 0.02, a + 0.1, cz - 1.8, cz + 1.8, F + 1.1, F + 2.6, '#20242c', NS); for (let i = 0; i < 5; i++) wall('Leitura', 'int-parede', a + 0.1, a + 0.12, cz - 1.5 + i * 0.62, cz - 1.1 + i * 0.62, F + 1.3, F + 1.5 + ((i * 7) % 5) * 0.2, AZ, NS);
  for (let i = 0; i < 4; i++) wall('Armário', 'int-metal', b - 0.62, b - 0.04, zf - r.side * (0.5 + i * 0.8) - 0.38, zf - r.side * (0.5 + i * 0.8) + 0.38, F, F + 2, i % 2 ? '#d5dae0' : '#c4cbd4');
  prop('banco', b - 0.55, zf - r.side * 5.2, F, -90, {}); prop('int-planta', a + 0.7, zp + r.side * 0.8, F, 0, {});
  // nome de cada aparelho na parede do fundo
  for (const q of MACHINES) { const s = SPOTS[q.id]; if (s.x > a && s.x < b && s.z > r.z0 && s.z < r.z1) sign(q.name.toUpperCase() + (q.need ? `|RESISTÊNCIA ${q.need}` : '|LIVRE'), s.x, F + 4.1, zf - r.side * 0.05, 4.6, 'z', q.color); }
}

// ---------- sala de combate ----------
m.folder = base + 'Sala de Combate';
{
  const { x0, x1, z0, z1, x, z } = DUEL, top = -0.9;
  wall('Piso da sala', 'int-carpete', x0, x1, z0, z1, Y, F, '#c9ccd6'); wall('Teto da sala', 'int-teto', x0 - 0.4, x1, z0 - 0.4, z1 + 0.4, top, top + 0.2, BR);
  wall('Parede branca', 'int-parede', x0 - 0.4, x0, z0, z1, F, top, BR); wall('Parede branca', 'int-parede', x0 - 0.4, x1 + 0.5, z0 - 0.4, z0, F, top, BR); wall('Parede branca', 'int-parede', x0 - 0.4, x1 + 0.5, z1, z1 + 0.4, F, top, BR);
  wall('Parede branca', 'int-parede', x1, x1 + 0.5, z0, h0, F, top, BR); wall('Parede branca', 'int-parede', x1, x1 + 0.5, h1, z1, F, top, BR); wall('Parede branca', 'int-parede', x1, x1 + 0.5, h0, h1, C, top, BR);
  for (const [r, c, y] of [[8.4, '#8f8778', 0.03], [8.15, '#dfe0e4', 0.06], [2.3, '#6a3fa8', 0.09], [2.05, '#e4e4ea', 0.12]]) add('Círculo', 'int-carpete', x, z, F, r * 2, y, r * 2, { type: 'cylinder', color: c, solid: false });
  for (const dx of [-7.5, 0, 7.5]) for (const dz of [-7.5, 0, 7.5]) prop('int-luz', x + dx, z + dz, top - 0.1, 0, { ...NS, s: 1.7 });
  for (const dz of [-9, -3, 3, 9]) { wall('Ripa', 'int-painel', x0 + 0.01, x0 + 0.08, z + dz - 1.4, z + dz + 1.4, F, F + 1.1, '#6a4a34', NS); }
  for (const s of [-1, 1]) { for (const dx of [-8, -2.7, 2.7, 8]) prop('banco', x + dx, z + s * 12.3, F, s > 0 ? 180 : 0, {}); for (const dx of [-5.3, 5.3]) wall('Estandarte', 'int-carpete', x + dx - 0.6, x + dx + 0.6, z + s * 12.94 - 0.03, z + s * 12.94 + 0.03, F + 1.7, F + 4.6, '#4a2d78', NS); }
  // suporte de armas de treino
  wall('Suporte', 'int-painel', x0 + 0.1, x0 + 0.5, z - 1.6, z + 1.6, F, F + 0.9, '#4a3020'); for (let i = 0; i < 6; i++) wall('Bastão', 'int-painel', x0 + 0.26, x0 + 0.31, z - 1.3 + i * 0.52, z - 1.25 + i * 0.52, F + 0.5, F + 2.1, i % 2 ? '#8a5a34' : '#a8744a', NS);
}

// ---------- treinadores (roupa preta) ----------
const PRETO = { cloth: '#141519', pants: '#1b1c22', y: +(0.5 + F).toFixed(2), role: '' };
const fala = (role, greet, topics, chat, bye) => ({ role, greet: greet.map((g) => (typeof g === 'string' ? { text: g } : g)), topics: topics.map((t, i) => ({ id: t.id || 'a' + i, ...t })), chat, bye });
const { role: _r, ...P } = PRETO;
m.gente('tr_davi', 'Treinador Davi', -4, 465.6, 180, { ...P, hair: '#1a1512', build: 'big', lines: ['O primeiro martelo assusta. O décimo vira despertador.', 'Quem prende a respiração cansa antes. Solte o ar na hora do impacto.', 'Tem gente que coloca ponto em força e esquece de aprender a apanhar.'],
  talk: fala('Treinador de impacto', [{ when: 'primeira', text: 'Bem-vindo ao Centro de Treino, {name}. Aqui ninguém compra Resistência. Aqui a gente apanha até ela aparecer.' }, { when: 'amigo', text: '{name}! Os martelos perguntaram por você.' }, 'De volta? Ótimo. O aparelho já está quente.', 'Pés firmes, ombro solto. Vamos ver quantas ondas hoje.'], [
    { id: 'como', ask: 'Como eu ganho Resistência?', say: 'Suba na base do aparelho e aperte E. Cada onda bate mais forte que a anterior, e o seu fôlego vai embora aos poucos.\n\nQuanto mais ondas você aguenta, mais treino acumula. Encheu a barra, ganhou um ponto.', mood: 1, more: [{ id: 'acerto', ask: 'Dá para gastar menos fôlego?', say: 'Dá. Acerte o desafio de cada onda: ritmo, força, equilíbrio. Quem acerta quase tudo gasta uma fração do que gasta quem só aguenta no peito.', mood: 1 }, { id: 'pontos', ask: 'E os pontos de level?', say: 'Servem para o resto. Resistência, não. O corpo não aceita atalho para isso.' }] },
    { id: 'outros', ask: 'E os outros aparelhos?', say: 'Cada um pede um mínimo de Resistência. A Muralha libera com 8, a Gravidade com 20, a Câmara Térmica com 38, a Bobina com 60.\n\nO Núcleo só com 90. Já vi gente boa sair de lá engatinhando.', more: [{ id: 'nucleo', ask: 'Alguém já terminou o Núcleo?', say: 'Uma pessoa. Está no fim do corredor, no meio da sala, esperando alguém que consiga acertar um golpe nela.' }] },
    { id: 'segredo', ask: 'Por que esse lugar era secreto?', say: 'Porque o dono da torre dizia que era obra. Dez anos de obra. Ninguém desconfiou, já que obra de verdade também leva dez anos.', mood: 1 }], 'Algum conselho?', ['Beba água.', 'Amanhã dói. É bom sinal.', 'Volte antes de esfriar.']) });
m.gente('tr_sora', 'Treinadora Sora', -33.5, 465.4, 180, { ...P, hair: '#2a2330', hairStyle: 'rabo', skin: '#c98f66', skirt: false, lines: ['A gravidade não tem raiva de você. É pior: ela não liga.', 'Olhe para um ponto na parede. Quem olha para os pés cai.', 'Trinta segundos lá em cima parecem uma tarde de domingo.'],
  talk: fala('Treinadora de gravidade', [{ when: 'primeira', text: 'Cuidado com o degrau. A plataforma pesa até para quem só passa perto.' }, 'Hoje o piso está de bom humor. Aproveite.', 'Postura. Postura! Isso. Agora pode me cumprimentar.'], [
    { id: 'peso', ask: 'Como funciona a plataforma?', say: 'Cada onda aumenta o seu peso. O corpo tomba para um lado, você corrige com A e D antes que seja tarde.\n\nPequenos toques. Quem corrige com força cai para o outro lado.', mood: 1 },
    { id: 'poderes', ask: 'Isso ajuda contra poderes que prendem?', say: 'Muito. Resistência alta encurta o atordoamento e aumenta a sua barra. Quem treina aqui levanta enquanto os outros ainda estão no chão.', mood: 1 },
    { id: 'queda', ask: 'Você já caiu?', say: 'Doze vezes. Na décima terceira fiquei em pé e ninguém estava olhando.', mood: 1, more: [{ id: 'acredito', ask: 'Eu acredito em você.', say: 'Obrigada. A câmera de segurança também não acredita.', mood: 1 }] }], 'Alguma dica?', ['Leve a leveza com você.', 'Devagar na escada.']) });
m.gente('tr_bruno', 'Treinador Bruno', -4, 436.4, 0, { ...P, hair: '#8a4a2a', beard: '#8a4a2a', skin: '#e0ac82', lines: ['A câmara chega à temperatura de um forno de pizza. Já testamos com pizza.', 'A Bobina é honesta: ela avisa a tecla antes de dar o choque.', 'Cabelo em pé é normal. Passa em dois dias.'],
  talk: fala('Treinador dos extremos', [{ when: 'primeira', text: 'Calor de um lado, choque do outro. Escolha o seu problema.' }, 'Cheiro de queimado? É só a sala. Ou o almoço.', 'Sem metal nos bolsos, por favor. Aprendi do jeito difícil.'], [
    { id: 'calor', ask: 'Como aguentar a Câmara Térmica?', say: 'Respire no ritmo da máquina. Segure Espaço para abrir a válvula, solte para fechar. A faixa verde anda, você anda com ela.', mood: 1 },
    { id: 'choque', ask: 'E a Bobina?', say: 'Ela mostra uma sequência de teclas. Responda cada uma antes da descarga. Errou, o choque passa inteiro.\n\nLeia sempre a próxima, nunca a atual.', mood: 1 },
    { id: 'medo', ask: 'Isso não é perigoso?', say: 'Atravessar a avenida na hora do ônibus é perigoso. Isto aqui é treino com seguro. O seguro venceu, mas é treino.', more: [{ id: 'venceu', ask: 'Como assim, venceu?', say: 'Olha a hora! Vamos treinar.', mood: 1 }] }], 'O que mais tem aqui?', ['Se sair fumaça, é vapor.', 'Mantenha a calma e a sobrancelha.']) });
m.gente('tr_ayla', 'Doutora Ayla', -33.5, 436.8, 0, { ...P, hair: '#d8d4cc', skin: '#8a5a3a', build: 'normal', lines: ['O Núcleo não mede força. Mede quanto tempo você continua sendo você.', 'Construí isto para testar metal. O metal desistiu primeiro.', 'Se ouvir um zumbido grave, dê dois passos para trás. Três, se puder.'],
  talk: fala('Criadora do Núcleo', [{ when: 'primeira', text: 'Não encoste nos anéis. Eles encostam em você quando for a hora.' }, 'Os números de hoje estão instáveis. Perfeito.', 'Trouxe um corpo resistente ou só coragem? Coragem eu já tenho no estoque.'], [
    { id: 'oque', ask: 'O que é o Núcleo?', say: 'Mil gravidades num ponto do tamanho de um punho. Na borda sobra o bastante para dobrar uma viga.\n\nVocê vai ficar na borda.', mood: 1, more: [{ id: 'porque', ask: 'Por que alguém faria isso?', say: 'Porque existe gente lá fora usando esse tipo de poder contra pessoas comuns. Alguém precisa aguentar em pé.', mood: 1 }] },
    { id: 'manto', ask: 'Que gente é essa?', say: 'Encontraram pegadas saindo de uma gruta no Pico do Vigia, a oeste do vilarejo. Pegadas fundas, como se quem andou pesasse uma tonelada.\n\nQuem foi atrás voltou falando de um trono e de um manto cinza. Só isso. Não consegue lembrar do resto.' },
    { id: 'pronto', ask: 'Como sei que estou pronto?', say: 'Resistência 90. Antes disso a porta interna nem abre. Eu mesma programei, depois do incidente com o estagiário.', more: [{ id: 'estagiario', ask: 'O que houve com o estagiário?', say: 'Ficou quatro centímetros mais baixo. Está ótimo. Usa sapato alto.', mood: 1 }] }], 'E os resultados?', ['Anote tudo o que sentir.', 'Volte inteiro. É pedido e protocolo.']) });
// recepcionista e barman: o subsolo não está mais em obras (só troca as frases antigas)
m.grava();
import fs from 'node:fs';
{
  const f = 'assets/creatures/npcs.json', N = JSON.parse(fs.readFileSync(f, 'utf8')); let k = 0;
  const troca = (id, a, b) => { const n = N.npcs.find((x) => x.id === id), i = n?.lines?.indexOf(a) ?? -1; if (i >= 0) { n.lines[i] = b; k++; } };
  troca('torre_rec2', 'O subsolo ainda está em obras. Por favor, não mexa na porta de aço.', 'A porta de aço do subsolo abriu! É o Centro de Treino. Desça de elevador, andar S.');
  const b = N.npcs.find((x) => x.id === 'torre_rec2'), p = b?.talk?.topics?.find((t) => t.id === 'porta');
  if (p && /^Obras\. Tijolo/.test(p.say)) { p.say = 'Obras, eu dizia. Mentira contratual! É um centro de treino. Salas brancas, aparelhos enormes e quatro treinadores de preto.\n\nPegue o elevador até o S e siga pelo corredor.'; k++; }
  if (b?.talk?.bye) { const i = b.talk.bye.indexOf('Não mexa na porta de aço!'); if (i >= 0) { b.talk.bye[i] = 'Bom treino, se for descer!'; k++; } }
  if (k) fs.writeFileSync(f, JSON.stringify(N, null, 2)); console.log('falas atualizadas', k);
  const mf = 'assets/map/map.json', M = JSON.parse(fs.readFileSync(mf, 'utf8')), l = M.objects.find((o) => o.id === 'tw-lift')?.stops?.find((s) => s.n === 'S');
  if (l && l.sub === 'Em obras') { l.sub = 'Centro de Treino'; fs.writeFileSync(mf, JSON.stringify(M, null, 2) + '\n'); }
}
