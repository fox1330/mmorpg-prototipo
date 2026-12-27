import * as THREE from 'three';
import { CHARACTER_DEFAULTS } from './defaults.js';
import { UNIFORM, hairGeo, hairMaterial, uniformMaterial, goldMaterial } from '../look/body.js';
import { dress, outfitBase } from '../wardrobe/dress.js';
import { normalizeWear } from '../wardrobe/items.js';

// ---------------------------------------------------------------------------
// Aparência do personagem no boneco (buildModel do player.js): pele, olhos, cabelo,
// camisa e calça, mais a roupa comprada (c.wear = { r, c }: src/wardrobe/). Serve para o jogador no jogo e para a prévia da tela de criação.
//   applyCharacterLook(model, personagem, settings)
// O cabelo é a malha 'charHair' presa na cabeça; as peças são userData.base (a transformação
// esconde junto com o corpo). Chamar de novo troca tudo.
// ---------------------------------------------------------------------------
export function applyCharacterLook(model, c, s = CHARACTER_DEFAULTS) {
  if (!model || !c) return;
  const mats = model.mats, wear = normalizeWear(c.wear), under = outfitBase(wear.r);
  if (mats) {
    mats.skin.color.set(c.skin);
    mats.cloth.color.set(under?.shirt || s.shirt);
    mats.pants.color.set(under?.pants || s.pants);
    mats.eyes?.color.set(c.eyes);
  }
  const head = model.head;
  if (!head) return;
  const shown = head.children.find((o) => o.isMesh && o.userData.base)?.visible ?? true; // transformado: nasce escondido
  const put = (geo, mat, parent, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = name === 'charHair'; m.receiveShadow = true; /* o uniforme fica colado no corpo: a sombra é a dele */ m.userData.base = true; m.visible = shown; parent.add(m); return m; };
  // uniforme: dragonas, colarinho, cinto com bolsas, luvas e botas (sai quando veste outra roupa)
  if (!under !== !!head.userData.uniform) {
    for (const o of head.userData.uniform || []) o.removeFromParent();
    head.userData.uniform = null;
    if (!under) {
      const um = uniformMaterial(), gm = goldMaterial();
      head.userData.uniform = [put(UNIFORM.torso, um, model.torso, 'uniforme'), put(UNIFORM.gold, gm, model.torso, 'uniforme'),
        put(UNIFORM.patch, um, model.armR, 'uniforme'), put(UNIFORM.crest, gm, model.armR, 'uniforme'),
        ...[model.elbowL, model.elbowR].map((e, i) => put(UNIFORM.glove[i], um, e, 'uniforme')),
        ...[model.kneeL, model.kneeR].map((e) => put(UNIFORM.boot, um, e, 'uniforme'))];
    }
  }
  dress(model, wear);
  // cabelo
  const old = head.getObjectByName('charHair');
  if (old) head.remove(old);
  const mat = head.userData.hairMat || (head.userData.hairMat = hairMaterial());
  mat.color.set(c.hairColor);
  const geo = hairGeo(c.hair);
  if (geo) put(geo, mat, head, 'charHair');
}
