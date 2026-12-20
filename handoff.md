# Handoff: Modo editor (editor de criaturas)

## Objetivo
Criar um **modo editor só para o administrador**. A primeira parte é um **editor de criaturas**, que permite:
- importar um modelo com animações;
- definir os ataques: quantos são, qual animação cada um usa, hitboxes, dano e alcance;
- definir colisão, se é boss, velocidade, comportamento e tudo o mais que um NPC tem;
- salvar num **catálogo** reutilizável;
- colocar as criaturas no cenário, tanto em **pontos fixos** quanto por **invocação de teste** imediata.

## Estado
- Pronto e testado no modo solo e online (localhost), com um modelo GLB animado gerado no teste.
- **Nada foi commitado nem publicado ainda.** Antes de publicar (git push), perguntar ao usuário.
- `src/forms/tiger.js` tem uma alteração **do usuário** (minLevel 1, minTech 0, run 1.40). Não entra no commit, a não ser que ele peça.
- Não testado:
  - o desenho do projétil no navegador (só foi testado no servidor);
  - um admin entrando pela internet com a senha (o túnel do cloudflared).
- Última dúvida do usuário: "F4 não abre o editor". O F4 funciona em localhost com o código novo, e o servidor dele na porta 5173 já responde `allowed: true` para este PC. A causa provável é uma destas:
  - a página foi aberta pelo GitHub Pages, que ainda tem o código antigo;
  - a página foi aberta pelo túnel sem a senha de admin;
  - o teclado do notebook precisa de Fn+F4 (há também o botão "🛠 Editor (F4)" acima de "H guia de teclas").

  Aguardando ele dizer como abriu o jogo.

## Decisões do usuário
- **Acesso:** o editor abre sem senha no PC do servidor (localhost). Pela internet, só quem entrou com a senha de admin. Host comum **não** tem acesso. No GitHub Pages sem servidor, o editor não aparece.
- **Onde salva:** `assets/creatures/`, dentro do projeto, para ir junto ao publicar no GitHub Pages.
- **Colocar no mapa:** os dois jeitos. Pontos fixos salvos, que renascem, e invocação de teste, que não renasce.

## Arquivos novos
- `src/creatures/defaults.js`: formato e valores padrão de criatura, ataque, hitbox e ponto de spawn, mais a normalização. Não depende do navegador, e o servidor também usa.
  - Os tempos das hitboxes e do disparo são **frações** do ataque (0..1).
  - `clips` guarda a duração de cada animação, porque o servidor não abre o modelo.
- `src/creatures/sim.js`: simulação de uma criatura. Roda no solo e no servidor.
  - IA com três comportamentos: agressivo, neutro (só revida) e passivo (foge).
  - Também cuida de: visão, volta para casa e se cura, passeio, fugir com pouca vida, ataques melee com hitboxes (inclusive uma hitbox que se move durante o golpe), projéteis, avanço, fúria de boss e netState/applyNet.
- `src/creatures/index.js`: o sistema.
  - Recebe o catálogo e os pontos do mapa (setCatalog/setSpawns).
  - Cada ponto mantém a quantidade escolhida e renasce depois de `respawn`.
  - Faz a invocação de teste, dá XP para quem está perto quando a criatura morre e expõe `nearestBoss` e `lifeById('C<id>')`.
  - Quando uma criatura do catálogo muda, as que já estão no mundo renascem com os dados novos.
- `src/creatures/view.js`: só no navegador.
  - Carrega o modelo e as animações extras, com cache e SkeletonUtils.clone. A opção "in place" tira o deslocamento do osso raiz.
  - AnimationMixer por estado; o ataque é posicionado pelo tempo do ataque.
  - Enquanto o modelo carrega, ou se não houver modelo, mostra um boneco provisório.
  - Também desenha: pisca ao levar dano, depuração do corpo e das hitboxes, projéteis e explosões, e o letreiro de boss.
- `src/editor/index.js`: a casca do modo editor.
  - Abre com F4 ou com o botão; as abas são Criaturas e Mapa.
  - Controla o acesso e chama a API HTTP.
  - As teclas digitadas no editor não chegam ao jogo.
- `src/editor/form.js`: campos de formulário em DOM puro (num, check, select, text, color, section, button).
- `src/editor/creature-tab.js`:
  - catálogo; pré-visualização 3D com OrbitControls e TransformControls para arrastar a hitbox ou o ponto de saída do projétil;
  - linha do tempo do ataque, com as janelas das hitboxes marcadas;
  - formulário completo;
  - ao importar, adivinha pelo nome a animação de cada estado, cria um ataque para cada animação de ataque e ajusta o corpo ao modelo;
  - salvar envia os arquivos e depois o catálogo;
  - botões de invocar e colocar no mapa, que salvam antes.
- `src/editor/map-tab.js`:
  - lista os pontos (quantidade, raio, renascer, direção), com salvamento automático;
  - modo "colocar clicando no chão": raio da câmera até o terreno, fantasma no chão, a rodinha gira, o botão direito gira a câmera, Esc termina;
  - marcadores no mundo (só com o editor aberto).
- `server/creature-store.js`: lê e grava `assets/creatures/catalog.json`, `spawns.json` e `models/` (texturas em `models/textures/`). Rotas:
  - `GET /__creatures/access`
  - `GET /__creatures/files`
  - `POST /__creatures/catalog`
  - `POST /__creatures/spawns`
  - `POST /__creatures/file?name=` (até 80 MB, extensões permitidas, nome sanitizado)

  Todas só para o próprio PC ou um admin conectado (token).
- `assets/creatures/catalog.json` e `assets/creatures/spawns.json`: começam vazios.

## Arquivos alterados
- `server.js`:
  - liga o creature-store;
  - `isLocal` foi movido para `server/admin.js`;
  - CORS em `/assets/` (para GitHub Pages + túnel);
  - tipos `.gltf`, `.fbx` e `.webp`;
  - o WebSocket passa `{ local }` para o lobby.
- `server/admin.js`: exporta `isLocal(req)`.
- `server/rooms.js`:
  - `c.local`;
  - `isEditor` = admin ou local;
  - `you.editor` no welcome e no joined;
  - `joined.creatures` com o catálogo e os spawns;
  - comandos `cr*` exigem isEditor;
  - `isAdminToken()`;
  - `creaturesChanged()` repassa para as salas e manda `{t:'creatures'}`.
- `server/room-sim.js`: recebe `creatures`, faz XP por criatura e tem `setCreatures(data, what)`.
- `server/world-sim.js`:
  - cria o sistema de criaturas;
  - `lifeById('C…')`;
  - a foto da sala ganha `cr`;
  - comandos de admin `crSpawn:<id>`, `crClear` e `crRespawn`.
- `src/net/mp-game.js`:
  - guarda e aplica `cr` das fotos;
  - lê o catálogo de `joined` e da mensagem `creatures`;
  - eventos `k:'cr'` entram na fila com atraso de interpolação, e o corpo do jogador reage a `hurt`;
  - `creatures.actions` vira pedido ao servidor.
- `src/main.js`:
  - cria o sistema e a view;
  - no solo, lê `assets/creatures/*.json`;
  - a barra de boss junta bosses e criaturas boss;
  - a câmera se afasta perto de boss;
  - `createEditor(...)`;
  - `window.__game.creatures` e `window.__game.editor`.

## Observações
- Servidor de teste do Claude: porta **5199**. O servidor do usuário fica na **5173** e não deve ser mexido.
- Para valer online, depois de mudar código do servidor é preciso reiniciar o servidor (`npm run online`).
- Mensagens de commit terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
