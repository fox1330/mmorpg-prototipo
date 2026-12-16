import * as THREE from 'three';
import { ALL_POWERS } from '../all.js';

// ---------------------------------------------------------------------------
// kind 'game': o poder ORIGINAL do jogo, rodando dentro do Criador de poder. Como é o mesmo código
// (o mesmo cast), sai idêntico. Por cima dele dá para mudar:
//   def.game      as configurações do poder (as mesmas do painel dev)
//   def.shaders   { nome do material: { vert, frag, uniforms } }  (nomes em shader-lib.js)
//   def.tint      matiz, saturação e brilho de todas as cores; paint: pinta com uma cor só (serve para o que é branco)
//   camadas, emissores, sons e eventos (power.js cuida; aqui só avisa o que aconteceu)
// baseOf(id) → poder do jogo (uma cópia só para ler) · gameSettings(def) → configurações finais
// ---------------------------------------------------------------------------
const bases = new Map();
export function baseOf(id) {
  if (!bases.size) for (const make of ALL_POWERS) { const p = make(); bases.set(p.id, p); }
  return bases.get(id) || null;
}
export const baseList = () => { baseOf(''); return [...bases.values()]; };

export function gameSettings(def) {
  const b = baseOf(def.base) || baseList()[0];
  const out = { ...b.settings };
  for (const [k, v] of Object.entries(def.game || {})) if (k in out && typeof v === typeof out[k]) out[k] = v;
  return out;
}
// quando o poder "sai" (gatilho Lançou)
export const castDelay = (s) => s.charge ?? s.windup ?? s.delay ?? ((s.raiseTime || 0) + (s.vacuumTime || 0) + (s.formTime || 0) + (s.holdTime || 0));

// ---------- recolorir ----------
const _h = {}, _k = new THREE.Color();
function makeTint(t) {
  const paint = new THREE.Color(t.color);
  const map = (c) => {
    // cores de efeito passam de 1 (brilho): guarda a intensidade fora do HSL
    const out = c.clone(), m = Math.max(out.r, out.g, out.b, 1);
    out.multiplyScalar(1 / m).getHSL(_h);
    out.setHSL((((_h.h + t.hue / 360) % 1) + 1) % 1, Math.min(1, _h.s * t.sat), _h.l);
    if (t.paint > 0) out.lerp(_k.copy(paint).multiplyScalar(0.2126 * out.r + 0.7152 * out.g + 0.0722 * out.b), t.paint);
    return out.multiplyScalar(m * t.bright);
  };
  const ramps = new WeakMap(), pals = new WeakMap();
  const ramp = (r) => { if (!ramps.has(r)) ramps.set(r, r.map(map)); return ramps.get(r); };
  const hexOf = (h) => { const c = map(new THREE.Color(h)); const m = Math.max(c.r, c.g, c.b, 1); return c.multiplyScalar(1 / m); };
  const palette = (E) => {
    if (!pals.has(E)) pals.set(E, Object.fromEntries(Object.entries(E).map(([k, v]) => [k, v?.isColor ? map(v) : typeof v === 'number' && k === 'light' ? hexOf(v).getHex() : typeof v === 'string' && v[0] === '#' ? '#' + hexOf(v).getHexString()
      : Array.isArray(v) ? (v[0]?.isColor ? v.map(map) : Array.isArray(v[0]) ? v.map(ramp) : v) : v])));
    return pals.get(E);
  };
  return { map, ramp, hexOf, palette, t };
}
const tints = new Map(); // matiz|sat|brilho → o mesmo tint (as rampas são reaproveitadas pelas partículas)
const tintOf = (t) => { const k = `${t.hue}|${t.sat}|${t.bright}|${t.color}|${t.paint}`; if (!tints.has(k)) { if (tints.size > 40) tints.clear(); tints.set(k, makeTint(t)); } return tints.get(k); };
const TINT_GLSL = (t) => { // rotação de matiz no shader (cores escritas no código)
  const a = (t.hue * Math.PI) / 180, f = (x) => x.toFixed(5), p = new THREE.Color(t.color);
  return `{ vec3 c_ = gl_FragColor.rgb, k_ = vec3(0.57735); c_ = c_ * ${f(Math.cos(a))} + cross(k_, c_) * ${f(Math.sin(a))} + k_ * dot(k_, c_) * ${f(1 - Math.cos(a))};
    float l_ = dot(c_, vec3(0.2126, 0.7152, 0.0722)); c_ = max(vec3(0.0), mix(vec3(l_), c_, ${f(t.sat)})); gl_FragColor.rgb = mix(c_, vec3(${f(p.r)}, ${f(p.g)}, ${f(p.b)}) * max(l_, 0.0), ${f(t.paint)}) * ${f(t.bright)}; }\n`;
};

