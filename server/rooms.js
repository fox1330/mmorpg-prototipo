import crypto from 'crypto';
import { RoomSim, SIM_DT } from './room-sim.js';
import { checkPassword } from './admin.js';
import { SNAP_HZ, canEdit } from '../src/net/protocol.js';

// ---------------------------------------------------------------------------
// Lobby e salas. Cada conexão (WebSocket) vira um "cliente"; ele escolhe uma sala ou cria
// uma (vira host). Quem digitou a senha de admin pode usar o painel em qualquer sala.
// Se o host sai, o jogador mais antigo vira o novo host. Sala vazia é apagada.
// ---------------------------------------------------------------------------
const MAX_ROOMS = 50, MAX_PLAYERS = 16;
const clean = (s, n = 24) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

export function createLobby({ config, creatures = null, quests = null, skillTree = null }) {
  const rooms = new Map();   // id → sala
  const clients = new Set();
  let nextClient = 1;

  const send = (c, msg) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); };
  // editor de criaturas: admin (senha) ou o próprio computador do servidor
  const isEditor = (c) => !!(c.admin || c.local);
  const roleOf = (room, c) => (c.admin ? 'admin' : room && room.host === c ? 'host' : 'player');
  const listRooms = () => [...rooms.values()].map((r) => ({
    id: r.id, name: r.name, players: r.members.size, max: MAX_PLAYERS, locked: !!r.password, host: r.host?.name || '',
  }));
  const broadcastRooms = () => { for (const c of clients) if (!c.room) send(c, { t: 'rooms', list: listRooms() }); };

  function createRoom(c, name, password) {
    if (rooms.size >= MAX_ROOMS) return send(c, { t: 'error', msg: 'Limite de salas no servidor.' });
    const id = crypto.randomBytes(3).toString('hex');
    const room = {
      id, name: clean(name, 32) || `Sala de ${c.name}`, password: clean(password, 32) || null,
      members: new Set(), host: c, events: [], timer: null, snapAcc: 0,
    };
    room.sim = new RoomSim({ emit: (ev) => room.events.push(ev), creatures, quests, skillTree });
    rooms.set(id, room);
    // laço da sala: simula em passos fixos e manda fotos
    let last = performance.now(), acc = 0;
    room.timer = setInterval(() => {
      const now = performance.now();
      acc = Math.min(acc + (now - last) / 1000, 0.25);
      last = now;
      while (acc >= SIM_DT) {
        const t = performance.now();
        room.sim.tick(SIM_DT);
        room.tickMs = (room.tickMs ?? 0) * 0.95 + (performance.now() - t) * 0.05; // média do tempo de um passo
        acc -= SIM_DT; room.snapAcc += SIM_DT;
      }
      if (room.events.length) { broadcast(room, { t: 'ev', l: room.events }); room.events = []; }
      if (room.snapAcc >= 1 / SNAP_HZ) {
        room.snapAcc = 0;
        const { ws, ...s } = room.sim.snapshot(); // ws: vento interno (já vai em env)
        const tm = +room.sim.time.toFixed(3);
        const sv = +(room.tickMs ?? 0).toFixed(2); // ms por passo (diagnóstico: tela F3)
        for (const m of room.members) { const p = room.sim.players.get(m.id); send(m, { t: 'snap', tm, sv, ack: p?.ack ?? 0, ...nearOnly(m, p, s) }); }
      }
    }, 1000 / 60);
    joinRoom(c, room, password, true);
  }

  // só o que está perto da pessoa vai em toda foto: criaturas longe não vão; bandidos longe vão uma vez por segundo (os outros ids em "far")
  const FAR = 190;
  function nearOnly(m, p, s) {
    if (!p) return s; const at = p.character.position, far = [], n = (m.snapN = (m.snapN | 0) + 1) % SNAP_HZ === 0, known = (m.known ||= new Set());
    const e = s.e.filter((q) => { if (q.k !== 'b' || n || !known.has(q.id) || Math.hypot(q.x - at.x, q.z - at.z) < FAR) { known.add(q.id); return true; } far.push(q.id); return false; });
    return { ...s, e, ...(far.length ? { far } : {}), cr: s.cr?.filter((c) => Math.hypot(c[2] - at.x, c[4] - at.z) < FAR) };
  }
  function broadcast(room, msg, except = null) { for (const m of room.members) if (m !== except) send(m, msg); }

  function joinRoom(c, room, password, creating = false) {
    if (!room) return send(c, { t: 'error', msg: 'Sala não encontrada.' });
    if (!creating && room.password && room.password !== clean(password, 32) && !c.admin) return send(c, { t: 'error', msg: 'Senha da sala errada.' });
    if (room.members.size >= MAX_PLAYERS) return send(c, { t: 'error', msg: 'Sala cheia.' });
    if (c.room) leaveRoom(c);
    c.room = room; c.known = null; // ids que essa pessoa já recebeu (nearOnly)
    room.members.add(c);
    const p = room.sim.addPlayer(c.id, c.name);
    broadcast(room, { t: 'ev', l: [{ k: 'join', id: c.id, n: c.name }] }, c);
    send(c, {
      t: 'joined', room: { id: room.id, name: room.name },
      you: { id: c.id, role: roleOf(room, c), name: c.name, editor: isEditor(c) },
      creatures,
      settings: room.sim.store.data,
      spawn: { x: p.character.position.x, y: p.character.position.y, z: p.character.position.z },
      players: [...room.members].map((m) => ({ id: m.id, name: m.name, role: roleOf(room, m) })),
    });
    broadcastRooms();
  }

  function leaveRoom(c) {
    const room = c.room;
    if (!room) return;
    room.members.delete(c);
    room.sim.removePlayer(c.id);
    c.room = null;
    broadcast(room, { t: 'ev', l: [{ k: 'leave', id: c.id, n: c.name }] });
    if (!room.members.size) {
      clearInterval(room.timer);
      rooms.delete(room.id);
    } else if (room.host === c) {
      // novo host: o mais antigo
      room.host = [...room.members][0];
      broadcast(room, { t: 'ev', l: [{ k: 'host', id: room.host.id, n: room.host.name }] });
      send(room.host, { t: 'role', role: roleOf(room, room.host) });
    }
    broadcastRooms();
  }

  function onMessage(c, msg) {
    const room = c.room;
    switch (msg.t) {
      case 'hello':
        c.name = clean(msg.name) || `Jogador ${c.id}`;
        c.admin = !!msg.admin && checkPassword(config, msg.admin);
        c.saveToken = crypto.randomBytes(12).toString('hex');
        send(c, { t: 'welcome', you: { id: c.id, name: c.name, admin: c.admin, editor: isEditor(c) }, token: c.saveToken, adminDenied: !!msg.admin && !c.admin });
        send(c, { t: 'rooms', list: listRooms() });
        break;
      case 'list': send(c, { t: 'rooms', list: listRooms() }); break;
      case 'create': if (c.name) createRoom(c, msg.room, msg.password); break;
      case 'join': if (c.name) joinRoom(c, rooms.get(msg.id), msg.password); break;
      case 'leave': leaveRoom(c); send(c, { t: 'left' }); send(c, { t: 'rooms', list: listRooms() }); break;
      case 'ping': send(c, { t: 'pong', c: msg.c, s: room ? room.sim.time : 0 }); break;
      case 'in': room?.sim.input(c.id, msg); break;
      case 'cmd': room?.sim.command(c.id, msg); break;
      case 'set':
        if (room && canEdit(roleOf(room, c)) && Array.isArray(msg.patches)) {
          const patches = msg.patches.slice(0, 400).filter((p) => p && typeof p.n === 'string' && typeof p.p === 'string');
          room.sim.applySettings(patches);
          broadcast(room, { t: 'set', patches, from: c.name }, c);
        }
        break;
      case 'settings':
        // estado inicial das configurações: só o host, logo ao criar
        if (room && room.host === c && !room.settingsLoaded) { room.settingsLoaded = true; room.sim.loadSettings(msg.all); }
        break;
      case 'admin':
        // criaturas do editor (invocar/limpar): só quem pode editar o catálogo
        if (typeof msg.a === 'string' && msg.a.startsWith('cr')) { if (room && isEditor(c)) room.sim.admin(c.id, msg); break; }
        if (room && canEdit(roleOf(room, c))) room.sim.admin(c.id, msg);
        break;
    }
  }

  return {
    // nova conexão WebSocket
    connect(ws, { local = false } = {}) {
      const c = { id: 'p' + nextClient++, ws, name: null, admin: false, local, room: null };
      clients.add(c);
      ws.on('message', (data) => {
        if (data.length > 64 * 1024) return;
        let msg;
        try { msg = JSON.parse(data); } catch { return; }
        if (!msg || typeof msg.t !== 'string') return;
        try { onMessage(c, msg); } catch (e) { console.error('[sala] erro:', e); }
      });
      ws.on('close', () => { leaveRoom(c); clients.delete(c); });
    },
    // token de edição (salvar config.json pelo painel): só host/admin conectados
    canSaveConfig(token) {
      for (const c of clients) if (c.saveToken && c.saveToken === token && (c.admin || c.room?.host === c)) return true;
      return false;
    },
    // token de um admin conectado (editor de criaturas pela internet)
    isAdminToken(token) {
      if (!token) return false;
      for (const c of clients) if (c.admin && c.saveToken === token) return true;
      return false;
    },
    // o editor salvou o catálogo ou os pontos do mapa: todas as salas usam e todos recebem
    creaturesChanged(data, what) {
      for (const room of rooms.values()) {
        room.sim.setCreatures?.(data, what);
        broadcast(room, { t: 'creatures', [what]: data[what] });
      }
    },
    // quests salvas/recarregadas (assets/quests/quests.json): todas as salas usam
    questsChanged(data) { for (const room of rooms.values()) room.sim.setQuests?.(data); },
    // árvore de habilidades salva (assets/skilltree/tree.json): todos recebem a nova
    skillTreeChanged(data) { for (const room of rooms.values()) room.sim.emit({ k: 'tree', d: data }); },
    rooms,
  };
}
