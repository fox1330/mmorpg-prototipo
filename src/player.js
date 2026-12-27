import * as THREE from 'three';
import { terrainHeight, groundAt, WORLD_HALF, WORLD_ZMAX } from './terrain.js';
import { resolve } from './collision.js';
import { followHolder } from './combat/grab.js';
import { plowStart, plowStep, plowEnd } from './combat/fly.js';
import { BODY, faceMaterial } from './look/body.js';
import { surf } from './look/surf.js';
import { gait, finishRig, registerRig, wantOf } from './anim/gait.js';
import { flight, setChest } from './anim/flight.js';
import { setWrist } from './anim/wrist.js';

const WALK_SPEED = 4.5;
const RUN_SPEED = 8.5;
const ACCEL = 14;        // quão rápido alcança a velocidade desejada
const AIR_CONTROL = 0.35;
const GRAVITY = 28;
const JUMP_VEL = 9.5;
const TURN_SPEED = 12;
const RADIUS = 0.4;
export { PLAYER_TUNE } from './playerdef/tune.js'; // velocidades dos jogadores (editor)
// super pulo: segurando Shift (correr) o pulo sai mais alto; jumpMul vem do atributo Agilidade (progress.js)
// carga: segurando Shift + Espaço no chão o jogador se agacha e o pulo vai ficando mais forte; ao soltar, pula.
// Quanto mais carregado, mais alto e maior o impacto ao cair (impactMin..impactMax = velocidade usada no impacto da queda rápida)
// dash no ar: apertar Shift no ar SOMA um impulso à velocidade atual (dashMul vem da Agilidade).
// time: por esse tempo o controle do ar não freia o impulso (depois a velocidade volta ao normal aos poucos)
// cooldown: espera entre dashes (s) · minHeight: altura mínima do chão (m) · lift: impulso vertical somado (m/s)
// maxSpeed: teto da velocidade horizontal depois de somar (0 = sem teto)
// endSoft: tempo (s) que o atrito do ar leva para voltar ao normal depois do dash (0 = volta de uma vez = para abrupto) · glide: atrito logo que o dash acaba (0 = nenhum, desliza livre; 1 = já normal)
// brakeForce: força do freio (0..1 = parte do impulso do dash que é tirada; 0 = sem freio) · brakeTime: em quanto tempo o freio tira isso (s) — força/tempo = desaceleração · timeAgi: o quanto a Agilidade também alonga o tempo (0 = nada) · faceDir: vira o corpo para a direção · noDir: sem direção usa 0 = câmera, 1 = para onde olha
export const AIR_DASH = { enabled: true, speed: 24, time: 0.22, count: 1, cooldown: 0, minHeight: 0, lift: 0, maxSpeed: 0, endSoft: 0.45, glide: 0.1, brakeForce: 0, brakeTime: 0.3, timeAgi: 0, faceDir: true, noDir: 0, impact: true, shake: 0.35, fx: 1 }; // impact: efeito do impacto ao dar o dash (tremor leve + onda de ar + faíscas)
export const HIGH_JUMP = { enabled: true, mul: 1.6, charge: true, chargeTime: 1.2, chargeMul: 2.4, impactMin: 16, impactMax: 52, impactFrom: 0.15, takeoff: 0.5, takeoffFrom: 0.7, slow: 0.15, holdDelay: 0.2,
  landMinSpeed: 17, landFullSpeed: 24, chargeWeight: 0.5 };
// takeoff: força do impacto na saída do chão (x da força da queda; 0 = sem) · takeoffFrom: carga mínima (0..1) para ter esse impacto
// slow: velocidade enquanto carrega (x)
// impacto ao cair: só se chegar no chão caindo a pelo menos landMinSpeed (m/s); a força vai de impactMin (nessa velocidade)
// até impactMax (em landFullSpeed ou mais). chargeWeight: quanto a carga do pulo também pesa (0 = só a velocidade, 1 = carga baixa quase não faz impacto)
const BASE_TUNE = { walk: WALK_SPEED, run: RUN_SPEED, jump: JUMP_VEL };
// força (0..1) do impacto do super pulo ao cair, ou -1 se caiu devagar demais
export function landImpact(fallSpeed, charge = 1, s = HIGH_JUMP) {
  if (!(fallSpeed >= s.landMinSpeed)) return -1;
  const t = s.landFullSpeed > s.landMinSpeed ? Math.min(1, (fallSpeed - s.landMinSpeed) / (s.landFullSpeed - s.landMinSpeed)) : 1;
  const w = Math.max(0, Math.min(1, s.chargeWeight));
  return t * (1 - w + w * Math.max(0, Math.min(1, charge)));
}

