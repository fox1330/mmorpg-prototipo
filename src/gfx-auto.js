// ---------------------------------------------------------------------------
// Qualidade automática: mantém o jogo fluido em qualquer computador, sem o jogador
// configurar nada.
//   1) resolução dinâmica: desenha em menos pixels quando o quadro fica pesado e volta
//      a subir quando sobra folga (quase não se nota, e é o que mais pesa na placa)
//   2) se mesmo na menor resolução continuar pesado, desce um nível de qualidade
//      (ex.: Cinematográfico → Equilibrado → Simples)
// Só mede com a aba visível e ignora travadas isoladas (carregamento, shaders).
// Trocar de nível no meio do jogo não compila shader nenhum (estrutura fixa: graphics.js e look/steady.js).
//
//   const auto = createAutoQuality({ gfx, levels: ['Simples', 'Equilibrado', 'Cinematográfico'] })
//   auto.start(nívelInicial)   · auto.frame(segundosReais)   · auto.stop()
//   auto.settings → alvo de FPS e limites (painel)
// ---------------------------------------------------------------------------
export function createAutoQuality({ gfx, levels }) {
  const settings = {
    targetFps: 55,     // abaixo disto (com folga) reduz
    minScale: 0.5,     // menor resolução (fração da tela)
    maxScale: 1,       // maior resolução
    step: 0.1,         // quanto muda por vez
  };
  const dpr = () => Math.min(devicePixelRatio || 1, 2);
  const state = { on: false, level: null, scale: 1, note: '', fixed: false }; // fixed: só mexe na resolução
  let jsAcc = 0; // tempo de processador no período: se é ele que segura o jogo, baixar a resolução não ajuda (só daria um tranco)
  let acc = 0, frames = 0, sinceChange = 0, warmup = 0, goodFor = 0;
  let bad = 0; // segundos ruins seguidos (um poder pesado sozinho não muda a qualidade)
  const hooks = { onLevel: null }; // nível baixou sozinho (perf.js guarda para a próxima vez)
  let failedScale = Infinity, failedAge = 0; // resolução que já se mostrou pesada (não tenta de novo logo)

  function setScale(s) {
    state.scale = Math.round(Math.min(settings.maxScale, Math.max(settings.minScale, s)) * 100) / 100;
    gfx.settings.pixelRatio = dpr() * state.scale;
    gfx.apply();
    sinceChange = 0; acc = 0; frames = 0;
  }
  function setLevel(name) {
    state.level = name; bad = 0;
    gfx.applyPreset(name);
    failedScale = Infinity;
    setScale(state.scale);
    warmup = 2; // shaders novos: espera antes de medir
  }

  function start(level) {
    state.on = true; state.fixed = false; settings.maxScale = 1; state.note = '';
    state.scale = 1;
    setLevel(levels.includes(level) ? level : levels[levels.length - 1]);
    warmup = 3;
  }
  function stop() { state.on = false; }
  // resolução dinâmica com a qualidade escolhida à mão: nunca passa de max nem troca de nível
  function holdScale(max) {
    state.on = true; state.fixed = true; state.level = null; state.note = '';
    settings.maxScale = max; state.scale = max; failedScale = Infinity; bad = goodFor = acc = frames = 0; warmup = 1.5;
  }

  function frame(dt, jsMs = 0) {
    if (!state.on || document.hidden) return;
    if (warmup > 0) { warmup -= dt; return; }
    if (dt > 0.25) return; // travada isolada: não conta
    acc += dt; jsAcc += jsMs / 1000; frames++; sinceChange += dt; failedAge += dt;
    if (acc < 1) return; // decide uma vez por segundo
    const fps = frames / acc, cpuBound = jsAcc / acc > 0.8;
    acc = 0; frames = 0; jsAcc = 0;
    if (failedAge > 240) failedScale = Infinity; // esquece depois de um tempo

    if (fps < settings.targetFps - 8) {
      goodFor = 0; bad++;
      if (sinceChange < 1.5 || bad < 3) return;
      if (cpuBound) { // processador no limite: a resolução fica; só um nível mais leve ajuda, e só se estiver ruim por muito tempo
        const i = levels.indexOf(state.level);
        if (!state.fixed && i > 0 && bad >= 15 && fps < 35) { setLevel(levels[i - 1]); state.note = 'qualidade reduzida'; hooks.onLevel?.(state.level); }
        return;
      }
      failedScale = Math.min(failedScale, state.scale);
      failedAge = 0;
      if (state.scale > settings.minScale + 1e-3) { setScale(state.scale - settings.step); state.note = 'resolução reduzida'; }
      else if (!state.fixed) {
        const i = levels.indexOf(state.level);
        if (i > 0 && bad >= 6) { state.scale = 0.85; setLevel(levels[i - 1]); state.note = 'qualidade reduzida'; hooks.onLevel?.(state.level); }
      }
    } else if (fps >= settings.targetFps) {
      bad = 0;
      // sobrando (ou no limite da tela): tenta subir devagar, sem voltar ao que já pesou
      goodFor++;
      const next = state.scale + settings.step / 2;
      if (goodFor >= 10 && state.scale < settings.maxScale - 1e-3 && next < failedScale - 1e-3) {
        goodFor = 0;
        setScale(next);
        state.note = 'resolução aumentada';
      }
    } else goodFor = bad = 0;
  }

  return { settings, state, hooks, start, stop, holdScale, frame };
}
