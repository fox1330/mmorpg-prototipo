import * as THREE from 'three';
import { Player } from '../player.js';
import { finishAllRigs } from '../anim/gait.js';
import { createForms } from '../forms/index.js';
import { recolorKheigar } from '../bosses/kheigar-view.js';
import { createRig, RIG_TUNE } from '../bosses/kh/rig.js';
import { KH_CLIPS } from '../bosses/kh/clips.js';
import { createWeaponHolder } from '../combat/weapons.js';
import '../bosses/kh/moves.js';

// ---------------------------------------------------------------------------
// Laboratório das animações do Kheigar (abrir /src/dev/kheigar.html): toca cada golpe e corrida num chão liso.
//   lab.strip('khClawR', { dur, n, view: 'side'|'front'|'q'|'back', from, to })   tira de quadros de um golpe
//   lab.run(velocidade m/s, { n, view, dir })                                      tira de um ciclo andando/correndo
//   lab.play([['khClawR', .7, avanço], ...], { speed })                            ao vivo, em laço
//   lab.slip(velocidade)                                                          mede quanto os pés escorregam (cm)
// ---------------------------------------------------------------------------
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
R.setSize(innerWidth, innerHeight); R.setPixelRatio(1); R.shadowMap.enabled = true; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.25; document.body.append(R.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9aa3ad);
const sun = new THREE.DirectionalLight(0xfff1dc, 3.4); sun.position.set(4, 9, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
scene.add(sun, sun.target, new THREE.HemisphereLight(0xdfeaff, 0x8a7a66, 2.2));
const gm = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 1 })); gm.receiveShadow = true; scene.add(gm);
const grid = new THREE.GridHelper(400, 400, 0x55524d, 0x77746e); grid.position.y = 0.01; scene.add(grid);
const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 300);