// Boneco básico (jogador e NPCs). As cores podem ser trocadas para variar os aldeões.
// Boneco simples com proporções de gente (1,8 m, ~7,5 cabeças): pernas e braços afinando, pés, mãos,
// pescoço, peito mais largo que a cintura. As peças continuam as mesmas (legL/legR no quadril, armL/armR no
// ombro, torso no quadril, head no pescoço): animações, armas, cabelo e formas funcionam igual.
export const HIP = 0.92;   // altura do quadril (torso.position.y parado)
export const HEAD_Y = 0.11, HEAD_R = 0.108; // esfera da cabeça (dentro do grupo head), para cabelo e chapéus
export const HAND_Y = -0.62; // mão no braço (a partir do ombro)
export const KNEE_Y = -0.44, ELBOW_Y = -0.3; // joelho (na perna) e cotovelo (no braço)
export function buildModel({ skinColor = 0xf0c9a0, clothColor = 0x2f5fa8, pantsColor = 0x4a3b2a } = {}) {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62, vertexColors: true });
  const cloth = surf(new THREE.MeshStandardMaterial({ color: clothColor, roughness: 0.85, vertexColors: true }), 'tecido', { scale: 0.45 });
  const pants = surf(new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.9, vertexColors: true }), 'tecido', { scale: 0.45 });
  const eyes = faceMaterial();
  const mk = (geo, mat, parent, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.base = true; // corpo normal (forms/ esconde na transformação)
    parent.add(m);
    return m;
  };
  // Pernas (pivô no quadril), joelho e bota
  const legL = new THREE.Group(); legL.position.set(-0.088, HIP, 0); root.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.088, HIP, 0); root.add(legR);
  [legL, legR].forEach((L, i) => {
    mk(BODY.thigh[i], pants, L);
    const K = new THREE.Group(); K.position.y = KNEE_Y; L.add(K); L.userData.knee = K;
    mk(BODY.shin, pants, K);
    mk(BODY.foot, SHOE, K);
  });
  // Tronco (pivô no quadril), pescoço e cabeça
  const torso = new THREE.Group(); torso.position.y = HIP; root.add(torso);
  mk(BODY.pelvis, pants, torso);
  mk(BODY.torso, cloth, torso);
  mk(BODY.neck, skin, torso).castShadow = false;
  const head = new THREE.Group(); head.position.y = 0.665; torso.add(head);
  torso.name = 'torso'; head.name = 'head';
  mk(BODY.head, skin, head);
  { const f = mk(BODY.face, eyes, head); f.castShadow = false; f.renderOrder = 1; }
  // Braços (pivô no ombro): manga dobrada no cotovelo, antebraço e mão
  const armL = new THREE.Group(); armL.position.set(-0.2, 0.54, 0); torso.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.2, 0.54, 0); torso.add(armR);
  [armL, armR].forEach((A, i) => {
    mk(BODY.sleeve[i], cloth, A);
    const E = new THREE.Group(); E.position.y = ELBOW_Y; A.add(E); A.userData.elbow = E;
    mk(BODY.fore[i], skin, E);
  });

  const model = { root, legL, legR, armL, armR, torso, head, hipY: HIP,
    kneeL: legL.userData.knee, kneeR: legR.userData.knee, elbowL: armL.userData.elbow, elbowR: armR.userData.elbow,
    thighLen: -KNEE_Y, shinLen: HIP + KNEE_Y, handY: HAND_Y - ELBOW_Y, // handY: mão a partir do cotovelo
    mats: { skin, cloth, pants, eyes } }; // eyes: cor dos olhos (character/look.js)
  wantOf(model);
  registerRig(model);
  return model;
}
const SHOE = new THREE.MeshStandardMaterial({ color: 0x2b2521, roughness: 0.6, vertexColors: true }); // um só para todos

