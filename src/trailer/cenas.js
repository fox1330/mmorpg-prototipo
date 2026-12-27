import * as THREE from 'three';
import { Player } from '../player.js';
import { recolorKheigar } from '../bosses/kheigar-view.js';
import { texto } from './gravar.js';
// ---------------------------------------------------------------------------
// Roteiro do trailer. Tempo em segundos; 100 batidas por minuto: compasso = 2,4 s (cortes nas batidas).
// Formato das cenas: gravar.js. P = palco (palco.js).
// ---------------------------------------------------------------------------
const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI;
const sm = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
const mix = (a, b, k) => a + (b - a) * k, mixV = (a, b, k) => a.clone().lerp(b, k);
const ELENCO = {
  Kai: { cabelo: 'espetado', corCabelo: '#b8452a', camisa: '#1d1d22', calca: '#2a1414', pele: '#f0c9a0', olhos: '#b07a2a' },
  Lyra: { cabelo: 'longo', corCabelo: '#e8e4dc', camisa: '#2c4f9e', calca: '#14182a', pele: '#f6d5b8', olhos: '#2f6fd6' },
  Noa: { cabelo: 'rabo', corCabelo: '#3a5bd0', camisa: '#e9efe8', calca: '#1f3a38', pele: '#d9a77c', olhos: '#2f9a4a' },
  Ravi: { cabelo: 'moicano', corCabelo: '#1b1612', camisa: '#8c1f24', calca: '#17130f', pele: '#8d5a3a', olhos: '#3b2414' },
  Zed: { cabelo: 'curto', corCabelo: '#7a3fb8', camisa: '#2a1c44', calca: '#0f0c18', pele: '#f0c9a0', olhos: '#8a3fd0' },
  Mika: { cabelo: 'curto', corCabelo: '#d9b45a', camisa: '#d8b25a', calca: '#3a2a1a', pele: '#f6d5b8', olhos: '#2f9a4a' },
};
const her = (P, nome, x, z, o = {}) => (P.dado[nome] = P.heroi({ nome, x, z, ...ELENCO[nome], ...o }));
const seg = (P, c, k = 1) => P.foco.lerp(c, k);
const chao = (P, x, z, y = 0) => V(x, P.chao(x, z) + y, z);
const voar = (H) => { H.sin.flyToggle = true; };
const ouro = (x) => { const g = x.createLinearGradient(0, -90, 0, 90); g.addColorStop(0, '#fff6dc'); g.addColorStop(0.45, '#f3cf86'); g.addColorStop(0.55, '#c98a34'); g.addColorStop(1, '#ffe2a6'); return g; };
const TETO = { x: 21, z: 443.2, y: 78 };

const TOPO = (P, nomes, x0 = 18.2, dx = 2.1) => nomes.forEach((n, i) => { const h = her(P, n, x0 + i * dx, TETO.z + (i % 2) * 0.35, { y: TETO.y, ang: PI + (i - 1) * 0.06 }); h.ch.velocity.set(0, 0, 0); });


