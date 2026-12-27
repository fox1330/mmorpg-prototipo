import * as THREE from 'three';
import { cameraClear } from '../collision.js';
import { lampLights } from '../village.js';
import { propParts } from '../look/props.js';
import { PITS } from './relief.js';
import { LIFTS, lifts, liftNear, liftGo, liftDoor } from './lifts.js';

// ---------------------------------------------------------------------------
// Dentro dos prédios (navegador): câmera que não atravessa parede, luz dos ambientes e elevador.
//   const interiors = createInteriors({ mapObjects, colliders, tpc, player, keybinds?, go })
//   interiors.update(dt)   antes da câmera      interiors.light(dt)  depois de setVillageNight
//   interiors.zone         ambiente em que o jogador está (ou null)     interiors.riding  no elevador
//   go(liftId, andar)      multiplayer: manda o pedido ao servidor
// Um ambiente é todo objeto do mapa chamado "Piso..." com acabamento de interior (editor → Mapa): basta
// pôr um piso desses para a câmera e a luz funcionarem ali.
// Luz: as 5 luzes dos lampiões da vila (nunca muda a quantidade de luzes: isso travaria o jogo) vêm para o
// ambiente enquanto o jogador está dentro. Paredes e móveis têm luz própria no shader.
// ---------------------------------------------------------------------------
const G = 0.5; // chão da cidade
// salas do Centro de Treino (src/world/dojo.js): brancas, teto alto, câmera um pouco mais longe
const HIGH = { Subsolo: 5, 'Centro de Treino': 4.4, 'Sala de Impacto': 5.2, 'Sala de Pressão': 5.2, 'Sala dos Extremos': 5.2, 'Câmara do Núcleo': 5.2, 'Sala de Combate': 5.2 };
const TINTS = { 'Centro de Treino': '#eef4ff', 'Sala de Impacto': '#f4f7ff', 'Sala de Pressão': '#f1efff', 'Sala dos Extremos': '#fff6ee', 'Câmara do Núcleo': '#fffaf0', 'Sala de Combate': '#fff8ee', 'Neon 88': '#e07aff', 'Mercado 24h': '#dff2ff', 'Bar Lua Baixa': '#ffb468', Subsolo: '#e4eeff' }; // cor da luz por pasta
const css = document.createElement('style');
css.textContent = `
  #lift { position: fixed; left: 50%; top: 50%; transform: translate(-50%,-50%); z-index: 30; display: none; min-width: 300px; max-height: 76vh; overflow: auto; padding: 16px 16px 12px; border-radius: 14px; color: #f3ead8;
    font: 500 14px "Segoe UI", system-ui, sans-serif; background: linear-gradient(180deg, rgba(38,29,21,.96), rgba(20,16,13,.96)); border: 1px solid rgba(216,170,96,.5); box-shadow: 0 18px 50px rgba(0,0,0,.55); }
  #lift h4 { margin: 0 0 10px; font: 600 15px Georgia, serif; letter-spacing: .14em; color: #e8c98a; text-align: center; }
  #lift button { display: flex; width: 100%; gap: 12px; align-items: center; padding: 8px 10px; margin: 0 0 6px; cursor: pointer; color: inherit; font: inherit; text-align: left; border-radius: 10px; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.05); }
  #lift button:hover { background: rgba(232,201,138,.18); border-color: rgba(232,201,138,.6); } #lift button.on { opacity: .5; cursor: default; }
  #lift b { flex: none; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; color: #ffe2a8; border: 1px solid #c9a25a; background: rgba(0,0,0,.35); } #lift small { display: block; opacity: .7; }
  #lift p { margin: 6px 0 0; text-align: center; font-size: 12px; opacity: .6; }
  #liftfade { position: fixed; inset: 0; z-index: 29; background: #0b0908; opacity: 0; pointer-events: none; transition: opacity .28s; display: grid; place-items: center; color: #ffce86; font: 600 54px Georgia, serif; letter-spacing: .1em; }`;
document.head.appendChild(css);

