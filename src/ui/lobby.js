import { connect, defaultServerUrl, normalizeServerUrl } from '../net/client.js';
import { ELEMENTS, elementInfo } from '../powers/elements.js';
import { menu } from './menu/index.js';
import { icon } from './menu/art.js';

// ---------------------------------------------------------------------------
// Tela inicial: jogar sozinho, ou conectar num servidor e entrar/criar uma sala.
//   const choice = await openLobby()
//     → { mode: 'solo' }  ou  { mode: 'mp', net, joined, me }
//   beforeEnter: async () => …  roda antes de entrar no jogo ou na sala (ex.: criação de personagem)
//   peek: () => { char, enabled }  personagem já salvo: o nome dele é o nome no jogo (não pergunta de novo)
// ---------------------------------------------------------------------------
const css = document.createElement('style');
css.textContent = `
  #lobby { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; font-family: system-ui, sans-serif; color: #eef1f6; overflow: clip;
    background: linear-gradient(180deg, #0d1030 0%, #2a2350 34%, #7a3d5c 62%, #e0825a 82%, #f4b46c 100%); }
  #lobby .sun { position: absolute; left: 50%; bottom: 16%; width: 520px; height: 520px; transform: translate(-50%, 50%); border-radius: 50%;
    background: radial-gradient(circle, #fff3c4 0%, #ffcf7a 18%, #ff9a5a55 42%, transparent 70%); animation: lb-breathe 7s ease-in-out infinite; }
  @keyframes lb-breathe { 50% { transform: translate(-50%, 50%) scale(1.06); opacity: .9; } }
  #lobby .stars { position: absolute; inset: 0 0 45% 0; background-image:
      radial-gradient(1.5px 1.5px at 12% 22%, #fff, transparent), radial-gradient(1px 1px at 33% 12%, #fffc, transparent), radial-gradient(1.5px 1.5px at 58% 28%, #fffa, transparent),
      radial-gradient(1px 1px at 76% 9%, #fff, transparent), radial-gradient(1px 1px at 90% 30%, #fffb, transparent), radial-gradient(1.2px 1.2px at 45% 40%, #fff8, transparent);
    background-size: 420px 260px; animation: lb-twinkle 5s ease-in-out infinite; }
  @keyframes lb-twinkle { 50% { opacity: .45; } }
  #lobby svg.mt { position: absolute; left: 0; bottom: 0; width: 100%; height: 46%; }
  #lobby .ember { position: absolute; bottom: -10px; width: 4px; height: 4px; border-radius: 50%; background: #ffd27a; box-shadow: 0 0 8px 2px #ff9a3a; opacity: 0; animation: lb-rise linear infinite; }
  @keyframes lb-rise { 0% { transform: translate3d(0,0,0); opacity: 0; } 10% { opacity: .9; } 100% { transform: translate3d(var(--dx), -105vh, 0); opacity: 0; } }
  #lobby .vign { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 45%, transparent 40%, #0008 100%); pointer-events: none; }
  #lobby .box { position: relative; width: min(560px, 94vw); max-height: 92vh; overflow: auto; padding: 30px 32px 24px; border-radius: 20px;
    background: linear-gradient(160deg, rgba(22,20,40,.78), rgba(12,12,24,.86)); border: 1px solid rgba(255,220,160,.18);
    box-shadow: 0 30px 90px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.06); backdrop-filter: blur(10px); animation: lb-in .7s cubic-bezier(.2,.8,.2,1); scrollbar-width: thin; }
  @keyframes lb-in { from { opacity: 0; transform: translateY(18px) scale(.98); } }
  #lobby .logo { text-align: center; margin-bottom: 20px; }
  #lobby .logo h1 { margin: 0; font: 900 54px/1 Georgia, serif; letter-spacing: 6px; background: linear-gradient(180deg, #fff6d8 10%, #ffc864 55%, #d9772e 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 4px 18px rgba(255,150,60,.45)); }
  #lobby .logo .sub { margin-top: 8px; font-size: 12px; letter-spacing: 4px; text-transform: uppercase; color: #ffdca8; opacity: .7; }
  #lobby .logo .els { margin-top: 10px; font-size: 20px; letter-spacing: 10px; }
  #lobby .hero { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 14px; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.09); }
  #lobby .hero .av { flex: none; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; font-size: 26px;
    background: radial-gradient(circle at 40% 35%, rgba(var(--el),.55), rgba(var(--el),.12)); box-shadow: 0 0 0 2px rgba(var(--el),.7), 0 0 22px rgba(var(--el),.45); }
  #lobby .hero .hi { font-size: 12px; opacity: .6; }
  #lobby .hero .nm { font: 700 20px Georgia, serif; color: #ffe7b8; }
  #lobby .hero .el { font-size: 12.5px; opacity: .75; }
  #lobby label { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #ffd28f; opacity: .85; margin: 14px 0 6px; }
  #lobby input { width: 100%; box-sizing: border-box; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14); border-radius: 9px; color: #fff;
    padding: 10px 12px; font: 14px system-ui, sans-serif; outline: none; transition: border-color .15s, background .15s; }
  #lobby input:focus { border-color: #ffc864; background: rgba(255,255,255,.09); }
  #lobby button { cursor: pointer; border: 0; border-radius: 10px; padding: 10px 16px; font: 700 14px system-ui, sans-serif; color: #fff; background: #2f6fd6; transition: transform .12s, filter .12s, box-shadow .12s; }
  #lobby button:hover { filter: brightness(1.12); transform: translateY(-1px); }
  #lobby button:active { transform: translateY(1px); }
  #lobby button.ghost { background: rgba(255,255,255,.09); }
  #lobby button:disabled { opacity: .45; cursor: default; filter: none; transform: none; }
  #lobby .big { width: 100%; padding: 15px; font-size: 17px; letter-spacing: .5px; border-radius: 12px; margin-top: 16px; }
  #lobby .big.solo { background: linear-gradient(180deg, #ffb347, #e0702a); box-shadow: 0 8px 26px rgba(255,140,50,.35); color: #2a1406; }
  #lobby .big.online { margin-top: 10px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.14); }
  #lobby .big.online.on { background: rgba(110,170,255,.18); border-color: rgba(140,190,255,.5); }
  #lobby .cfg { display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 15px; padding: 12px; } #lobby .cfg .mi { width: 20px; height: 20px; }
  #lobby .row { display: flex; gap: 10px; align-items: center; }
  #lobby .row > input { flex: 1; }
  #lobby .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
  #lobby .online-box { overflow: hidden; max-height: 0; opacity: 0; transition: max-height .45s ease, opacity .3s; }
  #lobby .online-box.on { max-height: 900px; opacity: 1; }
  #lobby .rooms { margin-top: 8px; border: 1px solid rgba(255,255,255,.08); border-radius: 10px; overflow: hidden; }
  #lobby .room { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-top: 1px solid rgba(255,255,255,.06); background: rgba(255,255,255,.02); }
  #lobby .room:first-child { border-top: 0; }
  #lobby .room .nm { flex: 1; font-weight: 600; }
  #lobby .room .meta { font-size: 12px; opacity: .6; }
  #lobby .empty { padding: 16px; text-align: center; opacity: .5; font-size: 13px; }
  #lobby .msg { min-height: 18px; margin-top: 12px; font-size: 13px; color: #ff9a8a; text-align: center; }
  #lobby .msg.ok { color: #9fe0a8; }
  #lobby details { margin-top: 12px; font-size: 13px; }
  #lobby summary { cursor: pointer; opacity: .7; }
  #lobby .hint { font-size: 12px; opacity: .55; margin-top: 6px; }
  #lobby .foot { margin-top: 16px; text-align: center; font-size: 11px; opacity: .4; letter-spacing: 1px; }
  @media (max-width: 520px) { #lobby .logo h1 { font-size: 40px; letter-spacing: 3px; } #lobby .box { padding: 22px 18px 18px; } }
`;
document.head.appendChild(css);