// chefe da cena final: o corpo do Kheigar todo preto, contra a luz (só os olhos acendem)
function sombra(P, x, z, ang) {
  const ch = new Player([], { collider: false, position: { x, z } }); ch.position.y = P.chao(x, z); ch.facing = ang; ch.sizeMul = 1.35; P.g.scene.add(ch.object);
  P.g.forms.set(ch, 'tiger', { quiet: true }); recolorKheigar(ch);
  const preto = new THREE.MeshBasicMaterial({ color: 0x020102, fog: false }), olhos = [];
  const K = { ch, olho: 0, vel: 0, passo(dt) {
    const vx = Math.sin(ang) * K.vel, vz = Math.cos(ang) * K.vel; ch.velocity.set(vx, 0, vz); ch.position.x += vx * dt; ch.position.z += vz * dt; ch.position.y = P.chao(ch.position.x, ch.position.z); ch.grounded = true;
    ch.object.position.copy(ch.position); ch.object.rotation.y = ch.facing; ch.animate(dt); ch.applyAction(dt); P.g.forms.update(dt);
    ch.object.traverse((o) => { if (!o.isMesh || o.material === preto || o.userData._olho) return; const m = o.material; if (m?.userData?.part === 'eye') { o.userData._olho = 1; o.material = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }); olhos.push(o); } else o.material = preto; o.castShadow = false; });
    for (const o of olhos) o.material.color.setRGB(9 * K.olho, 2.2 * K.olho, 0.25 * K.olho); },
    some() { P.g.scene.remove(ch.object); P.g.forms.forget(ch); } };
  return K;
}
const disco = (P, r, cor, i = 1) => { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), g = x.createRadialGradient(256, 256, 0, 256, 256, 256); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.92)'); g.addColorStop(0.56, 'rgba(255,255,255,.28)'); g.addColorStop(0.75, 'rgba(255,255,255,.08)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(cor).multiplyScalar(i), transparent: true, depthWrite: false, fog: false })); P.g.scene.add(m); return m; };
const raio = (P, H, id, alvo, o) => P.poder(H, id, alvo, o);
const ARENA = { x: -62, z: 232 };
const colosso = (P, dz = 24, dx = 0) => { const b = P.chefe('colossus', { x: ARENA.x + dx, z: ARENA.z + dz }, PI); b.st.mode = 'idle'; b.life.maxHp = 1e7; b.life.hp = 1e7; return (P.dado.boss = b); };
const time5 = (P, o = {}) => ['Ravi', 'Lyra', 'Kai', 'Noa', 'Zed'].forEach((n, i) => her(P, n, ARENA.x + (i - 2) * 3.1, ARENA.z - Math.abs(i - 2) * 1.2, { ang: 0, arma: n === 'Ravi' ? 'sword' : 'fists', ...o }));
const peito = (P) => P.dado.boss.st.pos.clone().add(V(0, 7.5, 0));

