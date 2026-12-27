import * as THREE from 'three';
import { OK_GLSL } from './safe.js';

// ---------------------------------------------------------------------------
// Estrutura fixa dos shaders: a quantidade de luzes e o tipo de sombra são SEMPRE os mesmos em toda qualidade
// gráfica; o que muda é só número (uniform). Assim trocar de gráficos, ou acender uma luz, nunca recompila nada
// (antes: 60 shaders novos de uma vez = jogo parado por vários segundos).
// Para não pagar por luz apagada, o cálculo dela é pulado no próprio shader:
//   • luz pontual com intensidade 0, ou longe demais do ponto: não entra na conta
//   • sombra: light.shadow.intensity = 0 → não lê o mapa · shadow.radius 0 → 4 leituras · 1 → 16 leituras (suave)
// Chamar UMA vez, antes de criar o renderizador compilar qualquer coisa (junto de installHaze).
// ---------------------------------------------------------------------------
const swap = (chunk, from, to) => {
  const s = THREE.ShaderChunk[chunk] = THREE.ShaderChunk[chunk].replace(/\r/g, '').replace(/\n[ \t]*(?=\n)/g, ''); // sem linhas vazias (a versão compacta do three.js já vem assim)
  if (!s.includes(from)) { console.warn('[shaders] trecho não encontrado em', chunk); return; }
  THREE.ShaderChunk[chunk] = s.replace(from, () => to);
};
export const GLARE = { max: 1.1 };
let done = false;
export function installSteadyShaders() {
  if (done) return; done = true;
  // material transparente de dois lados: o three.js desenhava cada peça duas vezes (fundo e frente) e refazia a conta
  // do shader dela duas vezes por quadro (vidros da cidade, brilhos dos poderes). Um desenho só mostra os dois lados.
  Object.defineProperty(THREE.Material.prototype, 'forceSinglePass', { get: () => true, set() {}, configurable: true });
  const L = 'lights_fragment_begin';
  swap(L, 'getPointLightInfo( pointLight, geometryPosition, directLight );',
    'if ( pointLight.color.r + pointLight.color.g + pointLight.color.b > 0.0 && ( pointLight.distance <= 0.0 || distance( pointLight.position, geometryPosition ) < pointLight.distance ) ) {\n\t\tgetPointLightInfo( pointLight, geometryPosition, directLight );');
  // o primeiro RE_Direct do trecho é o das luzes pontuais
  swap(L, 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n',
    'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n\t\t}\n');
  // reflexo direto do sol e das luzes: cresce até um limite (antes chegava a centenas no asfalto molhado e na água, e o
  // brilho tomava a tela em certos ângulos). GLARE.max = quanto brilha o ponto mais forte.
  THREE.ShaderChunk.lights_fragment_end += `
{ float gm = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b)); reflectedLight.directSpecular /= 1.0 + gm / ${GLARE.max.toFixed(2)}; }
`;
  // nenhum material do mundo escreve valor inválido (o espelho da rua tem mipmaps: um ponto ruim estragaria a poça inteira)
  THREE.ShaderChunk.common += OK_GLSL;
  swap('opaque_fragment', 'vec4( outgoingLight, diffuseColor.a )', 'vec4( ok3( outgoingLight ), diffuseColor.a )');
  const S = 'shadowmap_pars_fragment';
  // leitura sem derivada: pode ficar dentro de "if" de verdade (a placa pula o trecho)
  swap(S, 'return step( compare, unpackRGBAToDepth( texture2D( depths, uv ) ) );', 'return step( compare, unpackRGBAToDepth( textureLod( depths, uv, 0.0 ) ) );');
  swap(S, 'bool frustumTest = inFrustum && shadowCoord.z <= 1.0;\n\t\tif ( frustumTest ) {', `bool frustumTest = inFrustum && shadowCoord.z <= 1.0 && shadowIntensity > 0.0;
		if ( frustumTest && shadowRadius < 0.5 ) {
			vec2 uvS = shadowCoord.xy * shadowMapSize - 0.5, fS = fract( uvS ), tS = 1.0 / shadowMapSize; uvS = ( floor( uvS ) + 0.5 ) * tS;
			shadow = mix( mix( texture2DCompare( shadowMap, uvS, shadowCoord.z ), texture2DCompare( shadowMap, uvS + vec2( tS.x, 0.0 ), shadowCoord.z ), fS.x ),
				mix( texture2DCompare( shadowMap, uvS + vec2( 0.0, tS.y ), shadowCoord.z ), texture2DCompare( shadowMap, uvS + tS, shadowCoord.z ), fS.x ), fS.y );
		} else if ( frustumTest ) {`);
}
