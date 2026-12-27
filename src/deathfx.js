import * as THREE from 'three';
import { RAMPS } from './powers/particles.js';

// ---------------------------------------------------------------------------
// Efeitos de morte (usados pelo sistema de vida):
//   dust(e)  → o corpo vira poeira na hora (partículas da cor de cada peça do modelo)
//   burn(e)  → carbonizado: escurece com brasas por dentro, pega fogo e esfarela em cinzas
//   fall(e)  → cai morto; o corpo fica no chão e depois se desfaz
//   revive(e)→ restaura materiais, visibilidade e rotação
// As partículas nascem SOBRE a superfície dos triângulos do modelo, então a nuvem
// de poeira tem a forma do corpo que acabou de sumir.
// ---------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const CHAR = new THREE.Color(0x14110f);
const ASH = [new THREE.Color(0.35, 0.32, 0.3), new THREE.Color(0.22, 0.2, 0.19), new THREE.Color(0.12, 0.11, 0.1)];

export function createDeathFX({ fx, health }) {
  const settings = {
    particles: 1,      // quantidade de poeira (x)
    dustLife: 2.2,     // duração da nuvem (s)
    charTime: 1.4,     // tempo carbonizado antes de esfarelar (s)
    spread: 1,         // quanto a poeira se espalha (x)
  };
  const ramps = new Map(); // cor → rampa (reaproveita, o sistema de partículas tem limite de rampas)
  function rampFor(c) {
    const key = ((c.r * 15) | 0) * 256 + ((c.g * 15) | 0) * 16 + ((c.b * 15) | 0);
    let r = ramps.get(key);
    if (!r) {
      if (ramps.size > 120) return ASH;
      const g = new THREE.Color(0.32, 0.3, 0.28);
      r = [c.clone().multiplyScalar(0.85), c.clone().lerp(g, 0.55).multiplyScalar(0.7), g.clone().multiplyScalar(0.45)];
      ramps.set(key, r);
    }
    return r;
  }

  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), p = new THREE.Vector3();
  // pontos aleatórios na superfície do modelo, com a cor de cada peça
  function sample(root, total, cb) {
    root.updateMatrixWorld(true);
    const meshes = [];
    let tris = 0;
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
      const g = o.geometry, n = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      if (n < 1) return;
      meshes.push({ o, n }); tris += n;
    });
    if (!tris) return;
    for (const { o, n } of meshes) {
      const k = Math.max(3, Math.round(total * Math.sqrt(n / tris)));
      const pos = o.geometry.attributes.position, idx = o.geometry.index;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const col = mat?.color ? mat.color.clone() : new THREE.Color(0.5, 0.45, 0.4);
      if (mat?.map) col.multiplyScalar(0.55); // texturizado: cor média aproximada
      for (let i = 0; i < k; i++) {
        const t = (Math.random() * n) | 0;
        const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        va.fromBufferAttribute(pos, i0); vb.fromBufferAttribute(pos, i1); vc.fromBufferAttribute(pos, i2);
        let u = Math.random(), v = Math.random();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        p.copy(va).addScaledVector(vb.sub(va), u).addScaledVector(vc.sub(va), v).applyMatrix4(o.matrixWorld);
        cb(p, col);
      }
    }
  }

  const center = new THREE.Vector3();
  function disintegrate(e, { ash = false, burst = 1, element = null } = {}) {
    const root = e.getRoot();
    if (!root || !root.visible) return;
    const N = Math.round((e.kind === 'werewolf' ? 900 : e.kind === 'animal' ? 450 : 380) * settings.particles * fx.settings.quality);
    center.set(e.pos.x, e.pos.y + e.height * 0.5, e.pos.z);
    const S = settings.spread;
    sample(root, N, (q, col) => {
      const out = q.clone().sub(center);
      const d = Math.max(0.2, out.length());
      out.divideScalar(d);
      const life = settings.dustLife * rnd(0.6, 1.2);
      fx.smoke.emit({
        pos: q,
        vel: new THREE.Vector3(out.x * rnd(0.3, 2.2) * burst * S + rnd(-0.4, 0.4), rnd(-0.2, 1.4) * S + (ash ? -0.6 : 0.4), out.z * rnd(0.3, 2.2) * burst * S + rnd(-0.4, 0.4)),
        life, size: [rnd(0.09, 0.16), rnd(0.25, 0.5)], ramp: ash ? ASH : rampFor(col), alpha: 0.95, drag: 1.2,
        buoyancy: ash ? -1.2 : 0.25, turbulence: 2.5,
      });
    });
    // nuvem fina em volta + brilho do elemento
    for (let i = 0; i < 14 * fx.settings.quality; i++) {
      fx.smoke.emit({ pos: center.clone().add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(-e.height * 0.4, e.height * 0.4), rnd(-0.4, 0.4))),
        vel: new THREE.Vector3(rnd(-1, 1), rnd(0.2, 1.2), rnd(-1, 1)), life: rnd(1.5, 3), size: [0.6, 2.2], ramp: RAMPS.smoke, alpha: 0.35, drag: 1, buoyancy: 0.4, turbulence: 1 });
    }
    if (element === 'shock') fx.sparkBurst(center, Math.round(40 * fx.settings.quality), 6, 0.5);
    else if (element === 'wind') for (let i = 0; i < 40 * fx.settings.quality; i++) {
      fx.sparks.emit({ pos: center.clone().add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(-e.height * 0.45, e.height * 0.45), rnd(-0.4, 0.4))),
        vel: new THREE.Vector3(rnd(-6, 6), rnd(0, 4), rnd(-6, 6)), life: rnd(0.2, 0.5), size: [0.08, 0.02], ramp: RAMPS.wind, drag: 2 });
    }
    else if (element) for (let i = 0; i < 30 * fx.settings.quality; i++) {
      fx.embers.emit({ pos: center.clone().add(new THREE.Vector3(rnd(-0.4, 0.4), rnd(-e.height * 0.45, e.height * 0.45), rnd(-0.4, 0.4))),
        vel: new THREE.Vector3(rnd(-2, 2), rnd(0.5, 3.5), rnd(-2, 2)), life: rnd(0.6, 1.6), size: [0.06, 0.02], ramp: RAMPS.ember, drag: 1.5, buoyancy: 1.5, turbulence: 2 });
    }
    root.visible = false;
  }

  // materiais trocados por cópias (para escurecer só este corpo)
  function charMaterials(e) {
    const root = e.getRoot();
    if (!root || e._mats) return;
    e._mats = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const orig = o.material;
      const list = Array.isArray(orig) ? orig : [orig];
      const copies = list.map((m) => {
        const c = m.clone();
        c.userData.from = m.color ? m.color.clone() : null;
        c.userData.face = !!m.map && m.transparent; // rosto pintado: some enquanto o corpo vira carvão
        return c;
      });
      o.material = Array.isArray(orig) ? copies : copies[0];
      e._mats.push({ o, orig, copies });
    });
  }
  function restoreMaterials(e) {
    if (!e._mats) return;
    for (const { o, orig, copies } of e._mats) { o.material = orig; copies.forEach((c) => c.dispose()); }
    e._mats = null;
  }

  const active = []; // { e, type, t }
  const ACT = { dust: 0, burn: 1, fall: 2 };

  return {
    settings,
    dust(e, element) {
      disintegrate(e, { burst: 1.3, element });
      fx.flash(center, 1.2, element === 'shock' ? new THREE.Color(0.6, 0.8, 1.6) : element === 'wind' ? new THREE.Color(1.0, 1.6, 1.5) : new THREE.Color(1.4, 0.6, 0.2), 0.12);
    },
    burn(e, element) {
      charMaterials(e);
      if (element === 'shock') fx.shock(e.pos, { duration: settings.charTime, radius: 0.35 * (e.height / 1.8), height: e.height, offY: 0.1 });
      fx.burn(e.pos, { duration: settings.charTime + 0.6, radius: 0.35 * (e.height / 1.8) + (e.kind === 'animal' ? 0.3 : 0), height: e.height, offY: 0.1, rate: 1.2 });
      active.push({ e, type: ACT.burn, t: 0, element });
    },
    fall(e, knock) {
      const root = e.getRoot();
      if (!e.ownFall && root) {
        const side = Math.random() < 0.5 ? -1 : 1;
        active.push({ e, type: ACT.fall, t: 0, side, rz0: root.rotation.z, rx0: root.rotation.x });
      } else active.push({ e, type: ACT.fall, t: 0, own: true });
    },
    revive(e) {
      for (let i = active.length - 1; i >= 0; i--) if (active[i].e === e) active.splice(i, 1);
      restoreMaterials(e);
      const root = e.getRoot();
      if (root) { root.visible = true; root.rotation.x = 0; root.rotation.z = 0; }
    },
    update(dt) {
      for (let i = active.length - 1; i >= 0; i--) {
        const a = active[i], e = a.e;
        a.t += dt;
        if (e.alive) { active.splice(i, 1); continue; }
        if (a.type === ACT.burn) {
          // escurece até carvão com brasas pulsando por dentro
          const k = Math.min(1, a.t / (settings.charTime * 0.45));
          const glow = (1 - Math.min(1, a.t / settings.charTime)) * (0.6 + 0.4 * Math.sin(a.t * 23));
          for (const { copies } of e._mats || []) for (const m of copies) {
            if (m.color && m.userData.from) m.color.copy(m.userData.from).lerp(CHAR, k);
            if (m.userData.face) m.opacity = 1 - k;
            const sh = a.element === 'shock';
            if (m.emissive) m.emissive.setRGB((sh ? 0.05 : 0.2) * glow * k, (sh ? 0.09 : 0.045) * glow * k, (sh ? 0.25 : 0.005) * glow * k);
            if (m.roughness !== undefined) m.roughness = 1;
          }
          if (a.t >= settings.charTime) {
            disintegrate(e, { ash: true, burst: 0.4, element: a.element || 'fire' });
            active.splice(i, 1);
          }
        } else if (a.type === ACT.fall) {
          const root = e.getRoot();
          if (!a.own && root) {
            const k = THREE.MathUtils.smoothstep(a.t, 0, 0.7);
            root.rotation.z = a.rz0 + (Math.PI / 2 - 0.05) * a.side * k;
          }
          if (e.kind !== 'player' && a.t > health.settings.corpseTime) { disintegrate(e, { ash: true, burst: 0.25 }); active.splice(i, 1); }
        }
      }
    },
  };
}