export const CENAS = [
  // ================= 1. calmaria =================
  { id: 'a1', ini: 0, dur: 6, hora: 6.75, fade: [2.6, 0.25], vento: 1.2, look: { warmth: 0.55, vignette: 0.5 },
    textos: [{ t: 2.0, d: 3.7, txt: 'Em um mundo moldado pelos elementos...', tam: 46 }],
    camera(P, cam, t, r) { const k = r / 6, e = k * k * (3 - 2 * k), a = chao(P, mix(14, 8, e), mix(112, 176, e), mix(0.55, 15, e * e)); P.foco.copy(chao(P, a.x - 2, a.z + 12)); P.olhar(a, V(mix(10, 2, e), mix(13, 30, e), 430), mix(38, 48, e), { perto: mix(0.12, 1, e) }); } },
  { id: 'a2', ini: 6, dur: 3.6, hora: 8.2, aquece: 1.2, look: { warmth: 0.45, exposure: 0.9 },
    prep(P) { ['Lyra', 'Kai', 'Noa', 'Mika'].forEach((n, i) => { const x = [-0.4, 1.3, 2.6, -1.9][i]; her(P, n, x, [27.4, 28.6, 26.2, 25.6][i], { ang: PI, espada: n === 'Mika' }).ir(x, -40, false); }); },
    camera(P, cam, t, r) { const c = P.dado.Kai.ch.position, k = r / 3.6; seg(P, c); P.olhar(V(c.x + mix(1.6, -0.4, k), c.y + mix(0.6, 1.9, k), c.z + mix(5.2, 6.4, k)), V(c.x - 0.7, c.y + 1.5, c.z - 8), 40); } },
  { id: 'a3', ini: 9.6, dur: 3.6, carros: 14, hora: 18.15, aquece: 1.4, fade: [0, 0.3], look: { warmth: 0.5, bloomStrength: 0.45 },
    prep(P) { ['Ravi', 'Zed', 'Lyra'].forEach((n, i) => { const h = her(P, n, [-5, -7, -3][i], [380, 377.8, 377][i], { ang: 0, arma: n === 'Ravi' ? 'sword' : 'fists' }); h.ir([-5, -7, -3][i], 520); }); },
    camera(P, cam, t, r) { const c = P.dado.Ravi.ch.position, k = r / 3.6; seg(P, c); P.olhar(V(c.x + mix(-1.2, 1.1, k), c.y + mix(0.3, 0.75, k), c.z + mix(5.4, 7.2, k)), V(c.x, c.y + 1.3, c.z - 1), 42); } },
  { id: 'a4', lagos: 0.12, ini: 13.2, dur: 6, hora: 17.85, aquece: 2.2, fade: [0.5, 0], vento: 2.2, look: { warmth: 0.5, vignette: 0.5 },
    textos: [{ t: 1.5, d: 3.9, txt: '...cada um escolhe o próprio caminho.', tam: 46 }],
    prep(P) { TOPO(P, ['Noa', 'Kai', 'Lyra', 'Zed']); },
    camera(P, cam, t, r) { const c = P.dado.Kai.ch.position, k = sm(-0.5, 7, r); seg(P, c); P.olhar(V(mix(c.x + 0.9, c.x + 1.3, k), c.y + mix(1.0, 3.1, k), c.z + mix(2.6, 6.3, k)), V(c.x + 1.0, c.y + mix(1.4, -2.2, k), c.z - 30), mix(40, 56, k), { perto: 0.8 }); } },
  { id: 'a5', ini: 19.2, dur: 2.4, hora: 17.95, aquece: 2.2, vento: 3, look: { warmth: 0.5, contrast: 1.14 },
    prep(P) { TOPO(P, ['Noa', 'Kai', 'Lyra', 'Zed']); },
    camera(P, cam, t, r) { const c = P.dado.Kai.ch.position, k = r / 2.4; seg(P, c); P.olhar(V(c.x - mix(1.5, 1.0, k), c.y + 1.42, c.z - mix(1.9, 1.45, k)), V(c.x + 0.5, c.y + 1.5, c.z + 0.5), 32); } },
  // ================= 2. ação =================
  { id: 'b1', lagos: 0.12, ini: 21.6, dur: 2.4, hora: 17.95, aquece: 2.2, vento: 2, look: { warmth: 0.5 }, vel: (r) => (r > 0.55 && r < 1.5 ? 0.6 : 1),
    prep(P) { TOPO(P, ['Noa', 'Kai', 'Lyra', 'Zed']); },
    comeca(P) { for (const n of ['Kai', 'Lyra', 'Noa', 'Zed']) { P.dado[n].ir(P.dado[n].ch.position.x, 380); } },
    quadro(P, dt, t) { ['Kai', 'Lyra', 'Noa', 'Zed'].forEach((n, i) => { const h = P.dado[n]; if (!h.pulou && t > 0.1 + i * 0.09) { h.pulou = 1; h.sin.jump = true; h.sin.jumpHeld = true; } }); },
    camera(P, cam, t, r) { const c = P.dado.Kai.ch.position, k = r / 2.4, m = c; seg(P, c); P.olhar(V(m.x + mix(3.6, -0.6, k), m.y + mix(-0.4, 3.2, sm(0.35, 1, k)), m.z - mix(6.6, 4.6, k)), V(m.x + mix(0.6, 0.4, k), m.y + 1.0, m.z), 56, { rol: mix(0, 0.1, k), perto: 0.5 }); } },
  { id: 'b2', ini: 24, dur: 2.4, carros: 22, hora: 18.15, aquece: 1.6, vento: 1, look: { warmth: 0.45 },
    prep(P) { ['Kai', 'Lyra', 'Zed'].forEach((n, i) => { const h = her(P, n, [-5, -9, -1.2][i], [500, 503, 504][i], { y: [15, 17, 13.5][i], ang: PI }); voar(h); h.sin.forward = 1; h.sin.run = true; h.yaw = 0; }); },
    camera(P, cam, t, r) { const c = P.dado.Kai.ch.position, k = r / 2.4; seg(P, V(c.x, 1, c.z)); P.olhar(V(c.x + mix(4.6, 2.4, k), c.y + mix(-0.9, 1.1, k), c.z - mix(1.0, 4.6, k)), V(c.x - 0.7, c.y + 0.5, c.z + 0.6), 52, { rol: mix(0.16, -0.12, k) }); } },
  { id: 'b3', ini: 26.4, dur: 2.4, hora: 18.3, aquece: 1.3, look: { bloomStrength: 0.5 }, sem: 21,
    vel: (r, P) => { const e = P.eventos.filter((v) => v.k === 'golpe' && r - v.t < 0.42).pop(); return e ? 0.35 : 1; },
    prep(P) { const a = her(P, 'Ravi', -7.4, 402, { ang: PI / 2, arma: 'sword', rival: true }), b = her(P, 'Lyra', -2.6, 402, { ang: -PI / 2, arma: 'sword', rival: true }); a.ia(b.f, { parryChance: 0.3, dodgeChance: 0.1, comboMax: 8 }); b.ia(a.f, { parryChance: 0.3, dodgeChance: 0.1, comboMax: 8 }); },
    camera(P, cam, t, r) { const a = P.dado.Ravi.ch.position, b = P.dado.Lyra.ch.position, D = P.dado, m = mixV(a, b, 0.5), al = Math.atan2(b.x - a.x, b.z - a.z) - PI / 2; D.m = D.m ? D.m.lerp(m, 0.3) : m; const sep = Math.hypot(a.x - b.x, a.z - b.z); D.s = D.s ? D.s + (sep - D.s) * 0.12 : sep; if (D.g === undefined) D.g = al; D.g += Math.atan2(Math.sin(al - D.g), Math.cos(al - D.g)) * 0.05; const g = D.g + mix(-0.3, 0.35, r / 2.4), d = Math.max(3.5, D.s * 1.0 + 1.7); seg(P, D.m); P.olhar(V(D.m.x + Math.sin(g) * d, D.m.y + 0.75, D.m.z + Math.cos(g) * d), V(D.m.x, D.m.y + 1.2, D.m.z), 42); } },
  { id: 'b4', ini: 28.8, dur: 2.4, hora: 18.45, aquece: 0.9, sem: 5, look: { bloomStrength: 0.4, exposure: 1.35 },
    prep(P) { const k = her(P, 'Kai', -8, 466, { forca: 3 }), v = ['#2b2b2b', '#3b2f24', '#26303a'].map((c, i) => P.heroi({ nome: 'Bandido', x: -8 + Math.sin(2.4 + PI + (i - 1) * 0.95) * 2.3, z: 466 + Math.cos(2.4 + PI + (i - 1) * 0.95) * 2.3, cabelo: ['careca', 'curto', 'moicano'][i], corCabelo: '#1b1612', camisa: ['#6b6258', '#7a5a34', '#4f6a74'][i], calca: '#1c1a18', pele: ['#8d5a3a', '#d9a77c', '#f0c9a0'][i], rival: true, time: 'bandido' })); P.dado.v = v;
      k.ia(() => v.map((h) => h.f).sort((p, q) => p.life.pos.distanceTo(k.ch.position) - q.life.pos.distanceTo(k.ch.position))[0], { comboMax: 8, heavyChance: 0.5 }); v.forEach((h) => h.ia(k.f, { aggression: 0.02, comboMax: 1, reaction: 1.5, dodgeChance: 0, parryChance: 0 })); },
    camera(P, cam, t, r) { const c = P.dado.Kai.ch.position; let g = P.dado.g ?? 2.2, foge = 0.2; for (const b of P.dado.v) { const p = b.ch.position, dx = p.x - c.x, dz = p.z - c.z; let d = g - Math.atan2(dx, dz); d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 0.95 && Math.hypot(dx, dz) > 0.5) foge += Math.sign(d || 1) * (0.95 - Math.abs(d)) * 5; } P.dado.vg = (P.dado.vg ?? 0) + (Math.max(-3, Math.min(3, foge)) - (P.dado.vg ?? 0)) * 0.12; g = P.dado.g = g + P.dado.vg / 60; /* a câmera foge de quem fica na frente */ P.dado.m = P.dado.m ? P.dado.m.lerp(c, 0.12) : c.clone(); const m = P.dado.m; seg(P, m); P.olhar(V(m.x + Math.sin(g) * 5.2, m.y + 1.5, m.z + Math.cos(g) * 5.2), V(m.x, m.y + 1.15, m.z), 42); } },
  { id: 'b5', ini: 31.2, dur: 2.4, textos: [{ t: 0.15, d: 2.1, txt: 'Domine os elementos', tam: 50, fi: 0.3, fo: 0.3 }], hora: 18.4, aquece: 1.1, look: { exposure: 0.62, bloomStrength: 0.12, contrast: 1.16 },
    prep(P) { her(P, 'Kai', -5, 372, { ang: 0 }); raio(P, P.dado.Kai, 'fogo-projetil-3', V(-17, 10, 396), { tam: 0.8 }); }, quadro(P, dt, t) { if (t > 0.3 && !P.dado.s) { P.dado.s = 1; P.solta(P.dado.Kai, 'fogo-projetil-3'); } },
    camera(P, cam, t, r) { const c = P.dado.Kai.ch.position; seg(P, c); P.olhar(V(c.x + 4.6, c.y + 0.7, c.z - 8 + r), V(c.x - 3.6, c.y + 5, c.z + 14), 58); } },
  { id: 'b6', ini: 33.6, dur: 2.4, hora: 15.5, aquece: 1.6, vento: 3, nublado: 1, tremor: 0.4, look: { exposure: 0.7, contrast: 1.18, warmth: 0.05 },
    prep(P) { her(P, 'Noa', -5, 366, { ang: 0 }); raio(P, P.dado.Noa, 'wtornado', V(-5, 1, 400)); },
    camera(P, cam, t, r) { const c = P.dado.Noa.ch.position; seg(P, V(c.x, c.y, c.z + 12)); P.olhar(V(c.x - 2.4, c.y + 0.9, c.z - 5.5 - r * 0.5), V(c.x + 0.6, c.y + 7.5, c.z + 20), 56); } },
  { id: 'b7', ini: 36, dur: 2.4, hora: 19.2, aquece: 0.75, look: { bloomStrength: 0.35 }, tremor: 0.4,
    prep(P) { her(P, 'Zed', -5, 384, { ang: 0 }); raio(P, P.dado.Zed, 'cp_poder_2', V(-5, 15, 416)); }, quadro(P, dt, t) { if (t > 2.6 && !P.dado.s) { P.dado.s = 1; P.solta(P.dado.Zed, 'cp_poder_2'); } },
    camera(P, cam, t, r) { const c = P.dado.Zed.ch.position; seg(P, V(c.x, c.y, c.z + 12)); P.olhar(V(c.x + 3.2, c.y + 0.8, c.z - 6 + r * 0.6), V(c.x - 0.5, c.y + 9, c.z + 24), 58); } },
  { id: 'b8', ini: 38.4, dur: 2.4, hora: 21, aquece: 0.7, nublado: 1, look: { bloomStrength: 0.35, exposure: 0.85 },
    prep(P) { her(P, 'Lyra', -5, 392, { ang: PI }); }, comeca(P) { raio(P, P.dado.Lyra, 'lstrike', V(-5, 1, 374)); },
    camera(P, cam, t, r) { const c = P.dado.Lyra.ch.position; seg(P, V(c.x, c.y, c.z - 8)); P.olhar(V(c.x + 2.6, c.y + 0.7, c.z + 4.6), V(c.x - 1.5, c.y + 4.4, c.z - 14), 54); } },
  { id: 'b9', ini: 40.8, dur: 4.8, hora: 19.4, aquece: 0.4, vento: 2, look: { exposure: 0.8, bloomStrength: 0.22, contrast: 1.16 },
    prep(P) { her(P, 'Ravi', -5, 396, { ang: PI, arma: 'sword' }); }, comeca(P) { P.g.powerUp.start(P.dado.Ravi.ch, { element: 'lightning' }); },
    camera(P, cam, t, r) { const c = P.dado.Ravi.ch.position, k = r / 4.8; seg(P, c); const g = PI + 0.55 - k * 0.9, d = mix(7.5, 4.6, k); P.olhar(V(c.x + Math.sin(g) * d, c.y + mix(0.35, 0.7, k), c.z + Math.cos(g) * d), V(c.x, c.y + mix(2.0, 1.5, k), c.z), 44); } },
  // ================= 3. o Colosso =================
  { id: 'c1', ini: 45.6, dur: 4.8, textos: [{ t: 0.7, d: 3.6, txt: 'Lute ao lado de outros jogadores', tam: 48, fi: 0.4, fo: 0.4 }], hora: 18.75, aquece: 0.8, vento: 1.6, nublado: 0.45, fade: [0.5, 0], look: { exposure: 1.3, warmth: 0.45, bloomStrength: 0.45 },
    prep(P) { colosso(P, 27); time5(P); P.alvos = () => []; }, quadro(P, dt, t) { if (t > 1.5 && !P.dado.r) { P.dado.r = 1; P.dado.boss.force('roar'); } },
    camera(P, cam, t, r) { const k = sm(0, 5, r); seg(P, chao(P, ARENA.x, ARENA.z + 8)); P.olhar(chao(P, ARENA.x + mix(1.5, -1.5, k), ARENA.z - mix(7, 10.5, k), mix(0.5, 1.5, k)), chao(P, ARENA.x, ARENA.z + 27, mix(3.5, 7.2, k)), mix(50, 56, k)); } },
  { id: 'c2', ini: 50.4, dur: 2.4, hora: 18.75, aquece: 0.7, nublado: 0.45, look: { exposure: 1.3, warmth: 0.45 },
    prep(P) { colosso(P, 42); time5(P); P.alvos = () => [P.dado.Zed]; P.dado.boss.st.mode = 'move'; for (const h of P.herois) h.ir(h.ch.position.x + (h.nome === 'Zed' ? 14 : 0), ARENA.z + 60); },
    camera(P, cam, t, r) { const c = P.dado.Kai.ch.position; seg(P, c); P.olhar(V(c.x + mix(2.6, -1.4, r / 2.4), c.y + 0.55, c.z - 5.2), V(c.x, c.y + 3.6, c.z + 12), 58); } },
  { id: 'c3', ini: 52.8, dur: 2.4, hora: 18.8, aquece: 0.8, nublado: 0.45, vel: (r) => (r > 1.0 && r < 1.5 ? 0.4 : 1), look: { exposure: 1.3, bloomStrength: 0.45 },
    prep(P) { colosso(P, 14); time5(P); }, comeca(P) { P.dado.boss.force('slam'); }, quadro(P, dt, t) { if (t > 0.72 && !P.dado.e) { P.dado.e = 1; P.herois.forEach((h, i) => h.f.dodge(i % 2 ? 1 : -1, -0.6)); } },
    camera(P, cam, t, r) { seg(P, chao(P, ARENA.x, ARENA.z + 5)); P.olhar(chao(P, ARENA.x - 13 + r, ARENA.z - 5, 1.3), chao(P, ARENA.x + 1, ARENA.z + 9, 5.4), 58); } },
  { id: 'c4', ini: 55.2, dur: 2.4, textos: [{ t: 0.15, d: 2.1, txt: 'Desafie gigantes', tam: 50, fi: 0.3, fo: 0.3 }], hora: 18.85, aquece: 0.9, nublado: 0.45, look: { exposure: 1.3, bloomStrength: 0.45 },
    prep(P) { colosso(P, 14); time5(P); P.alvos = () => [P.dado.Ravi]; const h = P.dado.Ravi; h.ch.position.set(ARENA.x + 1, P.chao(ARENA.x, ARENA.z) + 9, ARENA.z + 4.5); voar(h); h.f.target = P.dado.boss.life; h.f.dmgMul = 6; },
    quadro(P, dt, t) { const h = P.dado.Ravi; h.yaw = PI; h.sin.forward = h.ch.position.z < P.dado.boss.st.pos.z - 4.5 ? 0.6 : 0; if (h.f.state === 'free' || h.f.u > 0.5) h.f.light(); },
    camera(P, cam, t, r) { const c = P.dado.Ravi.ch.position; seg(P, chao(P, ARENA.x, ARENA.z + 5)); P.olhar(V(c.x + mix(4.4, 3.2, r / 2.4), c.y + 0.6, c.z - mix(3.2, 4.6, r / 2.4)), V(c.x - 0.6, c.y + 0.6, c.z + 3.2), 56, { rol: -0.1 }); } },
  { id: 'c5', ini: 57.6, dur: 2.4, hora: 19.9, aquece: 1.35, nublado: 0.45, look: { exposure: 1.3, bloomStrength: 0.22 },
    prep(P) { const b = colosso(P, 26); b.st.enraged = true; time5(P); P.alvos = () => [P.dado.Noa]; b.force('beam'); P.dado.Noa.ir(ARENA.x + 40, ARENA.z - 4); },
    camera(P, cam, t, r) { const c = P.dado.Noa.ch.position; seg(P, c); P.olhar(V(c.x + 3.6, c.y + 0.8, c.z - 5), V(c.x - 3.4, c.y + 4.4, c.z + 14), 60); } },
  { id: 'c6', ini: 60, dur: 2.4, hora: 18.95, aquece: 0.5, nublado: 0.5, look: { bloomStrength: 0.26, exposure: 0.85 },
    prep(P) { colosso(P, 25); time5(P); P.alvos = () => []; },
    comeca(P) { const D = P.dado, a = peito(P); raio(P, D.Kai, 'fogo-projetil-3', a); raio(P, D.Lyra, 'lspear', a); raio(P, D.Noa, 'windpalm', a); raio(P, D.Zed, 'cp_poder_2', a); raio(P, D.Ravi, 'fireball', a); },
    quadro(P, dt, t) { if (t > 0.8 && !P.dado.s) { P.dado.s = 1; P.solta(P.dado.Kai, 'fogo-projetil-3'); P.solta(P.dado.Lyra, 'lspear'); P.solta(P.dado.Zed, 'cp_poder_2'); P.solta(P.dado.Noa, 'windpalm'); P.solta(P.dado.Ravi, 'fireball'); } },
    camera(P, cam, t, r) { seg(P, chao(P, ARENA.x, ARENA.z + 5)); P.olhar(chao(P, ARENA.x + mix(9, 7, r / 2.4), ARENA.z - 8, 1.4), chao(P, ARENA.x - 1, ARENA.z + 14, 5), 56); } },
  { id: 'c7', ini: 62.4, dur: 4.8, hora: 19, aquece: 0.5, nublado: 0.5, vel: () => 0.8, fade: [0, 0.8], branco: 0.7, look: { exposure: 1.3, bloomStrength: 0.45, warmth: 0.5 },
    prep(P) { colosso(P, 25); time5(P); P.alvos = () => []; }, comeca(P) { P.g.health.kill ? P.g.health.kill(P.dado.boss.life) : P.g.health.damage(P.dado.boss.life, 1e9); },
    camera(P, cam, t, r) { const k = r / 4.8; seg(P, chao(P, ARENA.x, ARENA.z + 5)); P.olhar(chao(P, ARENA.x + mix(4, 1, k), ARENA.z - mix(6, 9, k), mix(0.6, 1.1, k)), chao(P, ARENA.x, ARENA.z + 22, mix(5.6, 4.4, k)), 52); } },
  { id: 'd', ini: 67.2, dur: 6, semJogo: true, fade: [0, 0.6],
    pinta(x, r) { const k = sm(0, 1.2, r), W = 1920, cy = 540; const g = x.createRadialGradient(W / 2, cy, 0, W / 2, cy, 900); g.addColorStop(0, `rgba(120,52,14,${0.55 * k})`); g.addColorStop(0.5, `rgba(48,18,8,${0.4 * k})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W, 1080);
      x.save(); x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 130; i++) { const a = Math.sin(i * 12.9898) * 43758.5453, u = a - Math.floor(a), b = Math.sin(i * 78.233) * 12543.123, v = b - Math.floor(b), t = (r * (0.05 + v * 0.09) + u) % 1, px = (v * 1.3 - 0.15) * W + Math.sin(r * 0.8 + i) * 30, py = 960 - t * 860, s = 1.2 + u * 2.6, al = Math.sin(t * Math.PI) * 0.8 * k; const q = x.createRadialGradient(px, py, 0, px, py, s * 4); q.addColorStop(0, `rgba(255,190,90,${al})`); q.addColorStop(0.3, `rgba(255,110,30,${al * 0.5})`); q.addColorStop(1, 'rgba(255,60,0,0)'); x.fillStyle = q; x.fillRect(px - s * 4, py - s * 4, s * 8, s * 8); } x.restore(); },
    tela(x, r) { const a = sm(0, 0.35, r), z = 1 + 0.18 * (1 - sm(0, 0.4, r)) + r * 0.006, s = Math.min(1, (6 - r) / 0.6), l = sm(0.5, 1.5, r) * 520; texto('MMORPG', { y: 0.46, tam: 210, esp: 34, a: a * s, zoom: z, peso: 'bold', cor: ouro(x), brilho: 'rgba(255,150,40,.6)' }); x.save(); x.globalAlpha = s; const g = x.createLinearGradient(960 - l, 0, 960 + l, 0); g.addColorStop(0, 'rgba(255,190,90,0)'); g.addColorStop(0.5, 'rgba(255,215,140,.95)'); g.addColorStop(1, 'rgba(255,190,90,0)'); x.fillStyle = g; x.fillRect(960 - l, 622, l * 2, 2); x.restore(); texto('O MUNDO DOS ELEMENTOS', { y: 0.625, tam: 42, esp: 20, a: sm(1.0, 1.9, r) * s }); if (r < 0.5) { x.fillStyle = `rgba(255,240,215,${(1 - r / 0.5) ** 2 * 0.85})`; x.fillRect(0, 138, 1920, 804); } } },
  // ================= 4. o que vem aí =================
  { id: 'e1', lagos: 0.12, ini: 73.2, dur: 4.8, hora: 23, aquece: 2.2, vento: 2.6, nublado: 0.35, fade: [1.2, 0.5], look: { warmth: 0, vignette: 0.6, exposure: 1.35 },
    prep(P) { TOPO(P, ['Noa', 'Kai', 'Lyra', 'Zed']); const s = (P.dado.sol = disco(P, 420, '#ff2a08', 0.55)); s.position.set(400, 20, -1150); },
    quadro(P, dt, t) { P.dado.sol.material.opacity = sm(1.2, 4.6, t) * (0.85 + 0.15 * Math.sin(t * 7)); },
    camera(P, cam, t, r) { const c = P.dado.Kai.ch.position, k = r / 4.8; seg(P, c); P.olhar(V(c.x + mix(2.2, 1.6, k), c.y + 1.7, c.z + mix(5.2, 4.1, k)), V(c.x + 0.9, c.y + 0.9, c.z - 20), 42, { perto: 0.5 }); } },
  { id: 'e2', ini: 78, dur: 7.2, hora: 0.5, aquece: 1.5, vento: 1.5, nublado: 0.9, fade: [1.0, 0.1], look: { warmth: 0.2, vignette: 0.7, contrast: 1.18, bloomStrength: 0.5, exposure: 0.8 },
    prep(P) { const x = -70, z = 150, a = -PI / 2; P.dado.k = sombra(P, x, z, a); P.dado.sol = disco(P, 17, '#ff3208', 1.5); P.dado.sol.rotation.y = a; P.dado.cb = V(x, 3, z); },
    quadro(P, dt, t) { const K = P.dado.k; K.olho = sm(4.75, 5.05, t); K.vel = t < 4.2 ? 1.35 : 0; K.passo(dt); K.ch.model.head.getWorldPosition(P.dado.cb); },
    camera(P, cam, t, r) { const D = P.dado, c = D.k.ch.position, h = D.cb, k = sm(0, 5.4, r), alto = h.y - c.y + 0.5; P.foco.copy(c); const de = chao(P, c.x - mix(17, 4.6, k), c.z + mix(1.2, 0.2, k), mix(0.8, alto * 0.72, k)); P.olhar(de, V(c.x, mix(c.y + alto * 0.62, h.y - 0.1, k), c.z), 32); D.sol.position.set(c.x + 40, mix(c.y + 8, h.y + 6, k), c.z - mix(0.5, 0, k)); } },
  { id: 'e3', ini: 85.2, dur: 6, semJogo: true, textos: [{ t: 0.7, d: 2.5, txt: 'Ele está vindo.', tam: 58, y: 0.5, esp: 10, cor: '#ff6a3c', brilho: 'rgba(255,40,0,.7)', fi: 0.9, fo: 0.5 }, { t: 3.5, d: 2.5, txt: 'EM BREVE', tam: 64, y: 0.5, esp: 26, fi: 0.5, fo: 0.8 }] },
];