// Personagem controlável (jogador, boneco de treino, inimigos humanos): o mesmo controlador serve
// para todos; quem muda é quem dá o input (teclado, IA). opts.model: cores do boneco.
export class Player {
  constructor(colliders = [], opts = {}) {
    this.colliders = colliders;
    this.speedScale = 1;      // multiplicador de velocidade de caminhada/corrida
    this.gravity = GRAVITY;
    this.tune = opts.tune || BASE_TUNE; // { walk, run, jump } (jogadores: PLAYER_TUNE)
    this.model = buildModel(opts.model);
    // colisor próprio (outros esbarram nele; ele mesmo ignora o seu)
    this.selfCollider = opts.collider === false ? null : { x: 0, y: 0, z: 0, r: RADIUS + 0.05, h: 1.8, dyn: true, body: true };
    if (this.selfCollider) colliders.push(this.selfCollider);
    // virar para um ângulo fixo em vez da direção do movimento (alvo travado: anda de lado)
    this.faceTarget = null;
    this.object = this.model.root;
    const sp = opts.position || { x: 0, z: 0 };
    this.position = new THREE.Vector3(sp.x, terrainHeight(sp.x, sp.z), sp.z);
    this.velocity = new THREE.Vector3();
    this.facing = 0;          // ângulo Y (modelo olha para +Z)
    this.grounded = true;
    this.airT = 0;            // tempo no ar (s)
    this.walkPhase = 0;
    this.jumpBuffer = 0;      // pulo apertado logo antes de tocar o chão
    this.coyote = 0;          // pulo logo após sair do chão
    // Voo (tecla F liga/desliga): Espaço sobe, C/Ctrl desce, Shift acelera
    this.flying = false;
    this.fly = { speed: 14, fastSpeed: 34, vertical: 10, maxHeight: 900, collideBelow: 7 };
    // Queda rápida (moves/dive.js liga): no ar, segurar Ctrl/C puxa para baixo; no chão, onDiveLand
    this.dive = null;         // configurações (dive.settings) ou null = desligado
    this.diving = false;
    this.onDiveLand = null;   // (corpo, velocidade da queda)
    this.landEvent = null;    // { kind: 'dive' | 'jump', n, speed }: última aterrissagem forte (o modelo importado toca a animação)
    this.object.position.copy(this.position);
    // Ação em andamento (poderes, golpes): pose por cima da animação normal
    // { dur, pose(model, t, w), lockMove, face (ângulo ou função), drive(t) -> velocidade {x,z} no mundo,
    //   blendIn, blendOut (s) }
    this.action = null;
    this.thrown = 0;      // segundos em que um arremesso ainda conta como "projétil" (bater forte = impacto)
    this.crashMin = 12;   // velocidade mínima (m/s) para o impacto
    this.onCrash = null;
    this.skipCol = null;  // (colisor) → bate nele? Usado pelo salto do Kheigar que precisa passar por uma marquise
    // ao bater em algo, tira a parte da velocidade que entra no obstáculo
    this._onPush = (n, c) => {
      const vn = this.velocity.x * n.nx + this.velocity.z * n.nz;
      if (vn < 0) {
        if (this.plow && c?.mapObj && this.plow.cv.breakable(c.mapObj)) return; // já atravessando (2ª passada da colisão)
        // arremessado e bateu forte numa parede: avisa (fighter.js faz o impacto)
        if (this.thrown > 0 && -vn >= this.crashMin) {
          // forte o bastante contra algo do mapa que quebra: atravessa destruindo (não para, não perde o arremesso)
          const cv = this.colliders._carver;
          if (!this.plow && c?.mapObj && cv?.canPlow(c.mapObj, -vn)) {
            this.startPlow();
            this.onCrash?.({ kind: 'wall', speed: -vn, nx: n.nx, ny: 0, nz: n.nz, x: this.position.x - n.nx * RADIUS, y: this.position.y + 1, z: this.position.z - n.nz * RADIUS, plow: true });
            return;
          }
          this.thrown = 0;
          const destructible = !!(c && c.house && c.house.health > 0.15); // casa: não para (ela quebra)
          this.onCrash?.({ kind: 'wall', speed: -vn, nx: n.nx, ny: 0, nz: n.nz, x: this.position.x - n.nx * RADIUS, y: this.position.y + 1, z: this.position.z - n.nz * RADIUS, destructible });
          if (!destructible) { this.stopDead(); return; }
        }
        this.velocity.x -= vn * n.nx; this.velocity.z -= vn * n.nz;
      }
    };
  }

  // ---------- atravessar destruindo (arremessado forte contra prédios/objetos do mapa) ----------
  // Enquanto atravessa: as colisões do que quebra são ignoradas e, a cada ~0,7 m andados, uma esfera é
  // cavada em volta do corpo (src/map/carve.js plowAt). Cada metro de parede quebrada tira velocidade;
  // devagar demais (ou bateu em algo que não quebra / no chão) ele para e as colisões novas valem na hora.
  startPlow() {
    this.plow = plowStart(this.colliders._carver, this.position, this.velocity);
    this.plow.act = this.action;
    this._plowFilter ??= (c) => !(c.mapObj && this.plow && this.plow.cv.breakable(c.mapObj));
  }
  endPlow() {
    const p = this.plow;
    if (!p) return;
    this.plow = null;
    plowEnd(p);
    this.plowEnd = p; // a ação que estava empurrando continua com a velocidade reduzida
  }
  plowStep() { plowStep(this.plow, this.position, this.velocity); }

  // para de vez (bateu forte): zera a velocidade e o empurrão da ação em andamento
  stopDead() {
    this.velocity.set(0, 0, 0);
    if (this.action && this.action.drive) this.action.drive = () => ({ x: 0, z: 0, accel: 60 });
  }

  // lentidão (combat/slow.js): body.slow = { k, t }
  slowMul(dt) {
    if (!this.slow) return 1;
    if ((this.slow.t -= dt) <= 0) { this.slow = null; return 1; }
    return this.slow.k;
  }

  playAction(a) {
    this.action = { t: 0, ...a };
    if (!a.power && this.powerTag) { this.action.power = this.powerTag.id; this.action.anim = this.powerTag.anim; } // qual skill está sendo usada (o modelo importado toca a animação dela)
  }

  // Posição da mão no mundo (side: 'L' ou 'R')
  handPos(side = 'R', out = new THREE.Vector3()) {
    // modelo importado (playerdef/skin.js): o osso da mão marcado no editor
    const sk = this.model.skinHand?.[side];
    if (sk) return sk.getWorldPosition(out);
    const m = this.model, el = side === 'L' ? m.elbowL : m.elbowR;
    const arm = el || (side === 'L' ? m.armL : m.armR);
    arm.updateWorldMatrix(true, false);
    return arm.localToWorld(out.set(0, el ? m.handY : -0.68, 0));
  }