const forms = createForms({ headless: false });
let ch, rig, hold, tgt = { x: 0, y: 0, z: 8 };
function reset(weapon = 'fists') {
  if (ch) scene.remove(ch.object);
  ch = new Player([], { position: { x: 0, z: 0 } }); ch.position.y = 0; scene.add(ch.object); ch.sizeMul = 1.35;
  forms.set(ch, 'tiger', { quiet: true }); recolorKheigar(ch);
  hold = createWeaponHolder(ch.model, { start: weapon, owned: ['fists', 'khblade'] });
  rig = createRig(ch, { target: () => tgt, ground: () => 0 });
}
const DT = 1 / 60;
function step(vx, vz, dt = DT) { // um quadro do jogo: corpo comum + camada dele
  rig.restore(); ch.velocity.set(vx, ch.velocity.y, vz); ch.position.x += vx * dt; ch.position.z += vz * dt;
  ch.object.position.copy(ch.position); ch.object.rotation.y = ch.facing; ch.animate(dt); ch.applyAction(dt); forms.update(dt); finishAllRigs(); rig.update(dt);
}
function look(view, at) {
  const D = 13.5, dirs = { side: [1, 0.12, 0], left: [-1, 0.12, 0], front: [0.12, 0.12, 1], back: [0, 0.2, -1], q: [0.75, 0.22, 0.7], qb: [0.7, 0.25, -0.7] }, d = new THREE.Vector3(...dirs[view]).normalize();
  cam.position.set(at.x + d.x * D, 1.5 + d.y * D, at.z + d.z * D); cam.lookAt(at.x, 1.5, at.z); sun.position.set(at.x + 4, 9, at.z + 6); sun.target.position.set(at.x, 0, at.z);
}
function cell(i, cols, rows, view, at) {
  const w = innerWidth / cols, h = innerHeight / rows, c = i % cols, r = Math.floor(i / cols);
  R.setScissorTest(true); R.setViewport(c * w, innerHeight - (r + 1) * h, w, h); R.setScissor(c * w, innerHeight - (r + 1) * h, w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); look(view, at); R.render(scene, cam);
}
const act = (name, dur, extra = {}) => { ch.action = { t: 0, dur, clip: name, pose() {}, blendIn: 0.05, blendOut: 0.1, ...extra }; };
let live = null;
const lab = {
  get ch() { return ch; }, get rig() { return rig; }, tune: RIG_TUNE, clips: Object.keys(KH_CLIPS), reset, step, cell, act, scene, cam, R,
  strip(name, { dur = 0.8, n = 10, cols = 5, view = 'side', from = 0, to = 1, lunge = 0, lat = [0.4, 0.6], weapon = 'fists', pre = 0.6, y = null, tail = 0, prev = null, row = 0, rows = Math.ceil(n / cols), clear = true } = {}) {
    live = null; reset(weapon); for (let t = 0; t < pre; t += DT) step(0, 0);
    if (prev) { act(prev[0], prev[1]); for (let t = 0; t < prev[1] * 0.75; t += DT) step(0, 0); }
    act(name, dur); const T0 = from * dur, T1 = to * dur + tail; let t = 0, k = 0; if (clear) { R.setScissorTest(false); R.clear(); }
    while (k < n) { const u = t / dur; if (t >= T0 + (T1 - T0) * k / (n - 1) - 1e-6) cell(row * cols + k++, cols, rows, view, ch.position); if (y) { ch.position.y = y(u); ch.grounded = ch.position.y < 0.01; } step(0, u > lat[0] && u < lat[1] ? lunge : 0); t += DT; if (t > T1 + 1) break; }
    return name;
  },
  sheet(list, n = 8) { list.forEach(([name, o = {}], i) => lab.strip(name, { ...o, n, cols: n, row: i, rows: list.length, clear: !i })); }, // uma linha por golpe
  run(speed, { n = 10, cols = 5, view = 'side', dir = 0, warm = 2, weapon = 'fists', cycles = 1 } = {}) {
    live = null; reset(weapon); const vx = Math.sin(dir) * speed, vz = Math.cos(dir) * speed; tgt = { x: vx * 20, y: 0, z: vz * 20 + 40 };
    for (let t = 0; t < warm; t += DT) step(vx * Math.min(1, t * 2), vz * Math.min(1, t * 2));
    const F = rig.state.feet.f || 1, T = cycles / F; R.setScissorTest(false); R.clear();
    for (let k = 0; k < n; k++) { cell(k, cols, Math.ceil(n / cols), view, ch.position); const m = Math.max(1, Math.round(T / n / (DT / 4))); for (let j = 0; j < m; j++) step(vx, vz, T / n / m); }
    tgt = { x: 0, y: 0, z: 8 }; return { f: +F.toFixed(2), duty: +rig.state.feet.duty.toFixed(2), quad: +rig.state.quad.toFixed(2), run: +rig.state.run.toFixed(2) };
  },
  slip(speed, dir = 0) { // quanto a sola anda enquanto deveria estar parada
    reset(); const vx = Math.sin(dir) * speed, vz = Math.cos(dir) * speed; let worst = 0, last = {}; const p = new THREE.Vector3();
    for (let t = 0; t < 4; t += DT) { step(vx, vz); ch.object.updateMatrixWorld(true); for (const s of ['L', 'R']) { const L = rig.limbs[s]; rig.joints['ankle' + s].getWorldPosition(p); const u = L.sw ? null : [p.x, p.z, L.pitch]; if (t > 2 && u && last[s] && Math.abs(u[2]) < 0.05 && Math.abs(last[s][2]) < 0.05) worst = Math.max(worst, Math.hypot(u[0] - last[s][0], u[1] - last[s][1])); last[s] = u; } }
    return +(worst * 100).toFixed(2);
  },
  play(list, { speed = 0, view = 'q', weapon = 'fists', dir = 0, k = 1 } = {}) { reset(weapon); live = { list, speed, view, dir, k, i: 0 }; },
};
addEventListener('resize', () => R.setSize(innerWidth, innerHeight));
let prevT = performance.now();
R.setAnimationLoop((now) => {
  const dt = Math.min(0.033, (now - prevT) / 1000); prevT = now; if (!live) return;
  if (!ch.action && live.list?.length) { const [n, d] = live.list[live.i++ % live.list.length]; if (n) act(n, d); else live.wait = d; }
  step(Math.sin(live.dir) * live.speed, Math.cos(live.dir) * live.speed, dt * live.k); if (live.speed) tgt = { x: ch.position.x, y: 0, z: ch.position.z + 9 };
  R.setScissorTest(false); R.setViewport(0, 0, innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); look(live.view, ch.position); R.render(scene, cam);
});
const ui = document.getElementById('ui'), btn = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; ui.append(b); };
for (const [t, v] of [['parado', 0], ['espreita', 3], ['anda', 5], ['corre', 8], ['galopa', 14]]) btn(t, () => lab.play([], { speed: v, view: 'side' }));
for (const c of lab.clips.filter((x) => x.startsWith('kh'))) btn(c.slice(2), () => lab.play([[c, 0.9]], { weapon: /Sl|SpinS|Thrust|Draw/.test(c) ? 'khblade' : 'fists' }));
reset(); window.lab = lab; if (!/nolive/.test(location.search)) lab.play([], {});
