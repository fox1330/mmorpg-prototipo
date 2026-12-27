// ---------------------------------------------------------------------------
// Redemoinhos que arrastam partículas (ex.: Tornado). Qualquer sistema de partículas
// chama vortexField.apply(...) para cada partícula; quem cria o redemoinho só mantém
// os números atualizados.
//
//   const v = vortexField.add({ x, y, z, radius, height, spin, pull, lift })
//   v.x = ...; v.spin = ...      ← atualizar todo quadro
//   vortexField.remove(v)
//
// Dentro do raio a partícula é levada para uma espiral: gira em volta (spin, m/s),
// é puxada para o centro (pull, m/s) e sobe (lift, m/s), mais forte perto do centro.
// Gira no mesmo sentido da grama (wind.js: tangente = (-n.z, n.x)).
// ---------------------------------------------------------------------------
// Ralos (buraco negro): vortexField.addSink({ x, y, z, radius, pull, eat }) puxam os destroços do mapa
// para o centro e engolem quem chega a eat metros. Redemoinhos com .debris > 0 também carregam destroços.
const _p = new Float64Array(3), _v = new Float64Array(3);
export const vortexField = {
  list: [],
  sinks: [],
  addSink(v) { const o = { x: 0, y: 0, z: 0, radius: 10, pull: 10, eat: 1, ...v }; this.sinks.push(o); return o; },
  removeSink(o) { const i = this.sinks.indexOf(o); if (i >= 0) this.sinks.splice(i, 1); },
  add(v) {
    const o = { x: 0, y: 0, z: 0, radius: 10, height: 40, spin: 8, pull: 3, lift: 3, grip: 3, ...v };
    this.list.push(o);
    return o;
  },
  remove(o) {
    const i = this.list.indexOf(o);
    if (i >= 0) this.list.splice(i, 1);
  },
  // muda a velocidade (vel: array, j: índice x) de uma partícula na posição (px, py, pz)
  apply(px, py, pz, vel, j, dt, weight = 1) { _p[0] = px; _p[1] = py; _p[2] = pz; _v[0] = vel[j]; _v[1] = vel[j + 1]; _v[2] = vel[j + 2]; this._go(_p, _v, 0, 0, dt, weight); vel[j] = _v[0]; vel[j + 1] = _v[1]; vel[j + 2] = _v[2]; },
  // o mesmo, com a posição no vetor (sem criar números na memória: é chamado milhares de vezes por quadro)
  applyAt(pos, vel, j, dt) { this._go(pos, vel, j, j, dt, 1); },
  _go(pos, vel, i, j, dt, weight) {
    const L = this.list, px = pos[i], py = pos[i + 1], pz = pos[i + 2];
    for (let q = 0; q < L.length; q++) {
      const o = L[q];
      const dx = px - o.x, dz = pz - o.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > o.radius * o.radius) continue;
      const dy = py - o.y;
      if (dy < -3 || dy > o.height) continue;
      const d = Math.sqrt(d2) || 0.001;
      const nx = dx / d, nz = dz / d;
      const f = 1 - d / o.radius;                       // 1 no centro, 0 na borda
      const up = 1 - Math.max(0, dy) / o.height;        // perde força lá no alto
      const sp = o.spin * (0.3 + 0.7 * f) * up;
      const pl = o.pull * f * (0.6 + 0.9 * f) * (d > o.radius * 0.08 ? 1 : -0.5) * up; // perto = puxa mais // bem no meio não junta tudo num ponto
      const tx = -nz * sp - nx * pl, tz = nx * sp - nz * pl, ty = o.lift * f * up;
      const k = (1 - Math.exp(-dt * o.grip * (0.3 + f))) * weight;
      vel[j] += (tx - vel[j]) * k;
      vel[j + 2] += (tz - vel[j + 2]) * k;
      vel[j + 1] += (ty - vel[j + 1]) * k * 0.6;
    }
  },
};
