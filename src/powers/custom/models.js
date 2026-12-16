import * as THREE from 'three';
import { AnimationMixer } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { loadCreatureAssets } from '../../creatures/view.js';

// ---------------------------------------------------------------------------
// Modelos 3D e animações importados para os poderes (só no navegador; layers.js carrega este arquivo
// quando precisa). Os arquivos ficam em assets/creatures/models (os mesmos das criaturas e do jogador).
//   preloadModels(def, base)          começa a carregar os modelos de um poder
//   makeModel(camada, base, pronto)   pronto({ root, update(dt), clips }) quando carregar
// O modelo sai com altura 1 (a camada escala) e com os pés em y = 0.
// ---------------------------------------------------------------------------
const assetsOf = (l, base) => loadCreatureAssets({ model: l.model, animFiles: l.anim ? [l.anim] : [], inPlace: true, base });

export function preloadModels(def, base = '') {
  for (const l of def.layers || []) if (l.geo === 'model' && l.model) assetsOf(l, base).catch((e) => console.warn('[poder] modelo:', l.model, e?.message || e));
}

const _b = new THREE.Box3(), _s = new THREE.Vector3(), _c = new THREE.Vector3();
export function makeModel(l, base, ready) {
  assetsOf(l, base).then((a) => {
    const inner = clone(a.template), root = new THREE.Group();
    inner.updateMatrixWorld(true);
    _b.setFromObject(inner); _b.getSize(_s); _b.getCenter(_c);
    const k = 1 / Math.max(1e-4, _s.y);
    const fit = new THREE.Group();
    fit.scale.setScalar(k); fit.position.set(-_c.x * k, -_b.min.y * k, -_c.z * k);
    fit.add(inner); root.add(fit);
    let mixer = null, act = null;
    const clip = (l.clip && a.clips.find((c) => c.name === l.clip)) || a.clips[0];
    if (clip) {
      mixer = new AnimationMixer(inner);
      act = mixer.clipAction(clip);
      if (!l.animLoop) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; }
      act.play();
    }
    ready({ root, inner, update(dt) { mixer?.update(dt * l.animSpeed); }, clips: a.names });
  }).catch((e) => console.warn('[poder] modelo:', l.model, e?.message || e));
}