  applyAction(dt) {
    // giros que a animação normal não usa voltam ao neutro sozinhos
    const tr = this.model.torso.rotation, kd = 1 - Math.exp(-10 * dt);
    tr.y -= tr.y * kd; tr.z -= tr.z * kd;
    const a = this.action;
    // pose que tomba o corpo (combat/anim: fall) volta ao normal; a pose reaplica se ainda estiver tocando
    if (this.model._tilt) { this.model._tilt = false; this.object.rotation.x = 0; }
    if (!a) return;
    a.t += dt;
    const face = typeof a.face === 'function' ? a.face() : a.face;
    if (face !== undefined && face !== null) {
      const diff = Math.atan2(Math.sin(face - this.facing), Math.cos(face - this.facing));
      this.facing += diff * (1 - Math.exp(-(a.turn || 18) * dt));
      this.object.rotation.y = this.facing;
    }
    // entra e sai suave
    const w = Math.min(1, a.t / (a.blendIn ?? 0.08), (a.dur - a.t) / (a.blendOut ?? 0.18));
    if (w > 0) a.pose(this.model, a.t, Math.max(0, w));
    if (a.t >= a.dur) this.action = null;
  }

  // habilidades da árvore (src/skilltree/): 'dash', 'superJump' e 'fastFall'. skillCheck(k) vem de fora; sem ele vale tudo (NPCs)
  canSkill(k) { return this.skillCheck ? this.skillCheck(k) !== false : true; }

  // input: { forward, right, run, jump } ; camYaw: yaw da câmera
  update(dt, input, camYaw) {
    // agarrado (combat/grab.js): vai junto com a mão de quem segura, sem física nem controle
    if (this.heldBy) {
      if (this.plow) this.endPlow();
      followHolder(this, dt);
      if (this.selfCollider) { this.selfCollider.x = 1e6; }
      this.model.torso.position.y = HIP;
      this.applyAction(dt);
      if (this.model.kneeL) finishRig(this.model);
      return;
    }
    // pressionado contra o chão (combat/press.js): não pula, não voa, não corre e cai de vez
    if (this.weighT > 0) {
      this.weighT -= dt;
      this.flying = false; this.jumpCharge = 0;
      input = { ...input, run: false, jump: false, jumpHeld: false, chargeJump: false, flyToggle: false };
      if (!this.grounded) this.velocity.y = Math.min(this.velocity.y, 0) - 70 * dt;
    }
    // dono de um campo pesado (powers/custom/field.js): anda devagar, sem correr, dar dash, super pulo nem voar
    if (this.anchorT > 0) {
      this.anchorT -= dt;
      this.flying = false; this.jumpCharge = 0;
      input = { ...input, run: false, jumpHeld: false, chargeJump: false, flyToggle: false };
    }
    this.lastInput = input; // o combate lê (Shift + pesado = investida)
    this.camYaw = camYaw; // direção da câmera (ex.: segurando alguém, o corpo olha para onde a câmera olha)
    if (this.action && this.action.lockMove) input = { ...input, forward: 0, right: 0, jump: this.action.allowJump ? input.jump : false, jumpHeld: this.action.allowJump ? input.jumpHeld : false };
    else if (this.action && this.action.walkOnly) input = { ...input, walkOnly: true }; // anda devagar (ex.: segurando alguém), mas pode pular (inclusive o pulo forte)
    if (this.selfCollider) { this.selfCollider.x = this.position.x; this.selfCollider.y = this.position.y; this.selfCollider.z = this.position.z; }
    this._update(dt, input, camYaw);
    this.applyAction(dt);
    if (this.weighT > 0 || this.pressK > 0.01) this.pressPose(dt);
    if (this.model.kneeL) finishRig(this.model);
  }

  // corpo curvado pelo peso (joelhos dobram sozinhos: anim/gait.js)
  pressPose(dt) {
    const k = this.pressK = (this.pressK || 0) + ((this.weighT > 0 && this.grounded ? 1 : 0) - (this.pressK || 0)) * (1 - Math.exp(-9 * dt)), m = this.model;
    const L = (o, a, v) => { o[a] += (v - o[a]) * k * 0.85; }, tr = Math.sin(performance.now() * 0.05) * 0.025;
    m.torso.position.y -= 0.2 * k;
    L(m.torso.rotation, 'x', 0.62 + tr);
    if (!this.action) { L(m.armL.rotation, 'x', -0.75); L(m.armR.rotation, 'x', -0.75); L(m.armL.rotation, 'z', -0.22 + tr); L(m.armR.rotation, 'z', 0.22 + tr); }
  }

