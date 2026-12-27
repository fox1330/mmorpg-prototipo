// ---------------------------------------------------------------------------
// Conexão com o servidor (WebSocket em /ws). Só transporta mensagens; quem usa decide o que fazer.
//   const net = await connect(url)
//   net.on('rooms', fn) / net.once('joined') / net.send({ t: ... })
//   net.ping → ida e volta (ms), net.serverTime() → relógio estimado do servidor
// ---------------------------------------------------------------------------
// Páginas só de arquivos (ex.: GitHub Pages) não têm servidor do jogo: o endereço vem no link
// (?servidor=algo.trycloudflare.com) ou é digitado na tela inicial.
export const STATIC_SITE = /\.github\.io$/i.test(location.hostname);

// Aceita "algo.trycloudflare.com", "https://algo...", "192.168.0.5:5173", "ws://..." → endereço do WebSocket
export function normalizeServerUrl(input) {
  let s = String(input || '').trim();
  if (!s) return '';
  if (!/^[a-z]+:\/\//i.test(s)) {
    // sem protocolo: com porta ou IP é da rede local (ws); nome com ponto é túnel seguro (wss)
    const local = /:\d+/.test(s) || /^\d+\.\d+\.\d+\.\d+/.test(s) || /^localhost/i.test(s);
    s = (local ? 'ws://' : 'wss://') + s;
  }
  s = s.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  const u = new URL(s);
  if (u.pathname === '/' || !u.pathname) u.pathname = '/ws';
  u.search = ''; u.hash = '';
  return u.toString();
}
// endereço http(s) do mesmo servidor (para salvar configurações do painel)
export const httpBaseOf = (wsUrl) => wsUrl.replace(/^ws/i, 'http').replace(/\/ws$/, '');

export function defaultServerUrl() {
  const fromLink = new URLSearchParams(location.search).get('servidor');
  if (fromLink) { try { return normalizeServerUrl(fromLink); } catch { /* inválido: ignora */ } }
  if (STATIC_SITE) return '';
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

export function connect(url = defaultServerUrl(), { timeout = 6000 } = {}) {
  url = normalizeServerUrl(url);
  return new Promise((resolve, reject) => {
    let ws;
    try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
    const timer = setTimeout(() => { ws.close(); reject(new Error('o servidor não respondeu')); }, timeout);
    const handlers = new Map();
    const net = {
      url, ws, ping: 0, open: false, sent: 0, recv: 0,
      on(t, fn) { (handlers.get(t) || handlers.set(t, []).get(t)).push(fn); return () => net.off(t, fn); },
      off(t, fn) { const l = handlers.get(t); if (l) l.splice(l.indexOf(fn) >>> 0, 1); },
      once(t) { return new Promise((res) => { const off = net.on(t, (m) => { off(); res(m); }); }); },
      // espera a primeira de várias respostas possíveis
      wait(...types) {
        return new Promise((res) => {
          const offs = types.map((t) => net.on(t, (m) => { offs.forEach((o) => o()); res(m); }));
        });
      },
      // pause(): guarda as mensagens (ex.: enquanto o jogo carrega) · resume(): entrega todas, na ordem
      pause() { held ||= []; },
      resume() { const q = held; held = null; for (const m of q || []) emit(m.t, m); },
      send(msg) { if (ws.readyState === 1) { ws.send(JSON.stringify(msg)); net.sent++; } },
      close() { clearInterval(pinger); ws.close(); },
    };
    let held = null;
    const emit = (t, m) => { for (const fn of [...(handlers.get(t) || [])]) fn(m); };
    let pinger = null;
    ws.onopen = () => {
      clearTimeout(timer);
      net.open = true;
      pinger = setInterval(() => net.send({ t: 'ping', c: performance.now() }), 2000);
      resolve(net);
    };
    ws.onerror = () => { clearTimeout(timer); if (!net.open) reject(new Error('não consegui conectar')); };
    ws.onclose = () => { net.open = false; clearInterval(pinger); emit('close', {}); };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      net.recv++;
      if (m.t === 'pong') net.ping = net.ping ? net.ping * 0.7 + (performance.now() - m.c) * 0.3 : performance.now() - m.c;
      if (held) held.push(m); else emit(m.t, m);
    };
  });
}