// montanhas em camadas (silhuetas) para o fundo
const MOUNTAINS = `<svg class="mt" viewBox="0 0 1200 400" preserveAspectRatio="none">
  <path fill="#5a2c4c" opacity=".75" d="M0 220 L90 150 L170 200 L260 110 L360 190 L450 130 L560 200 L650 90 L760 180 L860 120 L960 190 L1060 110 L1200 170 L1200 400 L0 400Z"/>
  <path fill="#3a1f3c" d="M0 280 L120 200 L210 250 L330 170 L430 250 L540 190 L640 260 L760 180 L880 250 L990 200 L1100 260 L1200 220 L1200 400 L0 400Z"/>
  <path fill="#1d1328" d="M0 330 L140 270 L260 320 L400 260 L520 330 L660 280 L800 335 L930 285 L1060 330 L1200 290 L1200 400 L0 400Z"/>
  <path fill="#0e0a16" d="M0 370 L200 340 L420 372 L640 345 L860 375 L1060 350 L1200 368 L1200 400 L0 400Z"/>
</svg>`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function openLobby({ beforeEnter = null, peek = null } = {}) {
  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.id = 'lobby';
    const saved = JSON.parse(localStorage.getItem('mmorpg.lobby') || '{}');
    const embers = Array.from({ length: 18 }, () => `<i class="ember" style="left:${(Math.random() * 100).toFixed(1)}%;--dx:${Math.round((Math.random() - 0.5) * 160)}px;animation-duration:${(9 + Math.random() * 10).toFixed(1)}s;animation-delay:${(-Math.random() * 18).toFixed(1)}s;transform:scale(${(0.5 + Math.random()).toFixed(2)})"></i>`).join('');
    root.innerHTML = `<div class="stars"></div><div class="sun"></div>${MOUNTAINS}${embers}<div class="vign"></div><div class="box">
      <div class="logo"><h1>MMORPG</h1><div class="sub">O mundo dos elementos</div>
        <div class="els">${Object.values(ELEMENTS).map((e) => e.icon).join(' ')}</div></div>
      <div id="lb-hero"></div>
      <button class="big solo" id="lb-solo">▶ Jogar sozinho</button>
      <button class="big online" id="lb-online">🌐 Jogar online com os amigos</button>
      <button class="big online cfg" id="lb-cfg">${icon('graphics')}Configurações</button>
      <div class="online-box" id="lb-obox">
      <label>Servidor</label>
      <div class="row"><input id="lb-url" value="${esc(new URLSearchParams(location.search).get('servidor') ? defaultServerUrl() : saved.url || defaultServerUrl())}" placeholder="endereço do servidor (ex.: algo.trycloudflare.com)"><button id="lb-connect">Conectar</button></div>
      <details><summary>Sou administrador</summary>
        <label>Senha de administrador</label>
        <input id="lb-admin" type="password" autocomplete="off" placeholder="Fica em server/config.json no servidor">
        <div class="hint">Admin pode usar o painel dev em qualquer sala.</div>
      </details>
      <div id="lb-mp" style="display:none">
        <label>Salas <button class="ghost" id="lb-refresh" style="padding:3px 9px;font-size:11px;margin-left:6px">Atualizar</button></label>
        <div class="rooms" id="lb-rooms"></div>
        <label>Criar sala</label>
        <div class="cols">
          <input id="lb-room" maxlength="32" placeholder="Nome da sala">
          <input id="lb-rpass" maxlength="32" placeholder="Senha da sala (opcional)" type="password" autocomplete="off">
        </div>
        <div class="row" style="margin-top:10px"><button id="lb-create">Criar e entrar como host</button></div>
      </div>
      </div>
      <div class="msg" id="lb-msg"></div>
      <div class="foot">O MUNDO DOS ELEMENTOS</div>
    </div>`;
    document.body.appendChild(root);
    const $ = (id) => root.querySelector('#' + id);
    const msg = (t, ok = false) => { $('lb-msg').textContent = t; $('lb-msg').classList.toggle('ok', ok); };
    // nome: o do personagem salvo; sem personagem, a criação pergunta (ou o campo, se a criação estiver desligada)
    const info = () => { try { return peek?.() || { char: null, enabled: false }; } catch { return { char: null, enabled: false }; } };
    const name = () => info().char?.name || $('lb-name')?.value.trim() || '';
    function renderHero() {
      const { char, enabled } = info();
      const hero = $('lb-hero');
      if (char) {
        const E = elementInfo(char.element);
        hero.innerHTML = `<div class="hero" style="--el:${E.border}"><div class="av">${E.icon}</div><div><div class="hi">Bem-vindo de volta</div>
          <div class="nm">${esc(char.name)}</div><div class="el">Elemento: ${esc(E.name)}</div></div></div>`;
      } else if (enabled) {
        hero.innerHTML = `<div class="hero" style="--el:255,210,122"><div class="av">✨</div><div><div class="nm">Novo por aqui?</div>
          <div class="el">Ao começar você cria seu personagem e gira a roleta do elemento.</div></div></div>`;
      } else hero.innerHTML = `<label>Seu nome</label><input id="lb-name" maxlength="24" placeholder="Como os outros vão te ver" value="${esc(saved.name || '')}">`;
    }
    renderHero();
    $('lb-cfg').onclick = () => menu.open('graphics');
    $('lb-online').onclick = () => { const on = $('lb-obox').classList.toggle('on'); $('lb-online').classList.toggle('on', on); };
    if (new URLSearchParams(location.search).get('servidor')) $('lb-online').click(); // veio pelo link do amigo
    // sem personagem: cria antes de conectar (o nome vem dele)
    async function ensureName() {
      if (name()) return true;
      if (info().enabled && beforeEnter) {
        root.style.display = 'none';
        try { await beforeEnter(); } finally { root.style.display = ''; }
        renderHero();
      }
      return !!name();
    }
    const remember = () => localStorage.setItem('mmorpg.lobby', JSON.stringify({ name: name(), url: $('lb-url').value.trim() }));
    let net = null, me = null;

    const finish = (choice) => {
      remember(); root.remove();
      // trava o mouse já ao entrar (o clique no botão conta como gesto do usuário)
      if (!document.body.classList.contains('touch')) { try { document.querySelector('canvas')?.requestPointerLock?.()?.catch?.(() => {}); } catch {} }
      resolve(choice);
    };
    // antes de entrar: esconde o lobby e espera (ex.: o jogador cria o personagem antes de aparecer na sala)
    let busy = false;
    async function enter(go) {
      if (busy) return;
      busy = true;
      remember();
      if (beforeEnter) { root.style.display = 'none'; try { await beforeEnter(); } finally { root.style.display = ''; } }
      busy = false;
      go();
    }
    $('lb-solo').onclick = () => enter(() => { net?.close(); finish({ mode: 'solo' }); });

    function renderRooms(list) {
      const box = $('lb-rooms');
      if (!list.length) { box.innerHTML = '<div class="empty">Nenhuma sala ainda. Crie a primeira!</div>'; return; }
      box.innerHTML = list.map((r) => `<div class="room" data-id="${esc(r.id)}">
        <span class="nm">${r.locked ? '🔒 ' : ''}${esc(r.name)}</span>
        <span class="meta">${r.players}/${r.max} · host: ${esc(r.host)}</span>
        ${r.locked ? '<input class="rp" type="password" placeholder="senha" style="width:110px">' : ''}
        <button class="join" ${r.players >= r.max ? 'disabled' : ''}>Entrar</button></div>`).join('');
      box.querySelectorAll('.room').forEach((el) => {
        el.querySelector('.join').onclick = () => join(el.dataset.id, el.querySelector('.rp')?.value || '');
      });
    }

    async function waitJoin() {
      const m = await net.wait('joined', 'error');
      if (m.t === 'error') { msg(m.msg); return; }
      finish({ mode: 'mp', net, joined: m, me });
    }
    function join(id, password) { enter(() => { msg('Entrando...', true); net.send({ t: 'join', id, password }); waitJoin(); }); }

    $('lb-connect').onclick = async () => {
      if (!(await ensureName())) { msg('Digite seu nome primeiro.'); $('lb-name')?.focus(); return; }
      msg('Conectando...', true);
      $('lb-connect').disabled = true;
      try {
        net?.close();
        let url;
        try { url = normalizeServerUrl($('lb-url').value); } catch { url = ''; }
        if (!url) { msg('Digite o endereço do servidor (quem hospeda manda o link).'); return; }
        // página segura (https) só conecta em servidor seguro (wss): ex.: túnel do cloudflared
        if (location.protocol === 'https:' && url.startsWith('ws:')) { msg('Esta página é segura (https) e só conecta em servidor seguro. Use o link do túnel (…trycloudflare.com) que quem hospeda mandou.'); return; }
        net = await connect(url);
        net.on('rooms', (m) => renderRooms(m.list));
        net.on('close', () => { if (root.isConnected) { msg('Conexão perdida.'); $('lb-mp').style.display = 'none'; } });
        net.send({ t: 'hello', name: name(), admin: $('lb-admin').value || undefined });
        const w = await net.once('welcome');
        me = { ...w.you, token: w.token };
        $('lb-mp').style.display = 'block';
        if (w.adminDenied) msg('Senha de administrador errada: você entrou como jogador comum.');
        else msg(w.you.admin ? 'Conectado como administrador.' : 'Conectado.', true);
        remember();
      } catch (e) {
        msg('Não consegui conectar: ' + e.message);
      } finally { $('lb-connect').disabled = false; }
    };
    $('lb-refresh').onclick = () => net?.send({ t: 'list' });
    $('lb-create').onclick = () => {
      if (!net) return;
      const room = $('lb-room').value.trim(), password = $('lb-rpass').value;
      enter(() => { msg('Criando sala...', true); net.send({ t: 'create', room, password }); waitJoin(); });
    };
    $('lb-name')?.focus();
  });
}
