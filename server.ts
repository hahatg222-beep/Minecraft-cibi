import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';

type DimensionId = 'overworld' | 'nether';
type GameMode = 'survival' | 'creative';
type Season = 'spring' | 'summer' | 'autumn' | 'winter';
type WeatherType = 'clear' | 'rain' | 'thunder' | 'snow';

interface ArmorSlotState {
  id: string;
  count: number;
}

interface ServerPlayer {
  id: string;
  name: string;
  ws: WebSocket;
  isHost: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  dimension: DimensionId;
  hp: number;
  maxHp: number;
  walkCycle: number;
  swingTimer: number;
  crawling: boolean;
  sleeping: boolean;
  inWater: boolean;
  heldItemId: string | null;
  armor: {
    helmet: ArmorSlotState | null;
    chestplate: ArmorSlotState | null;
    leggings: ArmorSlotState | null;
    boots: ArmorSlotState | null;
  };
  appearance?: Record<string, unknown>;
}

interface RoomRecord {
  code: string;
  seed: number;
  mode: GameMode;
  peaceful: boolean;
  timeOfDay: number;
  day: number;
  season: Season;
  weather: WeatherType;
  tileDeltas: Record<string, number>;
  chests: Record<string, unknown>;
  furnaces: Record<string, unknown>;
  players: Map<string, ServerPlayer>;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  lastSyncBroadcast: number;
}

const PORT = Number(process.env.PORT) || 3000;
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rooms = new Map<string, RoomRecord>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `RM${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function generateId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}`;
}

function safeSend(ws: WebSocket, payload: unknown) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function serializePlayer(p: ServerPlayer) {
  return {
    id: p.id,
    name: p.name,
    isHost: p.isHost,
    x: p.x,
    y: p.y,
    vx: p.vx,
    vy: p.vy,
    facing: p.facing,
    dimension: p.dimension,
    hp: p.hp,
    maxHp: p.maxHp,
    walkCycle: p.walkCycle,
    swingTimer: p.swingTimer,
    crawling: p.crawling,
    sleeping: p.sleeping,
    inWater: p.inWater,
    heldItemId: p.heldItemId,
    armor: p.armor,
    appearance: p.appearance,
  };
}

function broadcastRoom(room: RoomRecord, payload: unknown, excludePlayerId?: string) {
  const raw = JSON.stringify(payload);
  for (const member of room.players.values()) {
    if (excludePlayerId && member.id === excludePlayerId) continue;
    if (member.ws.readyState === 1) {
      member.ws.send(raw);
    }
  }
}

function broadcastPeersSync(room: RoomRecord) {
  const peers = Array.from(room.players.values()).map(serializePlayer);
  broadcastRoom(room, { type: 'peers_sync', peers });
}

