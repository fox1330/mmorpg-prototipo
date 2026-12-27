import * as THREE from 'three';
import { terrainHeight, terrainHeightFast } from './terrain.js';
import { wind } from './wind.js';

// ---------------------------------------------------------------------------
// Destruição das casas pelo vento + destroços que voam.
//
// Vento efetivo numa casa = vento global + rajada local (lobisomem) naquele ponto.
// Acima do limite, a casa perde "vida"; cada parte tem um estágio (userData.stage)
// e se solta quando a vida cai abaixo dele: chaminé → janelas/porta → telhado →
// vigas → oitões → postes → paredes. A fundação de pedra fica (ruína).
//
// Ao se soltar, a parte some e vira vários destroços (caixas) desenhados com
// InstancedMesh (um por material), simulados na CPU: vento, sustentação,
// gravidade, quique no chão, giro e tempo de vida.
// ---------------------------------------------------------------------------

const POOL_CAP = 3000;
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// opts.debris = false: sem destroços (servidor: só a vida das casas importa).
// Multiplayer no navegador: setRemote(true) → a vida vem do servidor (applyNet), aqui só os pedaços caem.
export function createDestruction(scene, houses, { debris = true } = {}) {
  let remote = false;
  const settings = {
    enabled: true,
    threshold: 2.0,      // vento efetivo a partir do qual as casas sofrem dano
    rate: 0.12,          // velocidade da destruição
    lift: 1.0,           // quanto o vento levanta os destroços
    windPush: 1.0,       // quanto o vento arrasta os destroços
    life: 25,            // segundos até o destroço sumir
    destroyed: 0,        // (só leitura) casas totalmente destruídas
    debris: 0,           // (só leitura) destroços ativos
  };

  // ---------- Pools de destroços (1 InstancedMesh por material) ----------
  const pools = new Map();
  function pool(material) {
    let p = pools.get(material);
    if (p) return p;
    const mesh = new THREE.InstancedMesh(unitBox, material, POOL_CAP);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    for (let i = 0; i < POOL_CAP; i++) mesh.setMatrixAt(i, ZERO);
    scene.add(mesh);
    p = { mesh, items: new Array(POOL_CAP).fill(null), next: 0 };
    pools.set(material, p);
    return p;
  }

  function spawn(material, pos, quat, scale, vel) {
    const p = pool(material);
    const i = p.next;
    p.next = (p.next + 1) % POOL_CAP; // cheio? recicla o mais antigo
    const size = Math.cbrt(Math.max(scale.x * scale.y * scale.z, 1e-4));
    p.items[i] = {
      pos: pos.clone(), quat: quat.clone(), scale: scale.clone(), vel: vel.clone(),
      ang: new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8),
      age: 0,
      drag: 1.4 / Math.sqrt(size + 0.15),        // peças pequenas são levadas mais fácil
      liftK: (0.5 + Math.random()) / (0.6 + size), // e sobem mais
      half: Math.min(scale.x, scale.y, scale.z) * 0.5 + 0.02,
    };
    p.mesh.count = Math.max(p.mesh.count, i + 1);
    p.mesh.visible = true;
  }

  // Vento (velocidade em m/s) num ponto, e a "força" efetiva
  function windAt(x, z, out) {
    const s = wind.current;
    const dir = wind.uniforms.uWindDir.value;
    out.x = dir.x * s * 6 * settings.windPush;
    out.z = dir.y * s * 6 * settings.windPush;
    const u = wind.uniforms;
    const gx = x - u.uGustPos.value.x, gz = z - u.uGustPos.value.z;
    const d = Math.hypot(gx, gz);
    const f = u.uGustStrength.value * (1 - THREE.MathUtils.smoothstep(d, 0, u.uGustRadius.value * 1.4));
    if (f > 0 && d > 1e-3) {
      const nx = gx / d, nz = gz / d;
      out.x += (nx * 0.8 - nz * 0.9) * f * 6 * settings.windPush;
      out.z += (nz * 0.8 + nx * 0.9) * f * 6 * settings.windPush;
    }
    return s + f + wind.blastAt(x, z, out) * settings.windPush;
  }

  // ---------- Fragmentação ----------
  // Gera peças { local: Vector3, rot: Quaternion, size: Vector3 } no espaço local do mesh
  function fragments(meshObj) {
    const ud = meshObj.userData;
    const out = [];
    const add = (x, y, z, sx, sy, sz, rot) => out.push({ local: new THREE.Vector3(x, y, z), rot: rot || new THREE.Quaternion(), size: new THREE.Vector3(sx, sy, sz) });
    const geo = meshObj.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const bs = bb.getSize(new THREE.Vector3());
    const bc = bb.getCenter(new THREE.Vector3());

    if (ud.frag === 'shell') {
      // Paredes: placas nas 4 faces
      const [w, h, d] = ud.size;
      const t = 0.22, cell = 0.95;
      const nx = Math.max(1, Math.round(w / cell)), ny = Math.max(1, Math.round(h / cell)), nz = Math.max(1, Math.round(d / cell));
      const cw = w / nx, ch = h / ny, cd = d / nz;
      for (let j = 0; j < ny; j++) {
        const y = -h / 2 + ch * (j + 0.5);
        for (let i = 0; i < nx; i++) for (const s of [-1, 1]) add(-w / 2 + cw * (i + 0.5), y, s * (d / 2 - t / 2), cw * 0.96, ch * 0.96, t);
        for (let k = 0; k < nz; k++) for (const s of [-1, 1]) add(s * (w / 2 - t / 2), y, -d / 2 + cd * (k + 0.5), t, ch * 0.96, cd * 0.96);
      }
    } else if (ud.frag === 'roof') {
      // Telhado: telhas nas duas águas. prism = [largura (z), altura, comprimento (x)]
      const [W, H, L] = ud.prism;
      const half = W / 2, slope = Math.hypot(half, H);
      const nu = Math.max(1, Math.round(slope / 0.9)), nxl = Math.max(1, Math.round(L / 1.0));
      for (const s of [-1, 1]) {
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), s * Math.atan2(H, half));
        for (let k = 0; k < nu; k++) {
          const u = (k + 0.5) / nu;
          for (let i = 0; i < nxl; i++) {
            add(-L / 2 + (L / nxl) * (i + 0.5), H * (1 - u), s * u * half, (L / nxl) * 0.95, 0.14, (slope / nu) * 0.95, q);
          }
        }
      }
    } else if (ud.frag === 'gable') {
      // Oitões: tijolos no triângulo de cada ponta
      const [W, H, L] = ud.prism;
      const half = W / 2, c = 0.7;
      for (const s of [-1, 1]) {
        for (let y = c / 2; y < H; y += c) {
          for (let z = -half + c / 2; z < half; z += c) {
            if (y <= H * (1 - Math.abs(z) / half)) add(s * (L / 2 - 0.1), y, z, 0.2, c * 0.95, c * 0.95);
          }
        }
      }
    } else if (ud.frag === 'bricks') {
      // Divide ao longo do eixo mais comprido
      const axis = bs.x >= bs.y && bs.x >= bs.z ? 'x' : bs.y >= bs.z ? 'y' : 'z';
      const n = Math.min(8, Math.max(1, Math.round(bs[axis] / 0.55)));
      for (let i = 0; i < n; i++) {
        const p = bc.clone();
        p[axis] = bb.min[axis] + (bs[axis] / n) * (i + 0.5);
        const sz = bs.clone();
        sz[axis] = (bs[axis] / n) * 0.95;
        add(p.x, p.y, p.z, sz.x, sz.y, sz.z);
      }
    } else {
      add(bc.x, bc.y, bc.z, Math.max(bs.x, 0.05), Math.max(bs.y, 0.05), Math.max(bs.z, 0.05));
    }
    return out;
  }

  // Pré-aquecimento: cria já os pools de todos os materiais das casas, cada um com 1 instância
  // invisível (escala 0). Assim os shaders dos destroços (com instancing e sombra) compilam
  // enquanto o mundo carrega, e não no meio do jogo, na primeira casa que quebra (travada grande).
  function prewarm() {
    for (const h of houses) for (const part of h.obj.userData.parts) {
      const meshes = part.userData.frag === "children" ? part.children.filter((c) => c.isMesh) : [part];
      for (const m of meshes) if (m.material) { const p = pool(m.material); p.mesh.count = Math.max(p.mesh.count, 1); }
    }
  }
  if (debris) prewarm();

  const windTmp = { x: 0, z: 0 };
  const hooks = { onBreak: null }; // chamado com (centro, tamanho) quando uma parte se solta
  const _box = new THREE.Box3(), _c = new THREE.Vector3(), _sz = new THREE.Vector3();
  function detach(part) {
    part.userData.detached = true;
    const meshes = part.userData.frag === 'children' ? part.children.filter((c) => c.isMesh) : [part];
    part.updateWorldMatrix(true, true);
    for (const m of meshes) {
      const wq = m.getWorldQuaternion(new THREE.Quaternion());
      const ws = m.getWorldScale(new THREE.Vector3());
      for (const f of fragments(m)) {
        const pos = m.localToWorld(f.local.clone());
        const quat = wq.clone().multiply(f.rot);
        const scale = f.size.multiply(ws);
        windAt(pos.x, pos.z, windTmp);
        const vel = new THREE.Vector3(
          windTmp.x * 0.35 + (Math.random() - 0.5) * 2.5,
          1.5 + Math.random() * 3.5,
          windTmp.z * 0.35 + (Math.random() - 0.5) * 2.5,
        );
        if (debris) spawn(m.material, pos, quat, scale, vel);
      }
    }
    if (hooks.onBreak) {
      _box.setFromObject(part);
      if (!_box.isEmpty()) hooks.onBreak(_box.getCenter(_c), _box.getSize(_sz));
    }
    part.visible = false;
  }

  // ---------- Simulação ----------
  const wv = { x: 0, z: 0 };
  function updateDebris(dt) {
    let alive = 0;
    const liftStart = settings.threshold * 0.8;
    for (const p of pools.values()) {
      let dirty = false, top = 0;
      for (let i = 0; i < p.mesh.count; i++) {
        const it = p.items[i];
        if (!it) continue;
        it.age += dt;
        if (it.age > settings.life) {
          p.items[i] = null;
          p.mesh.setMatrixAt(i, ZERO);
          dirty = true;
          continue;
        }
        alive++; top = i + 1;
        const eff = windAt(it.pos.x, it.pos.z, wv);
        const ground = terrainHeightFast(it.pos.x, it.pos.z) + it.half;
        const onGround = it.pos.y <= ground + 0.02;

        // arrasto em direção à velocidade do vento (no chão, só se o vento vencer o atrito)
        const canMove = !onGround || eff > liftStart * 0.75;
        if (canMove) {
          const k = 1 - Math.exp(-it.drag * dt);
          it.vel.x += (wv.x - it.vel.x) * k;
          it.vel.z += (wv.z - it.vel.z) * k;
        }
        // sustentação (vento forte levanta), mais fraca quanto mais alto
        if (eff > liftStart) {
          const height = it.pos.y - ground;
          it.vel.y += (eff - liftStart) * 7 * settings.lift * it.liftK * dt * Math.max(0, 1 - height / 30);
        }
        it.vel.y -= 9.8 * dt;
        it.pos.addScaledVector(it.vel, dt);

        if (it.pos.y < ground) {
          it.pos.y = ground;
          if (it.vel.y < 0) it.vel.y *= -0.25;
          const fr = canMove ? 0.9 : 0.55;
          it.vel.x *= fr; it.vel.z *= fr;
          it.ang.multiplyScalar(canMove ? 0.9 : 0.6);
        }

        // giro: mais rápido com vento forte no ar
        const spin = onGround && !canMove ? 0.2 : 1 + eff * 0.5;
        _e.set(it.ang.x * dt * spin, it.ang.y * dt * spin, it.ang.z * dt * spin);
        _q2.setFromEuler(_e);
        it.quat.multiply(_q2).normalize();

        // some encolhendo no fim da vida
        const fade = Math.min(1, (settings.life - it.age) / 1.5);
        _s.copy(it.scale).multiplyScalar(Math.max(fade, 0.001));
        _m.compose(it.pos, it.quat, _s);
        p.mesh.setMatrixAt(i, _m);
        dirty = true;
      }
      // só sobe para a placa (e percorre) até o último pedaço vivo; 1 instância invisível mantém o shader pronto
      if (dirty) {
        const a = p.mesh.instanceMatrix;
        a.clearUpdateRanges(); a.addUpdateRange(0, p.mesh.count * 16); a.needsUpdate = true;
        p.mesh.count = Math.max(1, top);
        if (!top) p.next = 0;
      }
      p.mesh.visible = top > 0; // sem pedaços: nem entra no desenho (o shader já ficou pronto no carregamento)
    }
    settings.debris = alive;
  }

  function update(dt) {
    let destroyed = 0;
    for (const h of houses) {
      if (settings.enabled && !remote && h.health > 0) {
        const eff = windAt(h.x, h.z, windTmp);
        if (eff > settings.threshold) {
          h.health = Math.max(0, h.health - ((eff - settings.threshold) * settings.rate * dt) / h.resistance);
          for (const part of h.obj.userData.parts) {
            if (!part.userData.detached && part.userData.stage >= h.health) detach(part);
          }
        }
      }
      if (h.health <= 0.15) destroyed++;
    }
    settings.destroyed = destroyed;
    if (debris) updateDebris(dt);
  }

  // ---------- rede ----------
  function breakParts(h) {
    for (const part of h.obj.userData.parts) {
      if (!part.userData.detached && part.userData.stage >= h.health) detach(part);
    }
  }
  const netState = () => houses.map((h) => Math.round(h.health * 1000) / 1000);
  function applyNet(list) {
    if (!Array.isArray(list) || list.length !== houses.length) return;
    let rebuilt = false;
    houses.forEach((h, i) => {
      const v = +list[i];
      if (!(v >= 0)) return;
      if (v > h.health + 0.05) rebuilt = true; // reconstruída no servidor
      h.health = v;
    });
    if (rebuilt) rebuildVisual();
    for (const h of houses) breakParts(h);
  }
  function rebuildVisual() {
    for (const h of houses) for (const part of h.obj.userData.parts) { part.userData.detached = false; part.visible = true; }
    clearDebris();
  }

  function rebuild() {
    if (remote) { hooks.onRebuild?.(); return; } // multiplayer: pede ao servidor
    for (const h of houses) {
      h.health = 1;
      for (const part of h.obj.userData.parts) {
        part.userData.detached = false;
        part.visible = true;
      }
    }
    clearDebris();
  }

  function clearDebris() {
    for (const p of pools.values()) {
      p.items.fill(null);
      for (let i = 0; i < p.mesh.count; i++) p.mesh.setMatrixAt(i, ZERO);
      p.mesh.instanceMatrix.needsUpdate = true;
      p.mesh.count = 1; // mantém 1 instância invisível: o shader continua pronto
      p.next = 0;
    }
  }

  // Dano direto (poderes/explosões): tira vida das casas no raio, com queda pela distância.
  // Devolve os centros das casas atingidas (para pegar fogo).
  function damageAt(x, z, radius, amount, { dir = null, coneCos = -2, minR = 0, y = null, sphere = false, vTol = Infinity } = {}) {
    const hits = [];
    for (const h of houses) {
      const dx = h.x - x, dz = h.z - z;
      // casa ocupa do chão até ~6 m: distância vertical até a faixa da casa
      const hy = terrainHeight(h.x, h.z);
      const dy = y === null ? 0 : Math.max(0, y - (hy + 6), hy - y);
      if (dy > vTol) continue;
      const d = sphere ? Math.hypot(Math.hypot(dx, dz), dy) : Math.hypot(dx, dz);
      if (d > radius + 3 || d < minR - 3 || h.health <= 0) continue;
      if (dir && coneCos > -1.5 && d > 3 && (dx * dir.x + dz * dir.z) / d < coneCos - 0.1) continue;
      const f = 1 - THREE.MathUtils.clamp((d - 3) / radius, 0, 1);
      if (!remote) { h.health = Math.max(0, h.health - (amount * f) / h.resistance); breakParts(h); }
      hits.push(new THREE.Vector3(h.x, terrainHeight(h.x, h.z) + 1.5, h.z));
    }
    return hits;
  }

  return { settings, update, rebuild, clearDebris, hooks, damageAt, netState, applyNet,
    setRemote(v) { remote = !!v; }, get remote() { return remote; } };
}
