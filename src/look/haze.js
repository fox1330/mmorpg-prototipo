import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Névoa de distância: curva suave (perto quase nada, longe some no horizonte) e azulada no meio do
// caminho, para os planos ficarem separados como numa pintura. Vale para todo material com fog.
// Chamar UMA vez, antes de criar o renderizador compilar qualquer coisa.
// ---------------------------------------------------------------------------
export function installHaze() {
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  #else
    float fogT = max(0.0, vFogDepth - fogNear) / max(1.0, fogFar - fogNear);
    float fogFactor = 1.0 - exp(-pow(fogT, 1.25) * 2.7);
    vec3 fogC = mix(fogColor * vec3(0.7, 0.86, 1.12), fogColor, smoothstep(0.15, 0.9, fogFactor));
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogC, fogFactor );
  #endif
#endif`;
}