// cast(def, ctx, s, hooks) → instância do poder original. hooks: { fire(gatilho, pos), focus(Vector3 vivo) }
export function castGame(def, ctx, s, hooks) {
  const base = baseOf(def.base) || baseList()[0];
  const tint = def.tint.on ? tintOf(def.tint) : null;
  const over = def.shaders || {};
  const vis = !ctx.world.headless;

  function dress(mat) {
    if (!mat) return;
    if (mat.isShaderMaterial) {
      const o = over[mat.name];
      if (o) {
        if (o.vert) mat.vertexShader = o.vert;
        if (o.frag) mat.fragmentShader = o.frag;
        for (const { n, v } of o.uniforms || []) {
          const u = mat.uniforms[n];
          const val = Array.isArray(v) ? (u?.value?.isColor ? new THREE.Color(...v) : new [0, 0, THREE.Vector2, THREE.Vector3, THREE.Vector4][v.length](...v)) : v;
          if (u) u.value = val; else mat.uniforms[n] = { value: val };
        }
      }
      if (tint && !mat.userData.tinted) {
        mat.userData.tinted = true;
        const mark = '#include <tonemapping_fragment>', add = TINT_GLSL(def.tint);
        mat.fragmentShader = mat.fragmentShader.includes(mark) ? mat.fragmentShader.replace(mark, add + mark) : mat.fragmentShader.replace(/}\s*$/, add + '}');
      }
    } else if (tint && mat.color && !mat.userData.tinted) { mat.userData.tinted = true; mat.color.copy(tint.map(mat.color)); }
  }
  let focusMesh = null;
  const scene = !vis ? ctx.scene : {
    add(...list) {
      for (const o of list) {
        if (tint || Object.keys(over).length) o.traverse?.((m) => { for (const mt of [m.material].flat()) dress(mt); });
        if (!focusMesh && o.isObject3D) { focusMesh = o; }
      }
      ctx.scene.add(...list);
    },
    remove: (...list) => ctx.scene.remove(...list),
  };
  // efeitos: acompanha a luz que segue o poder (é o lugar dele) e recolore
  const tintArg = (a) => (a?.isColor ? tint.map(a) : a && typeof a === 'object' && a.color?.isColor ? { ...a, color: tint.map(a.color) } : a);
  const wraps = new Map();
  const fx = new Proxy(ctx.fx, {
    get(t, k) {
      const v = t[k];
      if (!vis && k !== 'light') return v;
      if (wraps.has(k)) return wraps.get(k);
      let w = v;
      if (k === 'light') w = (pos, color, i, d, dur, follow, o) => { if (follow?.isVector3) hooks.focus(follow); return v(pos, tint && vis ? tint.hexOf(color ?? 0xff7a2a) : color, i, d, dur, follow, o); };
      else if (k === 'shell') w = (pos, r, dur, color = new THREE.Color(2.2, 0.8, 0.15), o) => { const x = v(pos, r, dur, tint ? tint.map(color) : color, o); if (over.casca) dress(x?.m?.material); return x; };
      else if (tint) {
        if (typeof v === 'function') {
          const EL = new THREE.Color(1.1, 1.6, 3.4); // cor padrão dos raios (fx.js)
          if (k === 'bolt') w = (a, b, o = {}) => v(a, b, { ...o, color: tint.map(o.color || EL) });
          else if (k === 'arc') w = (a, b, o = {}) => v(a, b, { ...o, color: tint.map(o.color || EL) });
          else if (k === 'screenFlash') w = (a, b, c = '#e8f0ff', d) => v(a, b, '#' + tint.hexOf(c).getHexString(), d);
          else if (k === 'ring') w = (a, b, c, col = new THREE.Color(1.6, 0.6, 0.15)) => v(a, b, c, tint.map(col));
          else if (k === 'flash') w = (a, b, col = new THREE.Color(8, 3.5, 1.2), d) => v(a, b, tint.map(col), d);
          else w = (...args) => v(...args.map(tintArg));
        } else if (v?.emit) w = new Proxy(v, { get: (o, n) => (n === 'emit' ? (p) => o.emit(p.ramp ? { ...p, ramp: tint.ramp(p.ramp) } : p) : typeof o[n] === 'function' ? o[n].bind(o) : o[n]) });
      }
      wraps.set(k, w);
      return w;
    },
  });

  let t = 0, cast = false, hitT = 0, boomed = false;
  const near = (p) => p.y - (ctx.groundAt || hooks.ground)(p.x, p.z) < 1.2;
  const impact = (p) => { if (boomed) return; boomed = true; hooks.fire('impact', p); if (near(p)) hooks.fire('ground', p); };
  const inst = base.cast({
    ...ctx, self: ctx.self, scene, fx,
    explode(pos, o = {}) { const p = pos.clone(); ctx.explode(pos, tint ? { ...o, tint: tint.palette } : o); hooks.at(p); impact(p); },
    hit(o) {
      hooks.at(o.center);
      const on = o.onHit;
      return ctx.hit({ ...o, onKill: (p) => hooks.fire('kill', new THREE.Vector3(p.x, p.y + 1, p.z)), onHit: (p) => { on?.(p); if (hitT <= 0) { hitT = 0.15; hooks.fire('hit', new THREE.Vector3(p.x, p.y + 1, p.z)); } } });
    },
    damage(e, n, o) {
      const r = ctx.damage(e, n, o);
      if (hitT <= 0 && e) { hitT = 0.25; hooks.fire('hit', new THREE.Vector3(e.pos.x, e.pos.y + 1, e.pos.z)); }
      if (r?.killed) hooks.fire('kill', new THREE.Vector3(e.pos.x, e.pos.y + 1, e.pos.z));
      return r;
    },
    net(d) { if (Array.isArray(d?.p)) hooks.at(d.p.length > 2 ? new THREE.Vector3(...d.p) : new THREE.Vector3(d.p[0], hooks.ground(d.p[0], d.p[1]) + 2, d.p[1])); ctx.net(d); },
  }, s);
  if (!inst) return null;
  const delay = castDelay(s);
  return {
    get liveAim() { return inst.liveAim; },
    recast: inst.recast ? () => inst.recast() : null,
    release: inst.release ? () => inst.release() : null,
    onNet: inst.onNet ? (d) => inst.onNet(d) : null,
    castDone: () => cast,
    step(dt) {
      t += dt; hitT -= dt;
      if (!cast && t >= delay) { cast = true; hooks.fire('cast', null); }
      if (focusMesh) {
        const u = focusMesh.material?.uniforms, p = focusMesh.position.lengthSq() > 1e-6 ? focusMesh.position : u?.uBottom?.value || null;
        if (p && p.lengthSq() > 1e-6) hooks.mesh(p); // o tornado fica na origem: o lugar dele vai no shader
      }
      return inst.update(dt);
    },
  };
}
