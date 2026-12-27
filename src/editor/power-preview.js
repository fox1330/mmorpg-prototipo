import * as THREE from 'three';
import { smoothGL } from '../look/smooth-gl.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { el, button } from './form.js';
import { Player } from '../player.js';
import { createHealth } from '../health.js';
import { createFX } from '../powers/fx.js';
import { createExplosions } from '../powers/explosion.js';
import { LensPass } from '../powers/lens.js';
import { makeCustomPower } from '../powers/custom/power.js';
import { powerMesh, powerMaterial, GEO, bodyLine } from '../powers/custom/shader.js';
import { createPlayerSkin } from '../playerdef/skin.js';
import { createCutsceneAudio } from '../cutscene/sound.js';

// ---------------------------------------------------------------------------
// Teste ao vivo do Criador de poder: o poder é lançado de verdade, com a MESMA imagem do jogo
// (distorção → efeitos → bloom → tons), num alvo com vida, resistência e empurrão.
//   const pv = createPowerPreview({ E, getDef, getShader, say })
//   pv.el   pv.show() / pv.hide()   pv.cast()   pv.refreshShader()
// getDef() → poder normalizado para lançar (ou null) · E.playerLooks: usa o modelo do jogador, se houver
// ---------------------------------------------------------------------------
const AIMS = [['target', 'Mira: no alvo'], ['sweep', 'Mira: passeando (teste de seguir)'], ['camera', 'Mira: para onde a câmera olha']];
const TARGET_HP = 1000, ESSENCE = 100;