function removePlayerFromRoom(playerId: string, roomCode: string | null, immediateEmptyDelete = false) {
  if (!roomCode) return;
  const room = rooms.get(roomCode);
  if (!room) return;
  const removed = room.players.get(playerId);
  if (!removed) return;
  room.players.delete(playerId);

  if (room.players.size === 0) {
    if (immediateEmptyDelete) {
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      rooms.delete(roomCode);
    } else {
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      room.cleanupTimer = setTimeout(() => {
        const latest = rooms.get(roomCode);
        if (latest && latest.players.size === 0) {
          rooms.delete(roomCode);
        }
      }, 60_000);
    }
    return;
  }

  // Promote a remaining player to host if host left
  if (removed.isHost) {
    const nextHost = room.players.values().next().value;
    if (nextHost) {
      nextHost.isHost = true;
      safeSend(nextHost.ws, { type: 'host_promoted' });
    }
  }
  broadcastRoom(room, { type: 'peer_left', playerId });
  broadcastPeersSync(room);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ ok: false, error: 'Phòng không tồn tại hoặc đã đóng.' });
      return;
    }
    res.json({
      ok: true,
      code: room.code,
      mode: room.mode,
      playerCount: room.players.size,
      day: room.day,
    });
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    let joinedRoomCode: string | null = null;
    const playerId = generateId();

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawBuf)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'create_room') {
        if (joinedRoomCode) {
          removePlayerFromRoom(playerId, joinedRoomCode, true);
          joinedRoomCode = null;
        }
        const code = generateRoomCode();
        const rawSeed = typeof msg.seed === 'number' && Number.isFinite(msg.seed)
          ? Math.floor(Math.abs(msg.seed))
          : Math.floor(Math.random() * 900_000) + 100_000;
        const mode: GameMode = msg.mode === 'creative' ? 'creative' : 'survival';
        const playerName = String(msg.name || 'Chủ phòng').trim().slice(0, 18) || 'Chủ phòng';

        const room: RoomRecord = {
          code,
          seed: rawSeed,
          mode,
          peaceful: Boolean(msg.peaceful),
          timeOfDay: typeof msg.timeOfDay === 'number' ? msg.timeOfDay : 0.2,
          day: typeof msg.day === 'number' ? Math.max(1, Math.floor(msg.day)) : 1,
          season: (msg.season === 'summer' || msg.season === 'autumn' || msg.season === 'winter'
            ? msg.season
            : 'spring'),
          weather: (msg.weather === 'rain' || msg.weather === 'thunder' || msg.weather === 'snow'
            ? msg.weather
            : 'clear'),
          tileDeltas: {},
          chests: {},
          furnaces: {},
          players: new Map(),
          cleanupTimer: null,
          lastSyncBroadcast: 0,
        };

        const hostPlayer: ServerPlayer = {
          id: playerId,
          name: playerName,
          ws,
          isHost: true,
          x: 540,
          y: 62,
          vx: 0,
          vy: 0,
          facing: 1,
          dimension: 'overworld',
          hp: 20,
          maxHp: 20,
          walkCycle: 0,
          swingTimer: 0,
          crawling: false,
          sleeping: false,
          inWater: false,
          heldItemId: null,
          armor: { helmet: null, chestplate: null, leggings: null, boots: null },
          appearance: msg.appearance && typeof msg.appearance === 'object' ? (msg.appearance as Record<string, unknown>) : undefined,
        };
        room.players.set(playerId, hostPlayer);
        rooms.set(code, room);
        joinedRoomCode = code;

        safeSend(ws, {
          type: 'room_joined',
          roomCode: code,
          playerId,
          isHost: true,
          roomState: {
            code: room.code,
            seed: room.seed,
            mode: room.mode,
            peaceful: room.peaceful,
            timeOfDay: room.timeOfDay,
            day: room.day,
            season: room.season,
            weather: room.weather,
            tileDeltas: room.tileDeltas,
            chests: room.chests,
            furnaces: room.furnaces,
            peers: Array.from(room.players.values()).map(serializePlayer),
          },
        });
        return;
      }

      if (type === 'join_room') {
        const code = String(msg.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          safeSend(ws, {
            type: 'room_error',
            message: `Không tìm thấy phòng "${code}". Hãy kiểm tra lại mã phòng!`,
          });
          return;
        }
        if (room.cleanupTimer) {
          clearTimeout(room.cleanupTimer);
          room.cleanupTimer = null;
        }
        if (joinedRoomCode && joinedRoomCode !== code) {
          removePlayerFromRoom(playerId, joinedRoomCode, true);
        }
        joinedRoomCode = code;
        const playerName = String(msg.name || 'Người chơi').trim().slice(0, 18) || 'Người chơi';
        const peer: ServerPlayer = {
          id: playerId,
          name: playerName,
          ws,
          isHost: room.players.size === 0,
          x: 540,
          y: 62,
          vx: 0,
          vy: 0,
          facing: 1,
          dimension: 'overworld',
          hp: 20,
          maxHp: 20,
          walkCycle: 0,
          swingTimer: 0,
          crawling: false,
          sleeping: false,
          inWater: false,
          heldItemId: null,
          armor: { helmet: null, chestplate: null, leggings: null, boots: null },
          appearance: msg.appearance && typeof msg.appearance === 'object' ? (msg.appearance as Record<string, unknown>) : undefined,
        };
        room.players.set(playerId, peer);

        safeSend(ws, {
          type: 'room_joined',
          roomCode: code,
          playerId,
          isHost: peer.isHost,
          roomState: {
            code: room.code,
            seed: room.seed,
            mode: room.mode,
            peaceful: room.peaceful,
            timeOfDay: room.timeOfDay,
            day: room.day,
            season: room.season,
            weather: room.weather,
            tileDeltas: room.tileDeltas,
            chests: room.chests,
            furnaces: room.furnaces,
            peers: Array.from(room.players.values()).map(serializePlayer),
          },
        });
        broadcastRoom(room, { type: 'peer_joined', peer: serializePlayer(peer) }, playerId);
        broadcastPeersSync(room);
        return;
      }

      if (type === 'leave_room') {
        removePlayerFromRoom(playerId, joinedRoomCode, true);
        joinedRoomCode = null;
        safeSend(ws, { type: 'room_left' });
        return;
      }

      if (!joinedRoomCode) return;
      const room = rooms.get(joinedRoomCode);
      if (!room) return;
      const sender = room.players.get(playerId);
      if (!sender) return;

      if (type === 'player_state') {
        const st = (msg.state || {}) as Record<string, unknown>;
        if (typeof st.name === 'string' && st.name.trim()) {
          sender.name = st.name.trim().slice(0, 18);
        }
        if (typeof st.x === 'number' && Number.isFinite(st.x)) sender.x = st.x;
        if (typeof st.y === 'number' && Number.isFinite(st.y)) sender.y = st.y;
        if (typeof st.vx === 'number' && Number.isFinite(st.vx)) sender.vx = st.vx;
        if (typeof st.vy === 'number' && Number.isFinite(st.vy)) sender.vy = st.vy;
        if (st.facing === 1 || st.facing === -1) sender.facing = st.facing;
        if (st.dimension === 'overworld' || st.dimension === 'nether') sender.dimension = st.dimension;
        if (typeof st.hp === 'number') sender.hp = st.hp;
        if (typeof st.maxHp === 'number') sender.maxHp = st.maxHp;
        if (typeof st.walkCycle === 'number') sender.walkCycle = st.walkCycle;
        if (typeof st.swingTimer === 'number') sender.swingTimer = st.swingTimer;
        sender.crawling = Boolean(st.crawling);
        sender.sleeping = Boolean(st.sleeping);
        sender.inWater = Boolean(st.inWater);
        sender.heldItemId = typeof st.heldItemId === 'string' ? st.heldItemId : null;
        if (st.armor && typeof st.armor === 'object') {
          sender.armor = st.armor as ServerPlayer['armor'];
        }
        if (st.appearance && typeof st.appearance === 'object') {
          sender.appearance = st.appearance as Record<string, unknown>;
        }

        const now = Date.now();
        if (now - room.lastSyncBroadcast >= 45) {
          room.lastSyncBroadcast = now;
          broadcastPeersSync(room);
        }
        return;
      }

      if (type === 'tile_set') {
        const dim: DimensionId = msg.dim === 'nether' ? 'nether' : 'overworld';
        const tx = Math.floor(Number(msg.x));
        const ty = Math.floor(Number(msg.y));
        const block = Math.floor(Number(msg.block));
        if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(block)) return;
        const deltaKey = `${dim}:${tx},${ty}`;
        room.tileDeltas[deltaKey] = block;
        if (msg.chest !== undefined) {
          if (msg.chest === null) delete room.chests[deltaKey];
          else room.chests[deltaKey] = msg.chest;
        }
        if (msg.furnace !== undefined) {
          if (msg.furnace === null) delete room.furnaces[deltaKey];
          else room.furnaces[deltaKey] = msg.furnace;
        }
        broadcastRoom(
          room,
          {
            type: 'tile_set',
            fromId: playerId,
            dim,
            x: tx,
            y: ty,
            block,
            chest: msg.chest,
            furnace: msg.furnace,
          },
          playerId
        );
        return;
      }

      if (type === 'world_meta' && sender.isHost) {
        if (typeof msg.timeOfDay === 'number') room.timeOfDay = msg.timeOfDay;
        if (typeof msg.day === 'number') room.day = msg.day;
        if (msg.season === 'spring' || msg.season === 'summer' || msg.season === 'autumn' || msg.season === 'winter') {
          room.season = msg.season;
        }
        if (msg.weather === 'clear' || msg.weather === 'rain' || msg.weather === 'thunder' || msg.weather === 'snow') {
          room.weather = msg.weather;
        }
        if (typeof msg.peaceful === 'boolean') room.peaceful = msg.peaceful;
        if (msg.mode === 'survival' || msg.mode === 'creative') room.mode = msg.mode;
        broadcastRoom(
          room,
          {
            type: 'world_meta',
            timeOfDay: room.timeOfDay,
            day: room.day,
            season: room.season,
            weather: room.weather,
            peaceful: room.peaceful,
            mode: room.mode,
          },
          playerId
        );
      }
    });

    ws.on('close', () => {
      removePlayerFromRoom(playerId, joinedRoomCode, false);
      joinedRoomCode = null;
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.use(async (req, res, next) => {
      if (req.method !== 'GET' || req.originalUrl.startsWith('/api')) {
        next();
        return;
      }
      try {
        const htmlPath = path.resolve(process.cwd(), 'index.html');
        let template = fs.readFileSync(htmlPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Minecraft 2D server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
