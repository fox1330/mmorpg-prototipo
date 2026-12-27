import { sight } from './look/sight.js';
import { keyText } from './ui/keytext.js';
import * as THREE from 'three';
import { terrainHeight } from './terrain.js';
import { pushOut, nearby, invalidate } from './collision.js';
import { buildModel, HEAD_Y, HEAD_R } from './player.js';
import { hairGeo, hairMaterial, tone } from './look/body.js';
import { gait } from './anim/gait.js';
import { wind } from './wind.js';
import { WORLD_HALF, WORLD_ZMAX } from './terrain.js';
import { buildMantle } from './look/mantle.js';
import { normalizeNpcs, hexNum, BUILD_SCALE } from './npcdata/index.js';
import { flyMove } from './combat/fly.js';
import { createConversation, makeContext } from './dialogue/engine.js';
import { createTalkMemory } from './dialogue/memory.js';
import { createTalkBox } from './dialogue/ui.js';

// ---------------------------------------------------------------------------
// Aldeões do vilarejo.
// - Andam pela rede de caminhos do vilarejo: porta -> caminho -> anel da praça -> outro destino
//   (casas, barracas da feira, poço). Entram em casa às vezes e voltam a sair.
// - Param e olham para o jogador quando ele chega perto; tecla E abre a conversa (src/dialogue/).
// - Correm para casa com vento forte (e do lobisomem, se ligado: src/werewolf-switch.js); à noite a maioria vai dormir.
// - Quem define são os dados em src/npcdata (editor, aba NPCs): cada NPC é do vilarejo (acima), "fixed"
//   (parado num ponto) ou "roam" (anda por aí perto de um ponto). Os dois últimos não entram em casa.
// ---------------------------------------------------------------------------

// chão de um NPC: quem tem altura marcada (subsolo, andares) fica sempre nela
const floorOf = (n) => n.def.y ?? terrainHeight(n.pos.x, n.pos.z);

function decorate(model, look) {
  const m = model;
  const mat = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: hexNum(c) ?? c, roughness: r });
  const add = (geo, material, parent, x, y, z) => {
    const o = new THREE.Mesh(geo, material);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  // cabelo, barba e chapéus: feitos no tamanho da cabeça antiga (raio 0,22) e encolhidos para a de agora
  const acc = new THREE.Group();
  const K = HEAD_R / 0.22;
  acc.scale.set(K * 0.95, K * 1.1, K * 1.04); acc.position.y = HEAD_Y - 0.12 * K * 1.1;
  m.head.add(acc);
  if (look.hair) {
    // corte: chapéu/capuz = rente; saia = longo ou rabo; o resto varia pela cor da pele e da roupa
    const n = String(look.name || '').length + String(look.id || '').length, style = look.hairStyle || (look.hat || look.hood ? 'touca' : look.skirt ? (n % 2 ? 'longo' : 'rabo') : n % 3 === 0 ? 'espetado' : 'curto');
    const g = hairGeo(style), hm = hairMaterial(hexNum(look.hair) ?? look.hair);
    if (g) add(g, hm, m.head, 0, 0, 0);
  }
  if (look.beard) add(new THREE.ConeGeometry(0.13, 0.25, 10), mat(look.beard), acc, 0, -0.05, 0.15).rotation.x = Math.PI + 0.35;
  if (look.hat === 'straw') {
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 20), mat(0xd9c27a), acc, 0, 0.27, 0);
    add(new THREE.ConeGeometry(0.22, 0.22, 16), mat(0xd9c27a), acc, 0, 0.39, 0);
  } else if (look.hat === 'cap') {
    add(new THREE.CylinderGeometry(0.23, 0.24, 0.14, 16), mat(0x2b3a4a), acc, 0, 0.3, 0);
  } else if (look.hat === 'tall') {
    add(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 18), mat(0x1c1c1c), acc, 0, 0.27, 0);
    add(new THREE.CylinderGeometry(0.17, 0.19, 0.32, 16), mat(0x1c1c1c), acc, 0, 0.44, 0);
  }
  if (look.hood) add(new THREE.SphereGeometry(0.26, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), mat(look.hood), acc, 0, 0.1, -0.03);
  if (look.skirt) {
    // saia cobre as pernas (as pernas continuam animando por baixo)
    add(tone(new THREE.CylinderGeometry(0.155, 0.3, 0.66, 22, 3, true)), m.mats.cloth, m.root, 0, (m.hipY ?? 0.82) - 0.27, 0).material.side = THREE.DoubleSide;
  }
  if (look.apron) add(new THREE.BoxGeometry(0.3, 0.5, 0.02), mat(0xf2efe6), m.torso, 0, 0.2, 0.125);
}

// corpo + roupas do NPC a partir da definição (jogo e preview do editor). i = posição na lista (varia a altura)
export function buildNpcModel(def, i = 0) {
  const model = buildModel({ skinColor: hexNum(def.skin), clothColor: hexNum(def.cloth), pantsColor: hexNum(def.pants) });
  decorate(model, def);
  if (def.manto) { for (const c of model.root.children) c.visible = false; model.mantle = buildMantle(def.manto); model.root.add(model.mantle); }
  const scale = (def.build === 'normal' ? BUILD_SCALE.normal + (i % 3) * 0.03 - 0.02 : BUILD_SCALE[def.build]) * def.scale;
  model.root.scale.setScalar(scale);
  return { model, scale };
}