  _update(dt, input, camYaw) {
    if (input.flyToggle) {
      this.flying = !this.flying;
      this.diving = false;
      if (this.flying) { this.velocity.y = Math.max(this.velocity.y, 4); this.grounded = false; }
    }
    if (this.flying) return this.updateFlying(dt, input, camYaw);
    // Direção relativa à câmera
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let mx = fx * input.forward + rx * input.right;
    let mz = fz * input.forward + rz * input.right;
    const len = Math.hypot(mx, mz);
    if (len > 1e-4) { mx /= len; mz /= len; }

    // dash no ar: Shift apertado (não segurado) com o corpo solto no ar
    if (this.grounded) this.airDashes = 0;
    // freio: quando o dash acaba, tira brakeForce (0..1) do impulso somado, ao longo de brakeTime segundos
    if (this.dashT > 0) { this.dashT -= dt; if (this.dashT <= 0 && this.dashAdd && AIR_DASH.brakeForce > 0) this.dashBrake = { x: this.dashAdd.x * AIR_DASH.brakeForce, z: this.dashAdd.z * AIR_DASH.brakeForce, left: Math.max(0.02, AIR_DASH.brakeTime) }; if (this.dashT <= 0) { this.dashAdd = null; this.dashSince = 0; } }
    if (this.grounded) this.dashSince = null; else if (this.dashSince != null) this.dashSince += dt;
    this.dashCd = Math.max(0, (this.dashCd || 0) - dt);
    if (this.powerTag && (this.powerTag.t -= dt) <= 0) this.powerTag = null;
    const bk = this.dashBrake;
    if (bk) {
      if (this.grounded) this.dashBrake = null;
      else { const k = Math.min(1, dt / bk.left); this.velocity.x -= bk.x * k; this.velocity.z -= bk.z * k; bk.x *= 1 - k; bk.z *= 1 - k; bk.left -= dt; if (bk.left <= 1e-4) this.dashBrake = null; }
    }
    if (AIR_DASH.enabled && this.canSkill('dash') && !this.grounded && this.dashCd <= 0 && this.heightAboveGround >= AIR_DASH.minHeight && input.run && !this._runPrev && !input.walkOnly && (this.airDashes || 0) < AIR_DASH.count && !(this.action && this.action.lockMove) && !(this.jumpCharge > 0)) {
      const ff = AIR_DASH.noDir >= 0.5 ? Math.sin(this.facing) : fx, fz2 = AIR_DASH.noDir >= 0.5 ? Math.cos(this.facing) : fz;
      const dx = len > 1e-4 ? mx : ff, dz = len > 1e-4 ? mz : fz2, dl = Math.hypot(dx, dz) || 1;
      const sp = AIR_DASH.speed * (this.dashMul || 1);
      const ox = this.velocity.x, oz = this.velocity.z;
      this.velocity.x += dx / dl * sp; this.velocity.z += dz / dl * sp; // soma à velocidade atual
      if (AIR_DASH.maxSpeed > 0) { const hs = Math.hypot(this.velocity.x, this.velocity.z); if (hs > AIR_DASH.maxSpeed) { this.velocity.x *= AIR_DASH.maxSpeed / hs; this.velocity.z *= AIR_DASH.maxSpeed / hs; } }
      this.dashAdd = { x: this.velocity.x - ox, z: this.velocity.z - oz };
      if (AIR_DASH.lift) this.velocity.y += AIR_DASH.lift * (this.dashMul || 1);
      this.dashT = AIR_DASH.time * (1 + (Math.max(1, this.dashMul || 1) - 1) * AIR_DASH.timeAgi);
      this.dashCd = AIR_DASH.cooldown; this.airDashes = (this.airDashes || 0) + 1;
      if (AIR_DASH.faceDir) this.facing = Math.atan2(dx, dz);
      this.onAirDash?.(this, { x: dx / dl, z: dz / dl, speed: sp });
    }
    this._runPrev = !!input.run;

    // atributo Velocidade (progress.js) só muda a corrida
    const speed = (input.run && !input.walkOnly ? this.tune.run * (this.runMul || 1) : this.tune.walk) * this.speedScale * this.slowMul(dt) * (this.jumpCharge > 0 && this.grounded ? HIGH_JUMP.slow : 1);
    let tx = len > 1e-4 ? mx * speed : 0;
    let tz = len > 1e-4 ? mz * speed : 0;
    // ação que move o corpo (avanço de golpe, esquiva, recuo ao apanhar)
    const drv = this.action && this.action.drive ? this.action.drive(this.action.t) : null;
    let acc = ACCEL;
    if (drv) {
      tx = drv.x; tz = drv.z; acc = drv.accel || 40;
      // atravessou paredes: o empurrão do arremesso perdeu força (vale até a ação acabar)
      const pl = this.plow || this.plowEnd;
      if (pl && pl.act === this.action && pl.mul < 1) { tx *= pl.mul; tz *= pl.mul; }
    }
    const dashing = this.dashT > 0 && !this.grounded;

    // Aproximação exponencial (independente de framerate)
    // depois do dash o atrito do ar volta aos poucos (rampa suave), em vez de voltar de uma vez
    let soft = 1;
    if (!this.grounded && !drv && this.dashSince != null && AIR_DASH.endSoft > 0) {
      const u = Math.min(1, this.dashSince / AIR_DASH.endSoft), s = u * u * (3 - 2 * u);
      soft = AIR_DASH.glide + (1 - AIR_DASH.glide) * s;
    }
    const k = dashing ? 0 : 1 - Math.exp(-acc * (this.grounded || drv ? 1 : AIR_CONTROL) * soft * dt); // dash: o impulso não é freado
    this.velocity.x += (tx - this.velocity.x) * k;
    this.velocity.z += (tz - this.velocity.z) * k;
    // esmagado (press.js): nenhum avanço de golpe, agarrão, salto ou empurrão passa da caminhada lenta
    if (this.weighT > 0) {
      const cap = this.tune.walk * this.speedScale * (this.slow?.k ?? 1), hs = Math.hypot(this.velocity.x, this.velocity.z);
      if (hs > cap) { this.velocity.x *= cap / hs; this.velocity.z *= cap / hs; }
    }

    // Rotação suave: para o alvo travado (anda de lado) ou para a direção do movimento
    if (this.faceTarget !== null && !(this.action && this.action.face !== undefined)) {
      const diff = Math.atan2(Math.sin(this.faceTarget - this.facing), Math.cos(this.faceTarget - this.facing));
      this.facing += diff * (1 - Math.exp(-TURN_SPEED * dt));
    } else if (len > 1e-4 && !(this.action && this.action.face !== undefined)) {
      const target = Math.atan2(mx, mz);
      let diff = target - this.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.facing += diff * (1 - Math.exp(-TURN_SPEED * dt));
    }

    // Pulo (com buffer e coyote time para não "perder" o pulo)
    // carregando o super pulo (Shift + Espaço no chão): agacha; soltar = pula com a força acumulada
    const superJump = HIGH_JUMP.enabled && this.canSkill('superJump');
    const canCharge = superJump && HIGH_JUMP.charge && !this.flying && this.grounded && !(this.action && this.action.lockMove);
    let release = false, strong = false;
    const held = input.jumpHeld ?? input.jump; // segurando Espaço / botão (o 'jump' normal é só o aperto)
    const permit = input.chargeJump ?? input.run; // Shift no teclado; no celular segurar o botão basta
    if (canCharge && permit && ((input.jump && held) || (held && this.jumpHold > 0))) {
      // segurando: só depois de holdDelay vira carga (um toque rápido é pulo normal)
      this.jumpHold = (this.jumpHold || 0) + dt;
      const over = this.jumpHold - HIGH_JUMP.holdDelay;
      this.jumpCharge = over > 0 ? Math.min(1, Math.max(0.001, over / Math.max(0.1, HIGH_JUMP.chargeTime))) : 0;
      input = { ...input, jump: false, run: false }; // agachado: quase parado (velocidade reduzida abaixo)
    } else if (this.jumpHold > 0) {
      if (canCharge) { release = true; strong = this.jumpCharge > 0; } else this.jumpCharge = 0;
      this.jumpHold = 0;
    }
    if (!canCharge && !held) this.jumpHold = 0;
    this.jumpBuffer = input.jump || release ? 0.12 : Math.max(0, this.jumpBuffer - dt);
    this.coyote = this.grounded ? 0.1 : Math.max(0, this.coyote - dt);
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      const ch = release && strong ? this.jumpCharge : 0;
      // toque rápido = pulo normal; segurar além de holdDelay = pulo forte; Shift sem segurar (sem carga) = pulo forte básico
      let hj = superJump && !this.flying && (strong || (!release && input.run && !HIGH_JUMP.charge)) ? HIGH_JUMP.mul * Math.sqrt(this.jumpMul || 1) : 1; // raiz: jumpMul multiplica a ALTURA
      if (release && strong) hj *= 1 + (HIGH_JUMP.chargeMul / HIGH_JUMP.mul - 1) * ch;
      this.velocity.y = this.tune.jump * hj;
      this.highJumped = hj > 1;
      this.jumpSlam = ch; this.slamAir = 0; this.jumpCharge = 0;
      // impacto também na saída do chão (metade da força da queda)
      if (release && strong && HIGH_JUMP.takeoff > 0 && ch >= Math.max(HIGH_JUMP.impactFrom, HIGH_JUMP.takeoffFrom)) {
        const full = HIGH_JUMP.impactMin + (HIGH_JUMP.impactMax - HIGH_JUMP.impactMin) * ch, base = 14;
        this.onDiveLand?.(this, base + (full - base) * HIGH_JUMP.takeoff);
      }
      this.grounded = false;
      this.jumpBuffer = 0;
      this.coyote = 0;
    }

