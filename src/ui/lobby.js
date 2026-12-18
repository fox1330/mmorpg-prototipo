import { connect, defaultServerUrl, normalizeServerUrl } from '../net/client.js';

// ---------------------------------------------------------------------------
// Tela inicial: jogar sozinho, ou conectar num servidor e entrar/criar uma sala.
//   const choice = await openLobby()
//     → { mode: 'solo' }  ou  { mode: 'mp', net, joined, me }
//   beforeEnter: async () => …  roda antes de entrar no jogo ou na sala (ex.: criação de personagem)
// ---------------------------------------------------------------------------
const css = document.createElement('style');
css.textContent = `
  #lobby { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; font-family: system-ui, sans-serif; color: #e8edf4;
    background: radial-gradient(ellipse at 50% 30%, rgba(40,60,90,.55), rgba(6,8,12,.92)), #0b0f15; }
  #lobby .box { width: min(720px, 94vw); max-height: 92vh; overflow: auto; background: rgba(18,22,29,.96); border: 1px solid rgba(255,255,255,.1); border-radius: 16px;
    box-shadow: 0 30px 80px rgba(0,0,0,.55); padding: 26px 28px; }
  #lobby h1 { margin: 0; font-size: 26px; letter-spacing: .5px; }
  #lobby .sub { opacity: .55; font-size: 13px; margin: 4px 0 20px; }
  #lobby label { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #8fc3ff; margin: 14px 0 6px; }
  #lobby input { width: 100%; box-sizing: border-box; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14); border-radius: 8px; color: #fff;
    padding: 9px 11px; font: 14px system-ui, sans-serif; outline: none; }
  #lobby input:focus { border-color: #6aa8ff; }
  #lobby button { cursor: pointer; border: 0; border-radius: 9px; padding: 10px 16px; font: 600 14px system-ui, sans-serif; color: #fff; background: #2f6fd6; }
  #lobby button:hover { filter: brightness(1.12); }
  #lobby button.ghost { background: rgba(255,255,255,.08); }
  #lobby button.solo { background: #3c8d4a; }
  #lobby button:disabled { opacity: .45; cursor: default; filter: none; }
  #lobby .row { display: flex; gap: 10px; align-items: center; }
  #lobby .row > input { flex: 1; }
  #lobby .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 0 18px; }
  #lobby .sep { height: 1px; background: rgba(255,255,255,.08); margin: 22px 0 4px; }
  #lobby .rooms { margin-top: 8px; border: 1px solid rgba(255,255,255,.08); border-radius: 10px; overflow: hidden; }
  #lobby .room { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-top: 1px solid rgba(255,255,255,.06); }
  #lobby .room:first-child { border-top: 0; }
  #lobby .room .nm { flex: 1; font-weight: 600; }
  #lobby .room .meta { font-size: 12px; opacity: .6; }
  #lobby .empty { padding: 16px; text-align: center; opacity: .5; font-size: 13px; }
  #lobby .msg { min-height: 18px; margin-top: 12px; font-size: 13px; color: #ff9a8a; }
  #lobby .msg.ok { color: #9fe0a8; }
  #lobby details { margin-top: 12px; font-size: 13px; }
  #lobby summary { cursor: pointer; opacity: .7; }
  #lobby .hint { font-size: 12px; opacity: .55; margin-top: 6px; }
`;
document.head.appendChild(css);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function openLobby({ beforeEnter = null } = {}) {
  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.id = 'lobby';
    const saved = JSON.parse(localStorage.getItem('mmorpg.lobby') || '{}');
    root.innerHTML = `<div class="box">
      <h1>MMORPG — Protótipo</h1>
      <div class="sub">Jogue sozinho ou entre numa sala com os amigos.</div>
      <label>Seu nome</label>
      <input id="lb-name" maxlength="24" placeholder="Como os outros vão te ver" value="${esc(saved.name || '')}">
      <div class="row" style="margin-top:14px"><button class="solo" id="lb-solo">▶ Jogar sozinho</button></div>
      <div class="sep"></div>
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
      <div class="msg" id="lb-msg"></div>
    </div>`;
    document.body.appendChild(root);
    const $ = (id) => root.querySelector('#' + id);
    const msg = (t, ok = false) => { $('lb-msg').textContent = t; $('lb-msg').classList.toggle('ok', ok); };
    const name = () => $('lb-name').value.trim();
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
      if (!name()) { msg('Digite seu nome primeiro.'); $('lb-name').focus(); return; }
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
    $('lb-name').focus();
  });
}
