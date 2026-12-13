import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Raios elétricos (relâmpagos, arcos, lanças) desenhados como fitas viradas para
// a câmera. O traçado é gerado por deslocamento de ponto médio (zigue-zague
// natural) e é refeito várias vezes por segundo para o raio "tremer".
//
//   const b = bolts.add(from, to, { width, color, dur, branches, jag, follow });
//   follow: { from: Vector3vivo, to: Vector3vivo } faz as pontas seguirem algo
// ---------------------------------------------------------------------------

const rnd = (a, b) => a + Math.random() * (b - a);

function gradientTexture() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grd.addColorStop(0.5, 'rgba(255,255,255,1)');
  grd.addColorStop(0.65, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Zigue-zague entre a e b. Devolve lista de Vector3.
function jagged(a, b, jag, maxSeg = 0.6) {
  const len = a.distanceTo(b);
  let pts = [a.clone(), b.clone()];
  let amp = len * jag;
  const dir = b.clone().sub(a).normalize();
  // dois vetores perpendiculares ao raio
  const up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const s1 = new THREE.Vector3().crossVectors(dir, up).normalize();
  const s2 = new THREE.Vector3().crossVectors(dir, s1).normalize();
  while (pts.length < 257 && len / (pts.length - 1) > maxSeg) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const m = pts[i - 1].clone().add(pts[i]).multiplyScalar(0.5);
      m.addScaledVector(s1, rnd(-amp, amp)).addScaledVector(s2, rnd(-amp, amp));
      next.push(m, pts[i]);
    }
    pts = next;
    amp *= 0.55;
  }
  return pts;
}

export function createBolts(scene) {
  const tex = gradientTexture();
  const list = [];
  const camPos = new THREE.Vector3();
  const _seg = new THREE.Vector3(), _to = new THREE.Vector3(), _side = new THREE.Vector3();

  function makeMesh(maxPts, color, opacity) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(maxPts * 2 * 3);
    const uv = new Float32Array(maxPts * 2 * 2);
    const idx = [];
    for (let i = 0; i < maxPts - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    for (let i = 0; i < maxPts; i++) { uv[i * 4] = 0; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = 0; uv[i * 4 + 3] = 1; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color, transparent: true, opacity, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = 7;
    scene.add(m);
    return m;
  }

  // Constrói o caminho completo (tronco + galhos) como lista de "fios"
  function build(b) {
    const a = b.follow?.from ? b.follow.from : b.from;
    const z = b.follow?.to ? b.follow.to : b.to;
    const main = jagged(a, z, b.jag, b.seg);
    const strands = [{ pts: main, w: 1 }];
    for (let i = 0; i < b.branches; i++) {
      const k = Math.floor(rnd(0.15, 0.8) * (main.length - 1));
      const start = main[k];
      const rest = main[main.length - 1].clone().sub(start);
      const blen = rest.length() * rnd(0.2, 0.45);
      const d = rest.normalize().add(new THREE.Vector3(rnd(-1, 1), rnd(-0.6, 0.6), rnd(-1, 1)).multiplyScalar(0.9)).normalize();
      strands.push({ pts: jagged(start, start.clone().addScaledVector(d, blen), b.jag * 1.2, b.seg), w: 0.55 });
    }
    b.strands = strands;
  }

  function write(mesh, strands, width) {
    const pos = mesh.geometry.attributes.position.array;
    const max = pos.length / 6;
    let n = 0;
    const put = (p, w) => {
      if (n >= max) return;
      pos[n * 6] = p.x + _side.x * w; pos[n * 6 + 1] = p.y + _side.y * w; pos[n * 6 + 2] = p.z + _side.z * w;
      pos[n * 6 + 3] = p.x - _side.x * w; pos[n * 6 + 4] = p.y - _side.y * w; pos[n * 6 + 5] = p.z - _side.z * w;
      n++;
    };
    // cada fio começa e termina com largura 0: a ligação entre fios fica invisível
    for (const s of strands) {
      const P = s.pts;
      put(P[0], 0);
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        _seg.subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize();
        _to.subVectors(camPos, p).normalize();
        _side.crossVectors(_seg, _to).normalize();
        const taper = Math.max(0.15, Math.min(1, (i + 1) / 3, (P.length - i) / 3));
        put(p, width * s.w * taper);
      }
      put(P[P.length - 1], 0);
    }
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.setDrawRange(0, Math.max(0, (n - 1) * 6));
  }

  function add(from, to, { width = 0.18, color = new THREE.Color(1.2, 1.7, 3.2), glow = 4.5, dur = 0.25, branches = 2,
    jag = 0.14, seg = 0.5, follow = null, rejag = 0.05, flicker = true, fadeIn = 0 } = {}) {
    const maxPts = 260 * (branches + 1);
    const b = {
      from: from.clone(), to: to.clone(), width, color, dur, branches, jag, seg, follow, rejag, flicker, fadeIn,
      t: 0, acc: 0, done: false,
      core: makeMesh(maxPts, color.clone(), 1),
      glow: makeMesh(maxPts, color.clone().multiplyScalar(0.35), 0.6),
      glowW: width * glow,
    };
    build(b);
    list.push(b);
    return b;
  }

  function kill(b) {
    for (const m of [b.core, b.glow]) { scene.remove(m); m.geometry.dispose(); } // material não é descartado: o shader fica pronto na GPU (descartar = recompilar no próximo poder = travada)
    b.done = true;
  }

  function update(dt, camera) {
    camPos.copy(camera.position);
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      b.t += dt;
      if (b.t >= b.dur) { kill(b); list.splice(i, 1); continue; }
      b.acc += dt;
      if (b.acc >= b.rejag) { b.acc = 0; build(b); }
      const k = b.t / b.dur;
      let o = (1 - k * k) * (b.fadeIn > 0 ? Math.min(1, b.t / b.fadeIn) : 1);
      if (b.flicker) o *= Math.random() < 0.15 ? 0.25 : 0.75 + Math.random() * 0.25;
      b.core.material.opacity = o;
      b.glow.material.opacity = o * 0.55;
      write(b.core, b.strands, b.width);
      write(b.glow, b.strands, b.glowW);
    }
  }

  return { add, update, list };
}