    // Gravidade e integração (uma ação pode fazer o personagem levitar: action.levitate = altura)
    const lev = this.action && this.action.levitate ? this.action.levitate(this.action.t) : 0;
    if (lev > 0) {
      const gy = groundAt(this.position.x, this.position.z, this.position.y);
      this.velocity.y = (gy + lev - this.position.y) * 5;
      this.grounded = false;
    } else this.velocity.y -= GRAVITY * dt;
    // queda rápida: no ar, sem voar, segurando "descer" (Ctrl/C)
    const dv = this.dive;
    if (dv && dv.enabled && !this.grounded && lev <= 0 && input.down && !drv && this.canSkill('fastFall')) {
      this.diving = true;
      this.velocity.y = Math.max(-dv.maxSpeed, Math.min(this.velocity.y, 0) - dv.accel * dt);
    }
    if (this.diving && !(dv && dv.enabled)) this.diving = false;
    const fallSpeed = -this.velocity.y;
    if (this.thrown > 0) this.thrown = Math.max(0, this.thrown - dt);
    const wasAir = !this.grounded;

    // Colisão com o mundo (pedras, árvores, casas, cercas, NPCs) levando a altura em conta:
    // pulando por cima de algo baixo ele passa, e pode ficar em pé em cima.
    // Arremessado (rápido): anda em passos menores que o corpo, para não atravessar parede fina sem bater.
    const travel = this.velocity.length() * dt;
    const steps = (this.thrown > 0 || this.plow) && travel > RADIUS ? Math.min(16, Math.ceil(travel / RADIUS)) : 1;
    const info = (this._floorInfo ??= { c: null });
    let floorY = 0;
    for (let s = 0; s < steps; s++) {
      const prevY = this.position.y;
      this.position.addScaledVector(this.velocity, dt / steps);
      if (this.plow) this.plowStep();
      floorY = resolve(this.colliders, this.position, RADIUS, { onPush: this._onPush, skip: this.selfCollider, prevY, info, filter: this.plow ? this._plowFilter : this.skipCol || null });
      if (info.ceil && this.velocity.y > 0) this.velocity.y = 0; // bateu a cabeça no teto
      if (steps > 1 && this.position.y <= floorY) { this.position.y = floorY; break; } // chegou no chão: o resto é a aterrissagem
    }
    // caiu forte em cima de algo que quebra (telhado, laje): atravessa para baixo destruindo
    let plowDown = false;
    if (this.thrown > 0 && wasAir && !this.plow && this.position.y <= floorY && info.c?.mapObj && this.colliders._carver?.canPlow(info.c.mapObj, fallSpeed)) {
      this.startPlow(); plowDown = true;
      this.onCrash?.({ kind: 'ground', speed: fallSpeed, nx: 0, ny: 1, nz: 0, x: this.position.x, y: floorY, z: this.position.z, plow: true });
    }
    if (this.plow) {
      this.plow.time += dt;
      if (!plowDown && (this.velocity.length() < this.plow.cv.settings.plowStop || this.plow.time > 4)) this.endPlow();
    }