export function createPowerPreview({ E, getDef, getShader, say }) {
  const canvas = el('canvas', { style: 'width:100%;height:100%;display:block' });
  const wrap = el('div', { style: 'flex:1;position:relative;min-height:0;overflow:hidden' }, canvas);
  const errBox = el('div', { class: 'pw-err', style: 'position:absolute;left:10px;bottom:10px;right:10px;pointer-events:none' });
  const info = el('div', { class: 'ed-sub', style: 'position:absolute;right:10px;top:8px;text-align:right;pointer-events:none;line-height:1.6' });
  wrap.append(el('div', { class: 'ed-sub', style: 'position:absolute;left:10px;top:8px;pointer-events:none;line-height:1.5' },
    'Arraste: girar · Rodinha: zoom · Botão direito: mover', el('br'), 'Esfera = amostra do shader do núcleo · Boneco vermelho = alvo'), info, errBox);

  const test = { repeat: true, dist: 14, every: 1.4, hold: 5, aim: 'target', resist: 0, sound: false };
  const range = (key, min, max, step, title, after = null) => {
    const v = el('b', { style: 'min-width:30px;font-weight:600' }, test[key]);
    return el('label', { class: 'ed-sub', style: 'display:flex;gap:5px;align-items:center;opacity:.9' }, title,
      el('input', { type: 'range', min, max, step, value: test[key], style: 'width:80px', oninput: (e) => { test[key] = +e.target.value; v.textContent = e.target.value; after?.(); } }), v);
  };
  const chk = (key, title) => { const i = el('input', { type: 'checkbox', onchange: () => { test[key] = i.checked; } }); i.checked = test[key]; return el('label', { class: 'ed-sub', style: 'display:flex;gap:4px;align-items:center;opacity:.9' }, i, title); };
  const aimSel = el('select', { onchange: () => { test.aim = aimSel.value; } }, AIMS.map(([v, t]) => el('option', { value: v }, t)));
  const castBtn = button('▶ Lançar (segure)', () => {}, 'pri');
  castBtn.title = 'Poderes seguráveis (orbe, funil, feixe) duram enquanto o botão está apertado.';
  castBtn.addEventListener('pointerdown', (e) => { castBtn.setPointerCapture?.(e.pointerId); cast(true); });
  for (const t of ['pointerup', 'pointercancel']) castBtn.addEventListener(t, () => { if (manual) release(); });
  const bar = el('div', { style: 'display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding:8px 10px;border-top:1px solid rgba(255,255,255,.08);background:#0d1218' },
    castBtn, button('■ Parar', () => { test.repeat = false; repeat.querySelector('input').checked = false; stop(); }),
    button('👁 Visão do jogo', () => gameView()), aimSel);
  const repeat = chk('repeat', 'repetir');
  bar.append(repeat, range('hold', 0.2, 30, 0.2, 'Segurar (s)'), range('dist', 3, 40, 1, 'Alvo (m)', () => placeTarget()), range('resist', 0, 1, 0.05, 'Resistência do alvo'), chk('sound', 'som'));
  const root = el('div', { style: 'flex:1;display:flex;flex-direction:column;min-width:0' }, wrap, bar);

  let renderer = null, composer = null, scene, fxScene, camera, orbit, hemi, sun, raf = 0, visible = false, fx = null, explosions = null, pc = null, skin = null, skinKey = '';
  let target = null, tLife = null, me = null, health = null, orb = null, ctx = null, audio = null, storm = 0, stormWant = 0, shakeK = 0;
  const active = []; // { inst, t, hold }
  let castT = 0, hitFlash = 0, clock = 0, dmgTotal = 0, manual = false, heldNow = false;
  const tVel = new THREE.Vector3(), aimPt = new THREE.Vector3(), rayO = new THREE.Vector3(), rayD = new THREE.Vector3(0, 0, 1), camOff = new THREE.Vector3();

  let gl = null;
  function init() {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false }); gl = smoothGL(renderer, { check: true }); // (os avisos de erro do GLSL próprio continuam)
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // erro no GLSL próprio: mostra embaixo da cena em vez de só no console
    renderer.debug.onShaderError = (gl, program, vs, fsh) => {
      const bad = !gl.getShaderParameter(vs, gl.COMPILE_STATUS) ? vs : fsh, src = gl.getShaderSource(bad) || '';
      const log = (gl.getShaderInfoLog(bad) || gl.getProgramInfoLog(program) || '').trim()
        .replace(/ERROR: \d+:(\d+):/g, (m, n) => { const l = bodyLine(src, +n); const at = src.split('\n')[+n - 1]?.trim(); return l > 0 ? `linha ${l}:` : at ? `em "${at.slice(0, 90)}":` : m; });
      errBox.textContent = `Erro no shader (${bad === vs ? 'vertex' : 'fragment'}):\n` + log.split('\n').slice(0, 6).join('\n');
    };
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x2a3646);
    fxScene = new THREE.Scene(); // como no jogo: efeitos numa cena à parte, desenhados por cima
    camera = new THREE.PerspectiveCamera(55, 1, 0.1, 800);
    hemi = new THREE.HemisphereLight(0xdde8ff, 0x4a4036, 2.2);
    sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.position.set(6, 10, 4);
    scene.add(hemi, sun);
    scene.add(new THREE.Mesh(new THREE.CircleGeometry(90, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3c4c3a, roughness: 1 })));
    const grid = new THREE.GridHelper(120, 120, 0x3d4b58, 0x2b3540);
    grid.position.y = 0.01;
    scene.add(grid);
    // postes: dão noção de tamanho e mostram a distorção
    const post = new THREE.MeshStandardMaterial({ color: 0x8a7a60, roughness: 0.9 });
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3 + (i % 3), 0.35), post); m.position.set(i % 2 ? 11 : -11, m.geometry.parameters.height / 2, 4 + i * 4); scene.add(m); }
    fx = createFX(fxScene, scene);
    explosions = createExplosions(fx, { camera, scene: fxScene });
    audio = createCutsceneAudio({ base: () => E.assetBase || '' });
    pc = new Player([], { collider: false });
    scene.add(pc.object);

    health = createHealth();
    target = new THREE.Group();
    const tMat = new THREE.MeshStandardMaterial({ color: 0xb03a30, roughness: 0.7, emissive: 0x000000 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1, 6, 14), tMat);
    body.position.y = 0.9;
    target.add(body);
    target.userData.mat = tMat;
    scene.add(target);
    tLife = health.register({ kind: 'dummy', name: 'Alvo', maxHp: TARGET_HP, pos: target.position, height: 1.8, radius: 0.4, getRoot: () => target, noDeathFx: true, immortal: () => true,
      knock(x, y, z) { tVel.x += x * 0.6; tVel.z += z * 0.6; tVel.y = Math.max(tVel.y, y * 0.8); }, fling(x, y, z) { tVel.set(x, y, z); } });
    me = { kind: 'player', name: 'Você', alive: true, hp: 100, maxHp: 100, essence: ESSENCE, maxEssence: ESSENCE, pos: pc.position, body: pc, height: 1.8, radius: 0.4, active: () => true };
    health.on('damage', (e, n) => { dmgTotal += n; hitFlash = 0.3; });

    orb = powerMesh(GEO.sphere, getShader());
    orb.position.set(4, 1.6, 0);
    orb.scale.setScalar(0.8);
    fxScene.add(orb);

    // mesma ordem do jogo (graphics.js): cena → lente → efeitos → bloom → tons
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    rt.depthTexture = new THREE.DepthTexture(4, 4);
    rt.depthTexture.type = THREE.UnsignedIntType;
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    const lens = new LensPass(camera); composer.addPass(lens);
    const fxPass = new Pass();
    fxPass.needsSwap = false;
    fxPass.render = (r, w, read) => { const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(read); r.render(fxScene, camera); r.autoClear = ac; };
    composer.addPass(fxPass);
    const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.35, 0.6, 0.85), out = new OutputPass(); composer.addPass(bloom); composer.addPass(out);
    gl.passes([lens.copy.material, lens.warp.material, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial], rt);
    out.material.defines = { SRGB_TRANSFER: '', ACES_FILMIC_TONE_MAPPING: '' }; gl.passes([out.material], null); // (o mesmo que o OutputPass escolheria no 1º desenho)
    out._outputColorSpace = renderer.outputColorSpace; out._toneMapping = renderer.toneMapping;

    orbit = new OrbitControls(camera, canvas);
    orbit.enableDamping = true;
    orbit.target.set(0, 1.6, 7);
    camera.position.set(-15, 5.5, -3);
    orbit.update();
    placeTarget();

    ctx = {
      fx, scene: fxScene, worldScene: scene, camera, viewCamera: camera, player: pc, preview: true, groundAt: () => 0, self: me, groundGrab: null,
      get assetBase() { return E.assetBase || ''; },
      world: { headless: false, mirror: false, colliders: [], targets: () => [target.position], health, playerLife: me, shake: { impulse: (k) => { shakeK = Math.min(1.5, shakeK + k); } }, setStorm: (k) => { stormWant = Math.max(stormWant, k); },
        destruction: { damageAt: () => [] }, grass: null },
      aim: () => aimPt.clone(), aimRay: () => ({ origin: rayO.clone(), dir: rayD.clone() }),
      hit,
      blast: () => null, shake: (k) => { shakeK = Math.min(1.5, shakeK + k * 0.5); },
      damage: (e, n, o) => (e === me ? { killed: false } : health.damage(e, n, o)), net() {},
      drain: (n) => { me.essence = Math.max(0, me.essence - n); return me.essence > 0; },
      power: (id) => (E.powers?.list || []).find((p) => p.id === id) || null,
      sound: (src, o = {}) => { if (test.sound) audio.play(src, { volume: o.volume ?? 1, pitch: o.pitch ?? 1 }); },
      explode: (pos, o) => explosions.explode(pos, o),
      scorch: (x, z, r) => fx.scorch?.(x, z, r * 0.8),
      groundReach: (c, r) => (c.y >= r ? 0 : Math.sqrt(Math.max(0, r * r - Math.max(0, c.y) ** 2))),
      groundFires: (c, r, n, { dir = null, coneDeg = 360, minR = 0, duration = 6 } = {}) => {
        const base = dir ? Math.atan2(dir.x, dir.z) : 0, half = THREE.MathUtils.degToRad(coneDeg / 2);
        for (let i = 0; i < n; i++) {
          const a = dir ? base + (Math.random() * 2 - 1) * half : Math.random() * Math.PI * 2, rr = minR + Math.sqrt(Math.random()) * (r - minR);
          fx.burn(new THREE.Vector3(c.x + Math.sin(a) * rr, 0, c.z + Math.cos(a) * rr), { duration: duration * (0.6 + Math.random() * 0.6), radius: 0.6 + Math.random() * 0.8, height: 1.2, offY: 0, rate: 0.9 });
        }
      },
    };
    new ResizeObserver(resize).observe(wrap);
    resize();
  }
  // golpe em área no alvo (as mesmas contas de powers/index.js → hit)
  function hit({ center: c, radius = 1, minR = 0, reach = null, power = null, force = 10, dir = null, coneDeg = null, sphere = false, edge = 0.3, element = null, status = 'fire', burn = true, burnTime = 4, onHit = null, spare = null }) {
    if (spare?.(tLife)) return 0;
    const p = target.position, dx = p.x - c.x, dz = p.z - c.z, dh = Math.hypot(dx, dz), d = Math.max(0, (sphere ? Math.hypot(dh, p.y + 0.9 - c.y) : dh) - 0.4);
    if (d > radius || d < minR) return 0;
    const nx = dh > 0.01 ? dx / dh : 1, nz = dh > 0.01 ? dz / dh : 0;
    if (dir && coneDeg && dh > 1 && nx * dir.x + nz * dir.z < Math.cos(THREE.MathUtils.degToRad(coneDeg / 2))) return 0;
    const dk = Math.min(1, d / Math.max(0.1, reach || radius)), f = force * (1 - dk * 0.6);
    onHit?.(p);
    const n = (power ?? force * 4) * (1 - (1 - edge) * dk);
    if (n > 0) health.damage(tLife, n, { dk, element });
    hitFlash = 0.35;
    if (force > 0) tLife.knock((dir ? dir.x * 0.6 + nx * 0.4 : nx) * f, 4 + f * 0.45, (dir ? dir.z * 0.6 + nz * 0.4 : nz) * f);
    if (burn && status === 'fire') fx.burn(p, { radius: 0.35, height: 1.5, offY: 0.2, rate: 1, duration: burnTime * 0.6 });
    else if (burn && status === 'shock') fx.shock(p, { radius: 0.35, height: 1.5, offY: 0.2, rate: 1, duration: Math.min(3, burnTime) });
    return 1;
  }
  function placeTarget() { if (!target) return; target.position.set(0, 0, test.dist); tVel.set(0, 0, 0); if (tLife) { tLife.slow = null; tLife.hp = TARGET_HP; } }
  function resize() {
    if (!renderer) return;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function gameView() { camera.position.set(0.8, 2.6, -5.5); orbit.target.set(0, 1.7, 5); orbit.update(); }
  // modelo do jogador (perfil do editor), para ver a animação do poder de verdade
  function syncSkin() {
    const d = E.playerLooks?.def, L = d?.look, key = L?.useModel && L.model ? L.model + '|' + L.animFiles?.join() : '';
    if (key === skinKey) return;
    skinKey = key;
    skin?.dispose(); skin = null;
    if (key) try { skin = createPlayerSkin(pc, d, { base: E.assetBase || '' }); } catch (e) { console.warn('[poder] modelo do jogador', e); }
  }

  function updateAim() {
    const p = pc.position;
    if (test.aim === 'camera') { rayO.copy(camera.position).sub(camOff); camera.getWorldDirection(rayD); }
    else {
      const t = clock;
      if (test.aim === 'sweep') aimPt.set(Math.sin(t * 0.7) * test.dist * 0.6, 2.5 + Math.sin(t * 1.1) * 3, test.dist);
      else aimPt.set(0, 1, test.dist);
      rayO.set(p.x + 0.6, p.y + 2.2, p.z - 4);
      rayD.copy(aimPt).sub(rayO).normalize();
    }
    if (test.aim !== 'target') { // ponto onde a linha da mira encosta no chão (ou longe)
      let d = 4; while (d < 90 && rayO.y + rayD.y * d > 0) d += 0.5;
      aimPt.copy(rayO).addScaledVector(rayD, d);
    }
  }
  function cast(byHand = false) {
    const def = getDef();
    if (!def || !ctx) return;
    if (byHand) { stop(); test.sound && audio.play('synth:magic', { volume: 0 }); }
    try {
      updateAim();
      dmgTotal = 0; me.essence = Math.max(0, ESSENCE); placeTarget();
      const power = makeCustomPower(def);
      me.essence = Math.max(0, me.essence - (power.settings.cost || 0));
      pc.powerTag = { id: def.id, t: 0.6 + (power.settings.castTime || 0), anim: def.anim };
      const inst = power.cast(ctx, power.settings);
      manual = byHand; heldNow = true;
      if (inst) active.push({ inst, t: 0, released: false });
    } catch (e) { say('Erro ao testar o poder: ' + e.message, 'err'); console.error(e); }
    castT = 0;
  }
  function release() { heldNow = false; manual = false; for (const a of active) if (!a.released) { a.released = true; a.inst.release?.(); } }
  // acaba tudo na hora (distorção, vento e luzes não podem sobrar no jogo)
  function stop() {
    release();
    for (let i = 0; i < 900 && active.length; i++) for (let j = active.length - 1; j >= 0; j--) if (!safe(active[j], 0.15)) active.splice(j, 1);
    active.length = 0;
    pc.action = null;
    tLife.held = null;
  }
  const safe = (a, dt) => { try { return a.inst.update(dt); } catch (e) { console.error(e); say('Erro no poder: ' + e.message, 'err'); return false; } };

  function tick(dt) {
    clock += dt;
    syncSkin();
    updateAim();
    pc.velocity.set(0, 0, 0); pc.grounded = true;
    pc.position.set(0, 0, 0);
    if (pc.powerTag && (pc.powerTag.t -= dt) <= 0) pc.powerTag = null;
    pc.animate(dt);
    pc.applyAction(dt);
    pc.position.set(0, 0, 0);
    pc.object.position.set(0, 0, 0);
    pc.object.rotation.y = pc.facing;
    skin?.update(dt);
    tLife.resist = 0; tLife.knockResist = test.resist; // dano cheio na tela; a resistência muda a sucção e o empurrão
    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i];
      a.t += dt;
      if (!a.released && !manual && a.t >= test.hold) { a.released = true; a.inst.release?.(); }
      if (!safe(a, dt)) active.splice(i, 1);
    }
    explosions.update(dt);
    fx.update(dt, camera, renderer);
    // alvo: cai, escorrega e volta para o lugar quando nada acontece
    const p = target.position, slow = tLife.slow;
    if (slow && (slow.t -= dt) <= 0) tLife.slow = null;
    if (!tLife.held) {
      tVel.y -= 22 * dt;
      p.addScaledVector(tVel, dt);
      if (p.y <= 0) { p.y = 0; tVel.y = Math.max(0, tVel.y); const k = Math.exp(-6 * dt); tVel.x *= k; tVel.z *= k; }
      if (!active.length && p.y === 0) { p.x += (0 - p.x) * dt * 2; p.z += (test.dist - p.z) * dt * 2; }
    }
    castT = active.length ? 0 : castT + dt;
    const def = getDef();
    if (test.repeat && def && !active.length && castT > test.every) cast();
    hitFlash = Math.max(0, hitFlash - dt);
    target.userData.mat.emissive.setRGB(hitFlash * 2.5, hitFlash * 1.2, hitFlash * 0.4);
    if (tLife.slow) target.userData.mat.emissive.setRGB(0.2, 0.25, 0.9);
    orb.rotation.y += dt * 0.4;
    orb.visible = !!def && def.kind !== 'game' && def.core;
    storm += (stormWant - storm) * (1 - Math.exp(-dt * 1.2)); stormWant = 0;
    hemi.intensity = 2.2 * (1 - storm * 0.75); sun.intensity = 3 * (1 - storm * 0.9);
    shakeK *= Math.exp(-dt * 6);
    info.textContent = `dano no alvo: ${Math.round(dmgTotal)}${tLife.held ? ' · PRESO' : tLife.slow ? ' · LENTO' : ''}\nessência: ${Math.round(me.essence)}/${ESSENCE}`;
    info.style.whiteSpace = 'pre';
  }
  function frame(dt) {
    tick(dt);
    camera.position.sub(camOff); camOff.set(0, 0, 0);
    orbit.update();
    if (shakeK > 0.01) { camOff.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(shakeK * 0.18); camera.position.add(camOff); }
    camera.updateMatrixWorld();
    const a = gl.ready(scene, camera, composer.readBuffer), b = gl.ready(fxScene, camera, composer.readBuffer);
    if (a && b) composer.render(dt);
  }
  function loop() {
    raf = 0;
    if (!visible) return;
    const now = performance.now(), dt = Math.min(0.05, (now - (loop.last || now)) / 1000);
    loop.last = now;
    try { frame(dt); } catch (e) { console.error(e); }
    raf = requestAnimationFrame(loop);
  }
  return {
    el: root, test,
    show() {
      visible = true;
      if (!renderer) init();
      resize();
      if (!raf) { loop.last = performance.now(); raf = requestAnimationFrame(loop); }
    },
    hide() { if (!visible) return; visible = false; stop(); audio?.stopAll(); },
    cast: () => { if (renderer) { stop(); cast(); } }, release, stop, gameView, placeTarget, frame,
    refreshShader() {
      errBox.textContent = '';
      if (!orb) return;
      const sh = getShader();
      orb.userData.sh = sh;
      orb.material = powerMaterial(sh);
    },
    get ready() { return !!renderer; },
    get state() { return { scene, fxScene, camera, orbit, active, fx, ctx, renderer, composer, target, me, tLife, pc, skin, errBox }; },
  };
}