export function createNPCs({ scene, village, colliders }) {
  const nav = village.nav;
  const settings = {
    speed: 1.0,          // multiplicador da velocidade de caminhada
    talkDistance: 2.6,   // distância para conversar (m)
    flee: true,          // fogem do lobisomem
    fleeDistance: 22,
    sleepAtNight: true,  // à noite a maioria entra em casa
    showNames: true,
    windReact: 1.3,      // vento a partir do qual se protegem e correm para casa
    windFly: true,       // vento muito forte arrasta e levanta os aldeões
    windLift: 2.2,       // vento que tira do chão
    windForce: 1.0,      // força do arrasto no ar
  };
  const group = new THREE.Group();
  scene.add(group);
  let npcs = [];
  let defsList = normalizeNpcs(null); // dados dos NPCs (setDefs troca)
  // modelo importado (aba NPCs do editor): o navegador liga com setSkinKit (o servidor não desenha)
  let skinKit = null;
  function attachSkin(n) {
    n.skin?.dispose(); n.skin = null;
    if (skinKit && n.def.look?.useModel && n.def.look.model) n.skin = skinKit(n.object, n.def.look);
  }
  // estado → animação do modelo importado
  function skinSlot(n) {
    if (n.state === 'air') return 'air';
    if (n.dead) return 'death';
    if (n.state === 'down' || n.state === 'getup') return 'down';
    if (talking === n || n.netTalk) return 'talk';
    if (n.bracing) return 'brace';
    const hs = Math.hypot(n.vel.x, n.vel.z);
    return hs > 0.25 ? (n.running ? 'run' : 'walk') : 'idle';
  }
  function updateSkin(n, dt, slot = skinSlot(n)) {
    if (!n.skin) return;
    const hs = Math.hypot(n.vel.x, n.vel.z), base = Math.max(0.3, n.def.speed * (slot === 'run' ? 2.6 : 1));
    n.skin.update(dt, slot, { speed: slot === 'walk' || slot === 'run' ? Math.max(0.6, Math.min(1.8, hs / base)) : 1 });
  }

  // ---------- rede de caminhos ----------
  const P = (a, r) => new THREE.Vector3(nav.cx + Math.cos(a) * r, 0, nav.cz + Math.sin(a) * r);
  // cada destino é uma "corrente" que sai do anel da praça até o ponto final
  const destinations = [];
  nav.doors.forEach((d, i) => destinations.push({
    kind: 'door', a: d.a, home: i,
    chain: [P(d.a, nav.ring), P(d.a, nav.plaza - 0.5), new THREE.Vector3(d.x, 0, d.z)],
  }));
  nav.stalls.forEach((s) => destinations.push({
    kind: 'stall', a: s.a, face: s.a,
    chain: [P(s.a, nav.ring), P(s.a, 5.1)],
  }));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    destinations.push({ kind: 'well', a, face: a + Math.PI, chain: [P(a, nav.ring), P(a, 2.35)] });
  }
  // praça aberta (conversar perto dos lampiões)
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.9;
    destinations.push({ kind: 'plaza', a, chain: [P(a, nav.ring + 0.6)] });
  }

  // em cima de um degrau baixo do mapa (calçada): os pés ficam em cima dele
  function stepUnder(p) {
    let top = 0;
    for (const c of nearby(colliders, p.x, p.z, 0.2)) {
      if (!c.mapObj || c.h >= 0.6 || c.lift > 0.05 || c.h <= top) continue;
      if (c.type === 'box') {
        const cos = Math.cos(c.rot || 0), sin = Math.sin(c.rot || 0), dx = p.x - c.x, dz = p.z - c.z;
        if (Math.abs(dx * cos - dz * sin) <= c.hx && Math.abs(dx * sin + dz * cos) <= c.hz) top = c.h;
      } else if (Math.hypot(p.x - c.x, p.z - c.z) <= c.r) top = c.h;
    }
    return top;
  }
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  function route(fromDest, toDest) {
    const pts = [];
    if (fromDest) for (let i = fromDest.chain.length - 2; i >= 0; i--) pts.push(fromDest.chain[i]);
    const a0 = fromDest ? fromDest.a : toDest.a;
    const da = angDiff(a0, toDest.a);
    const steps = Math.ceil(Math.abs(da) / 0.35);
    for (let s = 1; s < steps; s++) pts.push(P(a0 + (da * s) / steps, nav.ring));
    pts.push(...toDest.chain);
    return pts.map((p) => p.clone());
  }

  // ---------- vida (sistema de vida é ligado depois por attachHealth) ----------
  let health = null;
  function registerLife(n) {
    if (!health) return;
    n.life = health.register({
      kind: 'npc', typeId: 'npc:' + (n.def?.id || n.name), name: n.name, maxHp: health.baseHp('npc'), pos: n.pos, height: 1.8 * n.scale, radius: 0.35,
      getRoot: () => n.object, active: () => !n.hidden, ownFall: true,
      // arremessado por um lutador: voa em arco como o boneco de treino (sem o vento segurar)
      fixed: !!n.def?.firm, immortal: () => !!n.def?.firm, // firme: não sai do lugar nem morre
      fling(vx, vy, vz) {
        if (n.def?.firm) return;
        launch(n, settings.windLift + 1);
        n.vel.set(vx, 0, vz);
        n.air.vy = vy; n.air.fling = true;
      },
      knock(vx, vy, vz) {
        if (n.def?.firm) return;
        launch(n, settings.windLift + 1);
        n.vel.set(vx, 0, vz);
        n.air.vy = vy;
      },
      onDeath(mode) {
        n.dead = true;
        if (talking === n) closeDialog();
        if (n.label) n.label.style.display = 'none';
        n.collider.x = 1e6;
        if (mode === 'fall' && n.state !== 'air' && n.state !== 'down') { launch(n, settings.windLift); n.air.vy = 2.5; n.vel.multiplyScalar(0.3); }
      },
      onRevive() {
        n.dead = false;
        show(n);
        n.object.rotation.set(0, n.facing, 0);
        n.pos.copy(n.home ? n.home.chain[n.home.chain.length - 1] : n.spot);
        n.pos.y = floorOf(n);
        n.vel.set(0, 0, 0);
        n.at = n.home || null; n.state = 'idle'; n.timer = 1 + Math.random() * 3; n.air = null; n.running = false;
        n.path = []; n.idx = 0; n.target = null; n.stuck = 0; n.lastDist = 1e9;
        if (n.life) n.life.held = null;
        // fora do vilarejo: volta exatamente para o ponto dele, olhando para a direção escolhida
        if (n.mode !== 'village') {
          n.facing = n.mode === 'fixed' ? n.def.facing : n.facing;
          n.faceTarget = n.mode === 'fixed' ? n.def.facing : null;
          n.timer = n.mode === 'fixed' ? 3 : 2 + Math.random() * 4;
          n.object.rotation.set(0, n.facing, 0);
        }
      },
    });
  }

  // ---------- criação ----------
  function spawn() {
    for (const n of npcs) {
      n.skin?.dispose();
      group.remove(n.object);
      const ci = colliders.indexOf(n.collider);
      if (ci >= 0) colliders.splice(ci, 1);
      n.label?.remove();
      if (n.life) health?.unregister(n.life);
    }
    npcs = [];
    invalidate(colliders);
    const doors = destinations.filter((d) => d.kind === 'door');
    let vi = 0; // índice entre os NPCs do vilarejo (escolhe casa e ponto de partida)
    defsList.forEach((def, i) => {
      const { model, scale } = buildNpcModel(def, i);
      group.add(model.root);
      const village = def.mode === 'village';
      const home = village ? doors[(vi * 5) % doors.length] : null;
      const start = village ? destinations[(vi * 7 + 3) % destinations.length] : null;
      const spot = new THREE.Vector3(def.x, def.y ?? terrainHeight(def.x, def.z), def.z);
      const pos = village ? start.chain[start.chain.length - 1].clone() : spot.clone();
      const collider = { x: pos.x, z: pos.z, r: 0.35 * scale + 0.05, npc: true, h: 1.8 * scale };
      colliders.push(collider);
      npcs.push({
        def, model, object: model.root, scale, collider, mode: def.mode, spot,
        name: def.name,
        pos, vel: new THREE.Vector3(), facing: village ? Math.random() * 6 : def.facing, home, at: start,
        state: 'idle', timer: 1 + Math.random() * 4, path: [], idx: 0,
        speed: def.speed * (0.9 + Math.random() * 0.2),
        running: false, phase: Math.random() * 10, stuck: 0, lastDist: 1e9,
        nightOwl: village && vi % 4 === 3, label: null,
        faceTarget: village ? null : def.facing,
        resist: (def.build === 'kid' ? 0.8 : def.build === 'big' ? 1.2 : 1) * (0.9 + Math.random() * 0.25), air: null, dead: false,
      });
      if (village) vi++;
      registerLife(npcs[npcs.length - 1]);
      attachSkin(npcs[npcs.length - 1]);
    });
  }
  spawn();

  // ---------- rótulos e diálogo (DOM simples) ----------
  const css = document.createElement('style');
  css.textContent = `
    .npc-label { position: fixed; transform: translate(-50%, -100%); pointer-events: none; font: 600 13px system-ui, sans-serif;
      color: #fff; text-shadow: 0 1px 3px #000, 0 0 2px #000; white-space: nowrap; z-index: 5; }
    .npc-label small { display: block; text-align: center; font-weight: 500; opacity: .85; }
    .npc-label .qm { display: block; text-align: center; font: 900 22px system-ui, sans-serif; color: #ffd23a; text-shadow: 0 0 6px #000, 0 2px 3px #000; }
    .npc-label .qm.turn { color: #ffe86a; }
    .npc-label .qm.wait { color: #b8b8b8; }
    .npc-prompt { position: fixed; left: 50%; bottom: 132px; transform: translateX(-50%); z-index: 6; display: none;
      background: rgba(20,16,12,.7); color: #f3ead8; padding: 6px 14px; border-radius: 16px; font: 14px system-ui, sans-serif; }
    .npc-prompt kbd { background: #e8c37a; color: #221a10; border-radius: 4px; padding: 1px 7px; font-weight: 700; margin-right: 6px; }
  `;
  document.head.appendChild(css);
  const promptEl = document.createElement('div'); promptEl.className = 'npc-prompt'; document.body.appendChild(promptEl);
  const labels = document.createElement('div'); document.body.appendChild(labels);

  let talking = null;     // NPC na conversa
  // hooks (cada um opcional):
  //   onTalk(npc, abriu)   multiplayer avisa o servidor (o aldeão fica parado conversando)
  //   dialog(npc) → opções de fora, em destaque na conversa: [{ kind: 'quest'|'shop', tag, label, run() → páginas | false }]
  //   mark(npc) → '!' | '?' | '…' | null: sinal sobre a cabeça (quests)
  //   player() → { name, level, element, quests, hour }: quem está conversando (main.js)
  //   ruin(pos) → true se tem prédio do mapa destruído por perto
  const hooks = { onTalk: null, dialog: null, mark: null, player: null, ruin: null };
  let nearest = null, promptName = null;
  let world = { night: 0, wind: 0, destroyed: 0 };

  // ---------- conversa: o motor e os textos ficam em src/dialogue/ ----------
  let talk = null, relock = false, checkT = 0, pageN = 0;
  const memory = createTalkMemory(() => globalThis.localStorage);
  const box = createTalkBox({
    onPick: (i) => step(talk?.pick(i)),
    onAdvance: () => step(talk?.advance()),
    onClose: () => closeDialog(),
  });
  const nearRuin = (n) => world.destroyed > 0 && village.houses.some((h) => h.health <= 0.15 && Math.hypot((h.x ?? h.pos?.x ?? 0) - n.pos.x, (h.z ?? h.pos?.z ?? 0) - n.pos.z) < 45);
  function openDialog(npc) {
    if (talking) closeDialog();
    talking = npc;
    const who = hooks.player?.() || {}, mem = memory.of(who.name, npc.def.id);
    const ctx = makeContext({ ...who, knows: (id, topic) => memory.knows(who.name, id, topic), night: world.night, wind: world.wind,
      ruin: nearRuin(npc) || !!hooks.ruin?.(npc.pos), scared: performance.now() - (npc.scaredAt ?? -1e9) < 45000 }, mem);
    hooks.onTalk?.(npc, true);
    talk = createConversation({ name: npc.name, talk: npc.def.talk, lines: npc.def.lines, ctx, mem, extras: () => hooks.dialog?.(npc) || [] });
    // mouse livre para clicar nas opções; ao sair, volta a prender se estava preso
    relock = !!document.pointerLockElement;
    if (relock) document.exitPointerLock?.();
    checkT = 0; pageN = 0;
    showPage();
  }
  const optionsOf = (v) => v.options.map((o) => ({ ...o, label: keyText(o.label) }));
  function showPage() {
    const v = talk.view;
    if (v.n === pageN) { box.setOptions(optionsOf(v)); return; } // só mudaram as opções: o texto fica
    pageN = v.n;
    box.show({ name: talking.name, role: talking.def.talk?.role || '', text: keyText(v.text), title: v.title, sub: v.sub, options: optionsOf(v) }); // {light}, {dodge}... viram as teclas
  }
  // fechou sem despedida = abriu outra janela (loja): o mouse continua livre para ela
  function step(r) {
    if (!talking) return;
    if (r?.close) { const n = talking; talk = null; if (!r.bye) relock = false; closeDialog(); box.bye(n.name, keyText(r.bye || '')); } else showPage();
  }
  function closeDialog() {
    if (!talking) return;
    const n = talking;
    talk?.leave(); // saiu no meio (Esc, distância, susto)
    talk = null; talking = null;
    memory.save();
    box.hide();
    hooks.onTalk?.(n, false);
    if (relock && document.hasFocus?.()) { try { document.querySelector('canvas')?.requestPointerLock?.()?.catch?.(() => {}); } catch { /* o navegador pede um clique */ } }
    relock = false;
  }

  const typingIn = (e) => { const t = e.target; return !!t?.matches?.('input, textarea, select, [contenteditable]'); };
  // conversando, as teclas dela (1–6, setas, Enter, E, Esc) não chegam ao resto do jogo: 1 não solta poder
  addEventListener('keydown', (e) => {
    if (!talking || typingIn(e) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (box.key(e.code, e.repeat)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyE' || e.repeat || talking || !nearest || typingIn(e)) return;
    openDialog(nearest);
  });

  // ---------- comportamento ----------
  function goTo(n, dest, run = false) {
    n.path = route(n.at, dest);
    n.idx = 0;
    n.target = dest;
    n.state = 'walk';
    n.running = run;
    n.stuck = 0;
    n.lastDist = 1e9;
    if (n.hidden) show(n);
  }
  function hide(n) { n.hidden = true; n.object.visible = false; n.collider.x = 1e6; }
  function show(n) { n.hidden = false; n.object.visible = true; }
  function homeDest(n) { return n.home; }
  function homeIntact(n) {
    const h = n.home && village.houses[n.home.home];
    return !h || h.health > 0.15;
  }

  // NPC fora do vilarejo: anda em linha reta até um ponto (sem a rede de caminhos)
  function walkTo(n, p, run = false) {
    n.path = [p.clone()]; n.idx = 0; n.target = { kind: 'spot' }; n.state = 'walk'; n.running = run; n.stuck = 0; n.lastDist = 1e9;
  }
  function think(n) {
    if (n.mode === 'fixed') {
      // parado: se algo o tirou do ponto (vento, empurrão), volta andando
      if (Math.hypot(n.pos.x - n.spot.x, n.pos.z - n.spot.z) > 0.6) walkTo(n, n.spot); else n.timer = 3;
      return;
    }
    if (n.mode === 'roam') {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * n.def.radius;
      walkTo(n, new THREE.Vector3(n.spot.x + Math.cos(a) * r, 0, n.spot.z + Math.sin(a) * r));
      return;
    }
    // escolhe o próximo destino
    const r = Math.random();
    let dest;
    if (r < 0.25 && n.at !== n.home) dest = homeDest(n);
    else {
      const pool = destinations.filter((d) => d !== n.at && (d.kind !== 'door' || Math.random() < 0.3));
      dest = pool[Math.floor(Math.random() * pool.length)];
    }
    goTo(n, dest);
  }

  function arrive(n) {
    n.state = 'idle';
    n.running = false;
    if (n.mode !== 'village') {
      n.timer = n.mode === 'fixed' ? 2 : 3 + Math.random() * 7;
      n.faceTarget = n.mode === 'fixed' ? n.def.facing : null;
      return;
    }
    n.at = n.target;
    const d = n.at;
    if (d.face !== undefined) n.faceTarget = Math.atan2(Math.cos(d.face), Math.sin(d.face));
    else n.faceTarget = null;
    if (d.kind === 'door' && d === n.home && homeIntact(n)) {
      // entra em casa e fica um tempo
      hide(n);
      n.timer = 6 + Math.random() * 14;
    } else {
      n.timer = d.kind === 'stall' ? 5 + Math.random() * 8 : 2 + Math.random() * 6;
    }
  }

  const tmp = new THREE.Vector3();
  const camV = new THREE.Vector3();
  const wv = new THREE.Vector3();

  // Vento (m/s) num ponto: vento global + redemoinho do lobisomem. Devolve a força efetiva.
  function windAt(p, out) {
    const u = wind.uniforms;
    const dir = u.uWindDir.value;
    out.set(dir.x * wind.current * 6, 0, dir.y * wind.current * 6);
    const gx = p.x - u.uGustPos.value.x, gz = p.z - u.uGustPos.value.z;
    const d = Math.hypot(gx, gz);
    const f = u.uGustStrength.value * (1 - THREE.MathUtils.smoothstep(d, 0, u.uGustRadius.value * 1.4));
    if (f > 0 && d > 1e-3) {
      const nx = gx / d, nz = gz / d;
      out.x += (nx * 0.8 - nz * 0.9) * f * 6;
      out.z += (nz * 0.8 + nx * 0.9) * f * 6;
    }
    return wind.current + f + wind.blastAt(p.x, p.z, out);
  }

  function launch(n, eff) {
    if (talking === n) closeDialog();
    n.scaredAt = performance.now();
    n.restY = undefined;
    n.state = 'air';
    n.running = false;
    n.air = {
      vy: 3 + Math.random() * 3 + (eff - settings.windLift) * 2,
      spin: new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 8),
    };
    n.object.rotation.order = 'YXZ';
  }

  // No ar (arrastado e girando), caído no chão, ou levantando
  function updateBlown(n, dt, eff) {
    const o = n.object;
    const ground = Math.max(floorOf(n), n.restY ?? -Infinity); // restY: caiu em cima de algo (telhado)
    const t = performance.now() * 0.001 + n.phase;
    if (n.state === 'air') {
      const fl = n.air.fling;
      const k = 1 - Math.exp(-1.3 * dt);
      if (!fl) {
        n.vel.x += (wv.x * settings.windForce * 1.2 - n.vel.x) * k;
        n.vel.z += (wv.z * settings.windForce * 1.2 - n.vel.z) * k;
      }
      const h = n.pos.y - ground;
      const excess = eff - settings.windLift * n.resist * 0.8;
      n.air.vy += (!fl && excess > 0 ? excess * 11 * settings.windForce * (1 - Math.min(h / 22, 1)) : 0) * dt - 9.8 * dt;
      if (!fl) n.air.vy += Math.sin(t * 3.1) * 4 * dt; // turbulência
      // voo com colisão de verdade (combat/fly.js): paredes em qualquer altura, impacto ao bater forte, atravessa prédios
      const fb = (n._fly ??= { pos: n.pos, vel: { x: 0, y: 0, z: 0 } });
      fb.vel.x = n.vel.x; fb.vel.y = n.air.vy; fb.vel.z = n.vel.z;
      const fr = flyMove(fb, dt, colliders, { radius: 0.3, crash: n.life?.crash, ignore: (c) => c.npc || c.body || c === n.collider, mid: 0.9 * n.scale });
      n.vel.x = fb.vel.x; n.air.vy = fb.vel.y; n.vel.z = fb.vel.z;
      n.pos.x = THREE.MathUtils.clamp(n.pos.x, -WORLD_HALF, WORLD_HALF);
      n.pos.z = THREE.MathUtils.clamp(n.pos.z, -WORLD_HALF, WORLD_ZMAX);
      o.rotation.x += n.air.spin.x * dt;
      o.rotation.z += n.air.spin.z * dt;
      n.facing += n.air.spin.y * dt;
      if (fr.landed) {
        n.restY = fr.floor > floorOf(n) + 0.3 ? fr.floor : undefined;
        n.state = 'down';
        n.timer = 2.5 + Math.random() * 2.5;
        n.vel.set(0, 0, 0);
      }
    } else if (n.state === 'down') {
      // deitado; se o vento continuar fortíssimo, sai rolando de novo
      n.pos.y = ground;
      const kk = 1 - Math.exp(-8 * dt);
      o.rotation.x += (-Math.PI / 2 - o.rotation.x) * kk;
      o.rotation.z += (0 - o.rotation.z) * kk;
      n.timer -= dt;
      if (!n.dead && settings.windFly && eff > settings.windLift * n.resist * 1.15 && n.timer < 1.5) launch(n, eff);
      else if (n.timer <= 0 && !n.dead) { n.state = 'getup'; n.timer = 0.9; }
    } else if (n.state === 'getup') {
      n.pos.y = ground;
      const kk = 1 - Math.exp(-5 * dt);
      o.rotation.x += (0 - o.rotation.x) * kk;
      o.rotation.z += (0 - o.rotation.z) * kk;
      n.timer -= dt;
      if (n.timer <= 0) {
        o.rotation.x = 0; o.rotation.z = 0;
        n.state = 'idle'; n.timer = 0.5;
        if (n.mode !== 'village') { walkTo(n, n.spot); return; } // volta para o ponto dele
        // reaparece numa posição de onde consegue voltar pelos caminhos
        n.at = null;
        let bestD = 1e9;
        for (const d of destinations) {
          const p = d.chain[d.chain.length - 1];
          const dd = Math.hypot(p.x - n.pos.x, p.z - n.pos.z);
          if (dd < bestD) { bestD = dd; n.at = d; }
        }
        if (bestD > 3) { // longe do vilarejo: volta andando em linha reta até o destino mais próximo
          const end = n.at.chain[n.at.chain.length - 1];
          n.path = [end.clone()];
          n.idx = 0; n.target = n.at; n.state = 'walk'; n.running = false; n.stuck = 0; n.lastDist = 1e9;
          n.at = null;
        }
      }
    }
    // colisor do jogador só quando perto do chão
    const low = n.pos.y - ground < 1.5;
    n.collider.x = low ? n.pos.x : 1e6; n.collider.z = n.pos.z;
    render(n, dt);
  }
  // ---------- desenho (a partir do estado: pos, facing, vel, state, running, bracing) ----------
  function render(n, dt) {
    const o = n.object, m = n.model; m.mantle?.userData.breathe(performance.now() / 1000);
    o.position.copy(n.pos);
    o.rotation.y = m.mantle ? n.def.facing : n.facing; // quem está no trono não se vira
    updateSkin(n, dt);
    if (n.state === 'air' && n.life?.held) {
      // agarrado: corpo solto e pendurado (sem se debater como se flutuasse)
      const kk = 1 - Math.exp(-9 * dt), t = performance.now() * 0.001 + n.phase;
      m.armL.rotation.x += (0.1 - m.armL.rotation.x) * kk; m.armR.rotation.x += (0.1 - m.armR.rotation.x) * kk;
      m.armL.rotation.z += (-0.12 - m.armL.rotation.z) * kk; m.armR.rotation.z += (0.12 - m.armR.rotation.z) * kk;
      m.legL.rotation.x += (0.08 - m.legL.rotation.x) * kk; m.legR.rotation.x += (-0.04 - m.legR.rotation.x) * kk;
      m.torso.rotation.x += (0.05 + Math.sin(t * 1.6) * 0.02 - m.torso.rotation.x) * kk;
      return;
    }
    if (n.state === 'air' || n.state === 'down' || n.state === 'getup') {
      const t = performance.now() * 0.001 + n.phase;
      if (n.state === 'air') {
        // braços e pernas se debatendo
        m.armL.rotation.x = -2.6 + Math.sin(t * 13) * 0.6; m.armR.rotation.x = -2.6 + Math.cos(t * 12) * 0.6;
        m.armL.rotation.z = -0.6; m.armR.rotation.z = 0.6;
        m.legL.rotation.x = Math.sin(t * 11) * 0.8; m.legR.rotation.x = -Math.sin(t * 11) * 0.8;
      } else if (n.state === 'down') {
        const kk = Math.exp(-6 * dt);
        m.armL.rotation.x *= kk; m.armR.rotation.x *= kk; m.legL.rotation.x *= kk; m.legR.rotation.x *= kk;
      }
      return;
    }
    const hs = Math.hypot(n.vel.x, n.vel.z), bracing = n.bracing;
    // animação de caminhada (mesma ideia do jogador)
    n.phase += dt;
    gait(m, n.gait || (n.gait = {}), dt, { speed: hs, runSpeed: n.running ? Math.max(hs, 3) : 5, grounded: true });
    // conversando: gesticula com um braço e mexe a cabeça
    if (talking === n || n.netTalk) {
      const t = performance.now() * 0.001;
      m.armR.rotation.x = -0.6 + Math.sin(t * 3.1) * 0.35;
      m.armR.rotation.z = 0.3;
      m.head.rotation.z = Math.sin(t * 2.3) * 0.08;
    }
    // vento forte: segura o chapéu/cabeça e se inclina contra o vento
    if (bracing && talking !== n) {
      m.armL.rotation.x = -2.7 + Math.sin(n.phase * 2) * 0.1; m.armR.rotation.x = -2.7;
      m.armL.rotation.z = 0.35; m.armR.rotation.z = -0.35;
      m.torso.rotation.x = 0.3;
    }
  }

  function update(dt, { playerPos, werewolfPos, dayState, windStrength, destroyed, camera }) {
    world.night = dayState ? dayState.night : 0;
    world.wind = windStrength || 0;
    world.destroyed = destroyed || 0;

    nearest = null;
    let best = settings.talkDistance;
    const wolfNear = (p) => werewolfPos && settings.flee && Math.hypot(werewolfPos.x - p.x, werewolfPos.z - p.z) < settings.fleeDistance;

    for (const n of npcs) {
      if (n.dead) {
        // morto: o corpo cai e fica no chão (ou já virou poeira)
        if (n.object.visible && (n.state === 'air' || n.state === 'down')) updateBlown(n, dt, 0);
        else updateSkin(n, dt);
        n.collider.x = 1e6;
        continue;
      }
      // preso (combat/hold.js): quem prende move a posição; aqui só se debate no ar
      if (n.life?.held) {
        if (n.state !== 'air') launch(n, settings.windLift);
        n.air.vy = 0; n.vel.set(0, 0, 0);
        const kr = 1 - Math.exp(-10 * dt); // agarrado: o corpo endireita (sem giro de vento)
        n.object.rotation.x -= n.object.rotation.x * kr; n.object.rotation.z -= n.object.rotation.z * kr;
        n.collider.x = 1e6;
        render(n, dt);
        continue;
      }
      const vill = n.mode === 'village';
      const sleepy = vill && settings.sleepAtNight && world.night > 0.6 && !n.nightOwl;
      const eff = n.def?.firm ? 0 : windAt(n.pos, wv);
      const bracing = !n.hidden && eff > settings.windReact * n.resist;
      const danger = vill && (wolfNear(n.pos) || bracing);

      if (vill && n.hidden && !homeIntact(n)) {
        // a casa foi destruída: sai para fora
        show(n);
        n.pos.copy(n.home.chain[2]);
        n.state = 'idle'; n.timer = 0.3;
      }
      if (n.state === 'air' || n.state === 'down' || n.state === 'getup') { updateBlown(n, dt, eff); continue; }
      if (!n.hidden && settings.windFly && eff > settings.windLift * n.resist) { launch(n, eff); updateBlown(n, dt, eff); continue; }

      if (n.hidden) {
        // dentro de casa: sai quando o tempo acaba (e não tem perigo nem é noite)
        n.timer -= dt;
        const wolfAtHome = wolfNear(n.home.chain[2]) || (werewolfPos && Math.hypot(werewolfPos.x - n.pos.x, werewolfPos.z - n.pos.z) < settings.fleeDistance + 10);
        const stormy = wind.current > settings.windReact;
        if (n.timer <= 0 && !sleepy && !wolfAtHome && !stormy) think(n);
        continue;
      }

      // perigo: corre para casa
      if (danger && !(n.state === 'walk' && n.target === n.home && n.running)) goTo(n, n.home, true);
      else if (sleepy && n.state !== 'walk' && n.at !== n.home) goTo(n, n.home);
      else if (sleepy && n.state === 'walk' && n.target !== n.home) goTo(n, n.home);

      // playerPos pode ser uma função (servidor: jogador mais perto deste aldeão)
      const pp = typeof playerPos === 'function' ? playerPos(n.pos) : playerPos;
      const dPlayer = pp && Math.abs(pp.y - n.pos.y) < 2.5 ? Math.hypot(pp.x - n.pos.x, pp.z - n.pos.z) : 1e9;
      const engaged = talking === n || n.netTalk || (dPlayer < 1.9 && !n.running);

      let moving = false;
      if (n.state === 'walk' && !engaged) {
        const tgt = n.path[n.idx];
        tmp.set(tgt.x - n.pos.x, 0, tgt.z - n.pos.z);
        const dist = tmp.length();
        const last = n.idx === n.path.length - 1;
        if (dist < (last ? 0.25 : 0.6)) {
          n.idx++;
          n.lastDist = 1e9;
          n.stuck = 0;
          if (n.idx >= n.path.length) arrive(n);
        } else {
          // preso (ex.: outro NPC no caminho): pula para o próximo ponto
          if (dist > n.lastDist - 0.02 * dt * 60) n.stuck += dt; else n.stuck = Math.max(0, n.stuck - dt);
          n.lastDist = Math.min(n.lastDist, dist);
          if (n.stuck > 2.5) {
            if (n.mode !== 'village' && last) { // fora do vilarejo: não fica empurrando para sempre
              if (n.mode === 'fixed' && dist < 2) n.pos.set(tgt.x, n.pos.y, tgt.z);
              arrive(n);
            } else { n.idx = Math.min(n.idx + 1, n.path.length - 1); n.stuck = 0; n.lastDist = 1e9; }
          }
          const sp = n.speed * settings.speed * (n.running ? 2.6 : 1);
          tmp.multiplyScalar(Math.min(sp, dist / dt) / dist);
          moving = true;
        }
      } else if (n.state === 'idle' && !engaged) {
        n.timer -= dt;
        if (n.timer <= 0) think(n);
      }
      // velocidade suave
      const k = 1 - Math.exp(-8 * dt);
      if (moving) n.vel.lerp(tmp, k); else n.vel.multiplyScalar(1 - k);

      // separação entre aldeões e do jogador
      const planted = n.mode === 'fixed' && n.state === 'idle';
      for (const o of planted ? [] : npcs) {
        if (o === n || o.hidden || o.dead || o.state === 'air' || o.state === 'down') continue;
        const dx = n.pos.x - o.pos.x, dz = n.pos.z - o.pos.z, d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.9) { n.vel.x += (dx / d) * (0.9 - d) * 3; n.vel.z += (dz / d) * (0.9 - d) * 3; }
      }
      n.pos.addScaledVector(n.vel, dt);
      // colisão com o cenário (ignora os próprios aldeões; desvio entre eles é a separação acima)
      // degraus baixos (calçada da cidade) e coisas acima da cabeça (toldos) não seguram o aldeão
      if (!(n.def?.firm && n.def.y)) for (const c of nearby(colliders, n.pos.x, n.pos.z, 1.5)) // firme com altura própria (dentro de prédio, no trono): fica onde foi posto
        if (!c.npc && !c.low && !(c.mapObj && (c.h < 0.6 || c.lift > 1.8 * n.scale))) pushOut(n.pos, 0.3 * n.scale, c);
      n.pos.y = n.def.y ?? terrainHeight(n.pos.x, n.pos.z) + stepUnder(n.pos);
      n.collider.x = n.pos.x; n.collider.z = n.pos.z;

      // direção do corpo: andando olha para onde vai; conversando olha para o jogador
      let want = null;
      const hs = Math.hypot(n.vel.x, n.vel.z);
      if (engaged && pp) want = Math.atan2(pp.x - n.pos.x, pp.z - n.pos.z);
      else if (hs > 0.2) want = Math.atan2(n.vel.x, n.vel.z);
      else if (n.faceTarget != null) want = n.faceTarget;
      if (want != null) n.facing += angDiff(n.facing, want) * (1 - Math.exp(-6 * dt));
      n.bracing = bracing;
      render(n, dt);

      if (dPlayer < best && !n.running) { best = dPlayer; nearest = n; }
    }

    if (typeof playerPos !== 'function') interactUI(playerPos, camera);
  }

  // ---------- rede (multiplayer: o servidor simula, o navegador só desenha) ----------
  const STATES = ['idle', 'walk', 'air', 'down', 'getup'];
  const q = (v) => Math.round(v * 100) / 100;
  const N = 9;
  // por aldeão: x y z virada giroX giroZ vx vz código (estado + 8 correndo + 16 vento + 32 em casa)
  function netState() {
    const out = [];
    for (const n of npcs) {
      const o = n.object.rotation;
      out.push(q(n.pos.x), q(n.pos.y), q(n.pos.z), q(n.facing), q(o.x), q(o.z), q(n.vel.x), q(n.vel.z),
        Math.max(0, STATES.indexOf(n.state)) + (n.running ? 8 : 0) + (n.bracing ? 16 : 0) + (n.hidden ? 32 : 0));
    }
    return out;
  }
  function applyNet(A, B, k, dt) {
    if (!B || B.length !== npcs.length * N) return;
    if (!A || A.length !== B.length) { A = B; k = 1; }
    const ang = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    npcs.forEach((n, i) => {
      const o = i * N, L = (j) => A[o + j] + (B[o + j] - A[o + j]) * k, c = B[o + 8];
      n.pos.set(L(0), L(1), L(2));
      n.facing = ang(A[o + 3], B[o + 3]);
      n.object.rotation.order = 'YXZ';
      n.object.rotation.x = ang(A[o + 4], B[o + 4]); n.object.rotation.z = ang(A[o + 5], B[o + 5]);
      n.vel.set(B[o + 6], 0, B[o + 7]);
      const was = n.state;
      n.state = STATES[c & 7] || 'idle';
      if (n.state === 'air' && was !== 'air') { n.scaredAt = performance.now(); if (talking === n) closeDialog(); }
      n.running = !!(c & 8); n.bracing = !!(c & 16);
      const hidden = !!(c & 32);
      if (!n.dead) { n.hidden = hidden; n.object.visible = !hidden; }
      const low = n.pos.y - floorOf(n) < 1.5;
      n.collider.x = !n.hidden && !n.dead && low ? n.pos.x : 1e6; n.collider.z = n.pos.z;
      render(n, dt);
    });
  }

  // parte só do navegador: aviso "E falar", diálogo e nomes (no multiplayer roda sem a simulação)
  function interactUI(playerPos, camera) {
    if (talking && (talking.hidden || talking.dead || Math.hypot(playerPos.x - talking.pos.x, playerPos.z - talking.pos.z) > settings.talkDistance + 1.5)) closeDialog();
    // quest entregue ou nova enquanto conversa (no multiplayer a resposta do servidor demora um pouco)
    if (talk && !(checkT++ % 20) && talk.refresh()) box.setOptions(optionsOf(talk.view));
    promptEl.style.display = !talking && nearest ? 'block' : 'none';
    if (!talking && nearest && promptName !== nearest.name) {
      promptName = nearest.name;
      const k = document.createElement('kbd'); k.textContent = 'E';
      promptEl.replaceChildren(k, `Falar com ${nearest.name}`);
    }
    // nomes flutuando sobre os aldeões próximos
    updateLabels(camera, playerPos);
  }

  // multiplayer (navegador): a simulação está no servidor; aqui só a conversa e os nomes
  function interact(dt, { playerPos, dayState, windStrength, destroyed, camera }) {
    world.night = dayState ? dayState.night : 0;
    world.wind = windStrength || 0;
    world.destroyed = destroyed || 0;
    nearest = null;
    let best = settings.talkDistance;
    for (const n of npcs) {
      if (n.hidden || n.dead) continue;
      const d = Math.hypot(playerPos.x - n.pos.x, playerPos.z - n.pos.z) + (Math.abs(playerPos.y - n.pos.y) > 2.5 ? 99 : 0); // outro andar não conta
      if (d < best) { best = d; nearest = n; }
    }
    interactUI(playerPos, camera);
  }

  function updateLabels(camera, playerPos) {
    const now = performance.now();
    for (const n of npcs) {
      const d = Math.hypot(playerPos.x - n.pos.x, playerPos.z - n.pos.z);
      if (!(n._markAt > now)) { n._markAt = now + 200 + Math.random() * 60; n._mark = hooks.mark?.(n) || null; } // quests: não muda a cada quadro
      const mark = n._mark;
      const vis = camera && !n.hidden && !n.dead && n !== talking && ((settings.showNames && d < 14) || (mark && d < 60));
      if (!vis) { if (n.label) n.label.style.display = 'none'; continue; }
      if (!n.label) {
        n.label = document.createElement('div');
        n.label.className = 'npc-label';
        labels.appendChild(n.label);
      }
      camV.copy(n.pos); camV.y += 2.05 * n.scale;
      if (!sight.sees(n, camera.position, camV)) { n.label.style.display = 'none'; continue; } // atrás de parede ou de laje
      camV.project(camera);
      if (camV.z > 1) { n.label.style.display = 'none'; continue; }
      n.label.style.display = 'block';
      const key = (mark || '') + '|' + n.name + '|' + (settings.showNames && d < 14);
      if (n.labelKey !== key) {
        n.labelKey = key;
        n.label.textContent = settings.showNames && d < 14 ? n.name : '';
        if (mark) { const m = document.createElement('span'); m.className = 'qm' + (mark === '?' ? ' turn' : mark === '…' ? ' wait' : ''); m.textContent = mark; n.label.prepend(m); }
      }
      n.label.style.left = `${(camV.x * 0.5 + 0.5) * innerWidth}px`;
      n.label.style.top = `${(-camV.y * 0.5 + 0.5) * innerHeight}px`;
      n.label.style.opacity = mark ? '1' : String(Math.min(1, (14 - d) / 4));
    }
    // remove rótulos de NPCs que não existem mais
    for (const el of [...labels.children]) if (!npcs.some((n) => n.label === el)) el.remove();
  }

  return { group,
    settings,
    get list() { return npcs; },
    update,
    get talking() { return talking; },
    get nearest() { return nearest; }, // NPC perto o bastante para conversar (E)
    closeDialog,
    interact, netState, applyNet, hooks,
    // multiplayer (servidor): alguém está conversando com o aldeão i (ele fica parado)
    setNetTalk(i, on) { if (npcs[i]) npcs[i].netTalk = on; },
    respawn() { closeDialog(); spawn(); },
    // dados novos dos NPCs (editor / servidor): refaz todos
    setDefs(data) { defsList = normalizeNpcs(data); closeDialog(); spawn(); },
    // navegador: (parent, look) → skin do modelo importado (src/modelskin/skin.js)
    setSkinKit(fn) { skinKit = fn; for (const n of npcs) attachSkin(n); },
    get defs() { return defsList; },
    attachHealth(h) { health = h; for (const n of npcs) registerLife(n); },
    // Explosões/poderes: arremessa quem estiver no raio (para longe do centro, ou na direção dada)
    // Devolve as posições (Vector3 vivos) de quem foi atingido, para os efeitos de fogo seguirem.
    blast(center, radius, force, { dir = null, coneCos = -2, minR = 0, sphere = false, vTol = Infinity } = {}) {
      const hits = [];
      for (const n of npcs) {
        if (n.hidden) continue;
        const dx = n.pos.x - center.x, dz = n.pos.z - center.z, dy = n.pos.y + 0.9 - (center.y ?? n.pos.y + 0.9);
        if (Math.abs(dy) > vTol) continue;
        const d = sphere ? Math.hypot(dx, dy, dz) : Math.hypot(dx, dz);
        if (d > radius || d < minR) continue;
        const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
        if (dir && coneCos > -1.5 && d > 1 && nx * dir.x + nz * dir.z < coneCos) continue;
        if (n.def?.firm) continue;
        const f = 1 - (d / radius) * 0.6;
        launch(n, settings.windLift + 1);
        const ox = dir ? dir.x * 0.6 + nx * 0.4 : nx, oz = dir ? dir.z * 0.6 + nz * 0.4 : nz;
        n.vel.set(ox * force * f, 0, oz * force * f);
        n.air.vy = 4 + force * 0.45 * f;
        hits.push(n.pos);
      }
      return hits;
    },
  };
}