    // Limites do mundo
    this.position.x = THREE.MathUtils.clamp(this.position.x, -WORLD_HALF, WORLD_HALF);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -WORLD_HALF, WORLD_ZMAX);

    // Chão: encaixa no terreno; em descidas mantém o pé no chão
    const groundY = floorY;
    const snap = lev <= 0 && this.grounded && this.velocity.y <= 0 && this.position.y - groundY < 0.35;
    if (lev > 0) {
      this.grounded = false;
      if (this.position.y < groundY) this.position.y = groundY;
    } else if (!plowDown && (this.position.y <= groundY || snap)) {
      this.position.y = groundY;
      if (this.plow) this.endPlow(); // atravessando, chegou no chão (que não quebra): para
      if (this.thrown > 0 && wasAir) {
        const sp = Math.hypot(this.velocity.x, this.velocity.z, Math.min(0, this.velocity.y));
        this.thrown = 0;
        if (sp >= this.crashMin) { this.onCrash?.({ kind: 'ground', speed: sp, nx: 0, ny: 1, nz: 0, x: this.position.x, y: groundY, z: this.position.z }); this.stopDead(); }
      }
      this.velocity.y = 0;
      this.grounded = true;
      if (this.diving) { this.diving = false; this.jumpSlam = 0; this.landEvent = { kind: 'dive', n: (this.landEvent?.n || 0) + 1, speed: fallSpeed }; this.onDiveLand?.(this, fallSpeed); }
      else if (this.jumpSlam > 0 && this.slamAir > 0.15) {
        // pulo carregado: só faz impacto se chegou no chão caindo rápido (pulo baixo não estremece nada)
        const c = this.jumpSlam; this.jumpSlam = 0;
        const k = landImpact(fallSpeed, c);
        if (k >= 0 && c >= HIGH_JUMP.impactFrom) {
          this.landEvent = { kind: 'jump', n: (this.landEvent?.n || 0) + 1, speed: c };
          this.onDiveLand?.(this, HIGH_JUMP.impactMin + (HIGH_JUMP.impactMax - HIGH_JUMP.impactMin) * k);
        }
      }
    } else {
      this.grounded = false;
    }
    this.airT = this.grounded ? 0 : this.airT + dt;

    this.object.position.copy(this.position);
    this.object.rotation.y = this.facing;
    this.animate(dt);
  }

  updateFlying(dt, input, camYaw) {
    const f = this.fly;
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let mx = fx * input.forward + rx * input.right;
    let mz = fz * input.forward + rz * input.right;
    const len = Math.hypot(mx, mz);
    if (len > 1e-4) { mx /= len; mz /= len; }
    const sp = input.run ? f.fastSpeed : f.speed;
    const target = new THREE.Vector3(len > 1e-4 ? mx * sp : 0, (input.up - input.down) * f.vertical * (input.run ? 1.8 : 1), len > 1e-4 ? mz * sp : 0);
    // golpe no ar: o avanço do golpe (drive) também vale voando
    const drv = this.action && this.action.drive ? this.action.drive(this.action.t) : null;
    if (drv) { target.x = drv.x; target.z = drv.z; }
    this.velocity.lerp(target, 1 - Math.exp(-(drv ? Math.min(drv.accel || 40, 20) : 4) * dt));
    if (len > 1e-4) {
      let diff = Math.atan2(mx, mz) - this.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.facing += diff * (1 - Math.exp(-8 * dt));
    }
    const prevY = this.position.y;
    this.position.addScaledVector(this.velocity, dt);
    // perto do chão ainda colide (casas, árvores); lá no alto passa por cima de tudo
    let onTop = -Infinity;
    if (this.heightAboveGround < f.collideBelow) {
      onTop = resolve(this.colliders, this.position, RADIUS, { step: 0, onPush: this._onPush, skip: this.selfCollider, prevY, info: (this._flyInfo ??= {}) });
      if (this._flyInfo.ceil && this.velocity.y > 0) this.velocity.y = 0;
    }
    this.position.x = THREE.MathUtils.clamp(this.position.x, -WORLD_HALF, WORLD_HALF);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -WORLD_HALF, WORLD_ZMAX);
    const groundY = groundAt(this.position.x, this.position.z, this.position.y);
    // descendo voando em cima de um bloco: para no topo dele em vez de ser empurrado para o lado
    const standY = Math.max(groundY, onTop);
    if (this.position.y < standY) { this.position.y = standY; this.velocity.y = Math.max(0, this.velocity.y); }
    if (this.position.y > groundY + f.maxHeight) { this.position.y = groundY + f.maxHeight; this.velocity.y = Math.min(0, this.velocity.y); }
    this.grounded = false;
    this.object.position.copy(this.position);
    this.object.rotation.y = this.facing;
    this.animateFlying(dt);
  }

  animateFlying(dt) { // poses em anim/flight.js
    const v = this.velocity, s = this.flyAnim || (this.flyAnim = {});
    flight(this.model, s, dt, { vx: v.x, vy: v.y, vz: v.z, facing: this.facing, speed: this.fly.speed, fastSpeed: this.fly.fastSpeed, busy: !!this.action });
  }

  // cabeça volta a olhar para a frente depois de poses que a giram (rugido, poderes...)
  relaxHead(dt) {
    const h = this.model.head.rotation, k = 1 - Math.exp(-8 * dt);
    h.x -= h.x * k; h.y -= h.y * k; h.z -= h.z * k;
  }

  animate(dt) {
    const me = this.model; if (me.elbowL) { const d = Math.exp(-12 * dt); me.elbowL.rotation.z *= d; me.elbowR.rotation.z *= d; if (me.wrist) setWrist(me, me.wrist * d); if (me.chest) setChest(me, me.chest * d); if (this.flyAnim) this.flyAnim.chest = 0; if (this.flyAnim) this.flyAnim.palm = 0; } // abertos só no voo
    if (this.flyAnim) this.flyAnim.gap = true; // o próximo voo começa sem a curva e o freio do anterior
    if (this.jumpSlam > 0 && !this.grounded) this.slamAir = (this.slamAir || 0) + dt;
    const m = this.model;
    const g = this.gait || (this.gait = {});
    const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    // giro (curva) e aceleração para frente: o corpo deita na curva e inclina ao arrancar/frear
    const dF = Math.atan2(Math.sin(this.facing - (g.face ?? this.facing)), Math.cos(this.facing - (g.face ?? this.facing)));
    g.face = this.facing;
    const fwd = this.velocity.x * Math.sin(this.facing) + this.velocity.z * Math.cos(this.facing);
    const acc = dt > 0 ? (fwd - (g.fwd ?? fwd)) / dt : 0;
    g.fwd = fwd;
    g.accS = (g.accS ?? 0) + (acc - (g.accS ?? 0)) * (1 - Math.exp(-6 * dt));
    gait(m, g, dt, { speed: hSpeed, runSpeed: this.tune.run * this.speedScale, grounded: this.grounded, vy: this.velocity.y,
      turn: dt > 0 ? dF / dt : 0, accel: g.accS });
    if (!this.grounded && this.diving) { // queda rápida: um joelho para cima, punhos fechados acima da cabeça
      const k = 1 - Math.exp(-10 * dt), W = m.want;
      m.legL.rotation.x += (-1.1 - m.legL.rotation.x) * k;
      m.legR.rotation.x += (0.15 - m.legR.rotation.x) * k;
      m.armL.rotation.x += (-2.6 - m.armL.rotation.x) * k;
      m.armR.rotation.x += (-2.6 - m.armR.rotation.x) * k;
      m.torso.rotation.x += (0.35 - m.torso.rotation.x) * k;
      W.kneeL = 1.6; W.kneeR = 0.3; W.elbowL = W.elbowR = 1.2; W.lockE = 1;
    }
    // setup do super pulo: agachado (os joelhos dobram sozinhos), braços para trás, cada vez mais tenso
    if (this.jumpCharge > 0 && this.grounded) {
      const c = this.jumpCharge, k2 = 1 - Math.exp(-14 * dt);
      m.legL.rotation.x += (-0.25 * c - m.legL.rotation.x) * k2; m.legR.rotation.x += (0.1 * c - m.legR.rotation.x) * k2;
      m.armL.rotation.x += (0.9 * c - m.armL.rotation.x) * k2; m.armR.rotation.x += (0.9 * c - m.armR.rotation.x) * k2;
      m.torso.rotation.x += (0.6 * c - m.torso.rotation.x) * k2;
      m.torso.position.y = HIP - 0.34 * c + Math.sin(performance.now() * 0.05) * 0.012 * c; // treme de tensão
    }
  }

  get heightAboveGround() {
    return this.position.y - groundAt(this.position.x, this.position.z, this.position.y);
  }
}