const CAVE_SKY = new THREE.Color('#d6dcec'), CAVE_GROUND = new THREE.Color('#6d6676');
export function createInteriors({ caves = null, hemi = null, sun = null, day = () => 1, mapObjects, colliders, tpc, player, go = null, busy = () => false }) {
  const settings = { camera: true, maxDist: 3.6, lights: 24, whiteHemi: 1.9 };
  // ---------- ambientes ----------
  let zones = [], ver = -1, from = null, zone = null, k = 0;
  function scan() {
    from = mapObjects.data; zones = [];
    for (const o of from.objects) if (/^(Piso|Cabine: piso)/.test(o.name) && o.look.startsWith('int-')) {
      const name = o.folder.split('/').pop(), big = name === 'Recepção', out = o.name === 'Piso da varanda', y = G + o.y + o.h;
      zones.push({ id: o.id, name, out, x0: o.x - o.w / 2, x1: o.x + o.w / 2, z0: o.z - o.d / 2, z1: o.z + o.d / 2, y, h: big ? 5.4 : HIGH[name] ?? 3.2, area: o.w * o.d, maxDist: big ? 4.6 : HIGH[name] || out ? 4.4 : settings.maxDist });
    }
    // cabines dos elevadores postos no editor (as da torre são pisos "Cabine: piso")
    for (const l of LIFTS) if (l.cabin) for (const f of l.floors) if (f.door) zones.push({ id: l.id, name: 'Elevador', out: false, x0: l.x - 1.3, x1: l.x + 1.3, z0: l.z - 1.3, z1: l.z + 1.3, y: f.y, h: 2.7, area: 6.8, maxDist: 3.2 });
    ver = lifts.version;
    zones.sort((a, b) => a.area - b.area); // o menor primeiro (cabine dentro do corredor)
  }
  const inZone = (z, p, pad = 0) => p.x > z.x0 - pad && p.x < z.x1 + pad && p.z > z.z0 - pad && p.z < z.z1 + pad && p.y > z.y - 0.6 && p.y < z.y + z.h;
  const indoor = { maxDist: 3.6, clear: (a, b) => (zone?.cave ? Math.min(cameraClear(colliders, a, b), caves.clear(a, b)) : cameraClear(colliders, a, b)) };

  // ---------- luz ----------
  const home = lampLights.map((l) => ({ p: l.position.clone(), c: l.color.clone(), d: l.distance }));
  let lit = null, lk = 0, under = 0;
  function light(dt) {
    const want = zone && !zone.out ? zone : null; if (want && lit && want !== lit && want.id === lit.id) lit = want;
    if (want !== lit) { lk -= dt * 6; if (lk <= 0 || !lit) { lk = 0; const was = lit; lit = want; if (lit?.cave) { /* a posição muda a cada quadro */ } else if (lit) aim(lit); else if (was) lampLights.forEach((l, i) => { l.position.copy(home[i].p); l.color.copy(home[i].c); l.distance = home[i].d; }); } } else lk = Math.min(1, lk + dt * 5);
    // debaixo da terra não chega sol, nem reflexo do céu (a laje e a montanha não tapam a luz sozinhas: a sombra só alcança perto do jogador)
    under = lit ? lk * (lit.cave ? caves.deep(player.position) : lit.y < -1 ? 1 : 0) : 0;
    if (sun) sun.intensity *= 1 - under; caves?.setInside(lit?.cave ? lk : 0);
    if (!lit) return; // na rua: a vila cuida da intensidade
    if (lit.cave) { // caverna: os lampiões vêm para os cristais e luzes mais perto; o céu quase não chega
      const L = caves.lamps(player.position, lit.cave, lampLights.length), S = caves.settings;
      lampLights.forEach((l, i) => { const q = L[i]; if (!q) { l.intensity = 0; return; } l.position.set(q.l.x, q.l.y, q.l.z); l.color.copy(q.l.col); l.distance = 24; l.intensity = S.light * q.k * lk; });
      if (hemi) { hemi.intensity += (S.hemi + S.night * (1 - day()) - hemi.intensity) * lk; hemi.color.lerp(CAVE_SKY, lk); hemi.groundColor.lerp(CAVE_GROUND, lk); } return; // lá dentro não tem hora: de noite a luz espalhada compensa o céu escuro
    }
    // qualidade baixa (sem lampiões): a luz ambiente sobe enquanto está dentro, senão os personagens ficam pretos
    if (hemi && !lampLights[0]?.visible && !mapObjects.dark.has(lit.id)) hemi.intensity = Math.max(hemi.intensity, hemi.intensity + (3.4 - hemi.intensity) * lk);
    if (hemi && lit.name in TINTS && lit.name in HIGH) hemi.intensity += (Math.max(hemi.intensity, settings.whiteHemi) - hemi.intensity) * lk; // salas brancas: luz espalhada, ninguém fica preto no canto
    const on = mapObjects.dark.has(lit.id) ? 0 : settings.lights * lk * (lit.name in TINTS && lit.name in HIGH ? 0.5 : lit.h > 4 ? 1 : 0.3);
    for (const l of lampLights) l.intensity = on;
  }
  function aim(z) {
    const w = z.x1 - z.x0, d = z.z1 - z.z0, long = Math.max(w, d), wide = Math.min(w, d), c = TINTS[z.name] || '#ffd2a0', p = player.position;
    lampLights.forEach((l, i) => { // 4 pelos cantos + 1 no meio; num corredor comprido, em fila
      let a, b; if (wide < 3.5) { a = (i + 0.5) / 5 - 0.5; b = 0; } else { a = i === 4 ? 0 : (i % 2 ? 0.27 : -0.27); b = i === 4 ? 0 : (i < 2 ? 0.25 : -0.25); }
      const u = a * long, v = b * wide; l.position.set((z.x0 + z.x1) / 2 + (w >= d ? u : v), z.y + Math.min(z.h - 0.5, 3.4), (z.z0 + z.z1) / 2 + (w >= d ? v : u)); l.color.set(c); l.distance = Math.max(9, long * 0.7);
    });
  }

  // tampa invisível sobre o subsolo: o chão da cidade não faz sombra para baixo, e o sol entrava nas salas
  for (const p of PITS) {
    const lid = new THREE.Mesh(new THREE.BoxGeometry(p.x1 - p.x0 + 2, 0.2, p.z1 - p.z0 + 2), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    lid.position.set((p.x0 + p.x1) / 2, G - 0.75, (p.z0 + p.z1) / 2); lid.castShadow = true; lid.name = 'tampa-subsolo'; mapObjects.root.parent?.add(lid);
  }
  // ---------- elevador ----------
  const part = propParts('peca-int-folha')[0], N = 480; // portas: até 240 andares no mapa todo
  const leaf = new THREE.InstancedMesh(part.geo, part.mat, N), M = new THREE.Matrix4(), white = new THREE.Color(1, 1, 1); leaf.receiveShadow = true; leaf.frustumCulled = false; leaf.name = 'portas-elevador';
  const gate = new Map(); let doorVer = -1; for (let i = 0; i < N; i++) leaf.setColorAt(i, white); leaf.count = 0; mapObjects.root.add(leaf); let placed = false;
  function doors(dt, at) {
    if (doorVer !== lifts.version) { doorVer = lifts.version; placed = false; if (menu) close(); }
    let i = 0, moved = !placed; for (const l of LIFTS) l.floors.forEach((f, b) => {
      if (!f.door || i + 2 > N) return; const key = l.id + ':' + b;
      const want = at?.lift === l && at.floor === b && !(ride && ride.t < ride.shut) ? 1 : 0, was = gate.get(key) || 0, v = was + Math.sign(want - was) * Math.min(Math.abs(want - was), dt * 1.9); gate.set(key, v); if (v !== was) moved = true;
      const s = v * v * (3 - 2 * v); for (const m of [-1, 1]) { const p = liftDoor(l, f, m * (0.455 + s * 0.88)); M.makeRotationY(l.a); M.setPosition(p.x, p.y, p.z); leaf.setMatrixAt(i++, M); }
    });
    if (moved) { leaf.count = i; leaf.instanceMatrix.needsUpdate = true; placed = true; }
  }
  const box = document.createElement('div'); box.id = 'lift'; document.body.appendChild(box);
  const fade = document.createElement('div'); fade.id = 'liftfade'; document.body.appendChild(fade);
  const tip = document.createElement('div'); tip.className = 'npc-prompt'; tip.style.display = 'none'; tip.innerHTML = '<kbd>E</kbd>Elevador'; document.body.appendChild(tip);
  let near = null, menu = null, ride = null;
  function openMenu(at) {
    menu = at; box.innerHTML = `<h4>${(at.lift.name || "Elevador").replace(/[<>&]/g, "").toUpperCase()}</h4>`; document.pointerLockElement && document.exitPointerLock?.();
    [...at.lift.floors].map((f, i) => [f, i]).reverse().forEach(([f, i]) => { const b = document.createElement('button'); b.innerHTML = `<b>${f.n}</b><span>${f.name}${f.sub ? `<small>${f.sub}</small>` : ''}</span>`; if (i === at.floor) b.className = 'on'; else b.onclick = () => start(i); box.append(b); });
    const p = document.createElement('p'); p.textContent = 'Setas ↑ ↓ e E, ou clique no andar. Esc fecha.'; box.append(p); box.style.display = 'block'; pick = null;
  }
  let pick = null; const close = () => { menu = null; box.style.display = 'none'; };
  function start(i) { if (!menu || i === menu.floor) return; ride = { lift: menu.lift, to: i, t: 0, shut: 1.0, moved: false }; close(); }
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
    if (menu) {
      const L = menu.lift.floors.length;
      if (e.code === 'Escape') { close(); return; }
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); let i = pick ?? menu.floor; do i = (i + (e.code === 'ArrowUp' ? 1 : L - 1)) % L; while (i === menu.floor); pick = i; [...box.querySelectorAll('button')].forEach((b, j) => { b.style.outline = L - 1 - j === i ? '2px solid #e8c98a' : ''; }); return; }
      if ((e.code === 'KeyE' || e.code === 'Enter') && !e.repeat) { if (pick !== null) start(pick); else close(); }
    } else if (e.code === 'KeyE' && !e.repeat && near && !ride && !busy()) openMenu(near);
  }, true);

  // ---------- longe não desenha (móveis e paredes de dentro) ----------
  const FAR = 46;
  function cull(cam) {
    for (const m of mapObjects.interior) { const c = m.userData.center; m.visible = Math.hypot(cam.x - c.x, (cam.y - c.y) * 1.6, cam.z - c.z) < FAR + m.userData.reach; }
    leaf.visible = leaf.count > 0 && LIFTS.some((l) => Math.hypot(cam.x - l.x, cam.z - l.z) < FAR);
  }

  return {
    settings, get zone() { return zone; }, get under() { return under; }, // 0 na rua ... 1 debaixo da terra
    get riding() { return !!ride; }, get menuOpen() { return !!menu; }, get near() { return !!near; }, get zones() { return zones; }, light,
    update(dt, camera) {
      if (from !== mapObjects.data || ver !== lifts.version) scan();
      const p = player.position; zone = zones.find((z) => inZone(z, p)) || caves?.zone(p) || null;
      if (zone && settings.camera) { indoor.maxDist = zone.maxDist; tpc.indoor = indoor; } else tpc.indoor = null;
      near = liftNear(p, ride ? 3.4 : 2.0);
      if (ride) {
        ride.t += dt;
        if (ride.t > 0.6) { fade.style.opacity = 1; fade.textContent = ride.t > 0.9 ? ride.lift.floors[ride.to].n : ''; }
        if (ride.t > 0.95 && !ride.moved) {
          ride.moved = true;
          const to = liftGo(p, ride.lift.id, ride.to);
          if (to) { go?.(ride.lift.id, ride.to); player.velocity.set(0, 0, 0); player.object.position.copy(p); player.facing = to.exit.face; tpc.yaw = player.facing + Math.PI; tpc.pitch = 0.18; tpc.initialized = false; near = liftNear(p, 3.4); }
        }
        if (ride.t > 1.65) { fade.style.opacity = 0; ride = null; }
      }
      if (menu && (!near || near.floor !== menu.floor)) close();
      tip.style.display = near && !menu && !ride && !busy() ? 'block' : 'none';
      doors(dt, near); cull(camera.position);
    },
  };
}
