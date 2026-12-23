import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8080);
const ROOM_TTL_MS = 15 * 60 * 1000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

function isOriginAllowed(origin) {
  if (ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes('*')) return true;
  if (!origin) return process.env.NODE_ENV !== 'production';
  const normalized = origin.trim().replace(/\/+$/, '');
  return ALLOWED_ORIGINS.includes(normalized);
}

const rooms = new Map();

function generateRoomCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function send(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room, payload, excludeSlot = null) {
  for (const p of room.players) {
    if (p && p.slot !== excludeSlot) {
      send(p.ws, payload);
    }
  }
}

const COOP_LEVEL_WAVES = {
  1: [{ type: 'shadow_ghost', count: 1 }],
  2: [{ type: 'shadow_ghost', count: 2 }],
  3: [{ type: 'screamer', count: 3 }],
  4: [{ type: 'phantom_warrior', count: 4 }],
  5: [{ type: 'blood_wraith', count: 5 }],
  6: [{ type: 'crawler', count: 2 }, { type: 'screamer', count: 1 }, { type: 'phantom_warrior', count: 2 }, { type: 'blood_wraith', count: 1 }],
  7: [{ type: 'blood_wraith', count: 2 }, { type: 'soul_reaper', count: 2 }, { type: 'phantom_warrior', count: 2 }, { type: 'screamer', count: 1 }],
  8: [{ type: 'crawler', count: 2 }, { type: 'soul_reaper', count: 2 }, { type: 'phantom_warrior', count: 2 }, { type: 'blood_wraith', count: 2 }],
  9: [{ type: 'shadow_ghost', count: 2 }, { type: 'screamer', count: 1 }, { type: 'phantom_warrior', count: 2 }, { type: 'blood_wraith', count: 1 }, { type: 'soul_reaper', count: 3 }],
  10: [{ type: 'shadow_ghost', count: 2 }, { type: 'screamer', count: 2 }, { type: 'phantom_warrior', count: 2 }, { type: 'blood_wraith', count: 2 }, { type: 'soul_reaper', count: 2 }]
};

const BASE_HP = {
  shadow_ghost: 65,
  screamer: 75,
  crawler: 70,
  phantom_warrior: 115,
  blood_wraith: 130,
  soul_reaper: 160
};

function spawnLevelEnemies(room, level) {
  room.enemies.clear();
  room.ghostsDefeated = 0;
  room.damageByPlayer = { 1: 0, 2: 0 };
  const groups = COOP_LEVEL_WAVES[level] || COOP_LEVEL_WAVES[5];
  const hpMult = 1 + (level - 1) * 0.14;
  let idx = 0;
  for (const g of groups) {
    for (let i = 0; i < g.count; i++) {
      const id = `g_${level}_${++idx}`;
      const angle = (idx / 10) * Math.PI * 2;
      const dist = 12 + (idx % 3) * 4;
      const maxHp = Math.round((BASE_HP[g.type] || 80) * hpMult);
      room.enemies.set(id, {
        id,
        type: g.type,
        x: Math.cos(angle) * dist,
        z: Math.sin(angle) * dist,
        hp: maxHp,
        maxHp,
        dead: false
      });
    }
  }
}

// Cleanup expired rooms
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.createdAt > ROOM_TTL_MS && !room.started) {
      room.expired = true;
      broadcastRoom(room, { type: 'room_expired', message: 'This room has expired. Ask your friend to create a new room.' });
      rooms.delete(code);
    }
  }
}, 30000);

const server = http.createServer((req, res) => {
  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }

  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname.replace(/\/+$/, '') || '/';
  } catch {
    pathname = '/';
  }

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) }));
    return;
  }

  if (pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('BLOOD MOON: GHOST WARRIORS Co-Op Server');
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'Not Found' }));
});

const wss = new WebSocketServer({
  server,
  verifyClient: (info, done) => {
    const allowed = isOriginAllowed(info.origin);
    if (!allowed) {
      done(false, 403, 'Forbidden origin');
      return;
    }
    done(true);
  }
});

wss.on('connection', (ws) => {
  ws.roomCode = null;
  ws.playerSlot = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (msg.type === 'create_room') {
      const completed = Array.isArray(msg.completedLevels) ? msg.completedLevels : [];
      if (!completed.includes(5)) {
        send(ws, { type: 'join_error', code: 'LEVEL_5_REQUIRED', message: 'Complete Level 5 to unlock Play With Friends.' });
        return;
      }
      const code = generateRoomCode();
      const level = Math.max(1, Math.min(10, Number(msg.level) || 5));
      const room = {
        code,
        level,
        createdAt: Date.now(),
        expired: false,
        started: false,
        players: [
          {
            slot: 1,
            ws,
            hp: 100,
            maxHp: 100,
            weapon: msg.weapon || 'katana',
            fist: msg.fist || null,
            dead: false
          },
          null
        ],
        enemies: new Map(),
        ghostsDefeated: 0,
        damageByPlayer: { 1: 0, 2: 0 }
      };
      rooms.set(code, room);
      ws.roomCode = code;
      ws.playerSlot = 1;
      send(ws, { type: 'room_created', code, slot: 1, level });
      return;
    }

    if (msg.type === 'join_room') {
      const completed = Array.isArray(msg.completedLevels) ? msg.completedLevels : [];
      if (!completed.includes(5)) {
        send(ws, { type: 'join_error', code: 'LEVEL_5_REQUIRED', message: 'Complete Level 5 to unlock Play With Friends.' });
        return;
      }
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        send(ws, { type: 'join_error', code: 'INVALID_CODE', message: 'Invalid room code. Please check and try again.' });
        return;
      }
      if (room.expired || (Date.now() - room.createdAt > ROOM_TTL_MS && !room.started)) {
        rooms.delete(code);
        send(ws, { type: 'join_error', code: 'ROOM_EXPIRED', message: 'This room has expired. Ask your friend to create a new room.' });
        return;
      }
      if (room.players[1] !== null) {
        send(ws, { type: 'join_error', code: 'ROOM_FULL', message: 'This room already has two players.' });
        return;
      }
      if (ws.roomCode === code) return;

      room.players[1] = {
        slot: 2,
        ws,
        hp: 100,
        maxHp: 100,
        weapon: msg.weapon || 'katana',
        fist: msg.fist || null,
        dead: false
      };
      ws.roomCode = code;
      ws.playerSlot = 2;

      send(ws, { type: 'room_joined', code, slot: 2, level: room.level });
      broadcastRoom(room, { type: 'player_joined', slot: 2 });

      // Automatically start cooperative game for both players!
      room.started = true;
      spawnLevelEnemies(room, room.level);
      broadcastRoom(room, {
        type: 'match_start',
        code,
        level: room.level,
        enemies: Array.from(room.enemies.values()),
        players: room.players.map((p) => ({
          slot: p.slot,
          weapon: p.weapon,
          fist: p.fist,
          hp: p.hp,
          maxHp: p.maxHp
        }))
      });
      return;
    }

    const room = ws.roomCode ? rooms.get(ws.roomCode) : null;
    if (!room) return;
    const slot = ws.playerSlot;

    if (msg.type === 'cancel_room') {
      broadcastRoom(room, { type: 'room_cancelled', message: 'Host cancelled the room.' }, slot);
      rooms.delete(room.code);
      ws.roomCode = null;
      return;
    }

    if (msg.type === 'player_state') {
      const p = room.players[slot - 1];
      if (p) {
        p.hp = msg.hp ?? p.hp;
        p.weapon = msg.weapon ?? p.weapon;
        p.fist = msg.fist ?? p.fist;
        p.dead = Boolean(msg.dead);
      }
      broadcastRoom(room, { ...msg, slot }, slot);

      // Check cooperative defeat (both players dead)
      if (room.started && room.players[0]?.dead && room.players[1]?.dead) {
        broadcastRoom(room, {
          type: 'coop_defeat',
          ghostsDefeated: room.ghostsDefeated,
          damageByPlayer: room.damageByPlayer
        });
      }
      return;
    }

    if (msg.type === 'player_attack') {
      broadcastRoom(room, { ...msg, slot }, slot);
      return;
    }

    if (msg.type === 'damage_enemy') {
      const enemy = room.enemies.get(msg.enemyId);
      if (!enemy || enemy.dead) return;
      const dmg = Math.max(1, Math.min(400, Math.round(Number(msg.damage) || 0)));
      enemy.hp = Math.max(0, enemy.hp - dmg);
      room.damageByPlayer[slot] = (room.damageByPlayer[slot] || 0) + dmg;

      if (enemy.hp <= 0) {
        enemy.dead = true;
        room.ghostsDefeated++;
        broadcastRoom(room, {
          type: 'enemy_died',
          enemyId: enemy.id,
          bySlot: slot,
          damage: dmg,
          ghostsDefeated: room.ghostsDefeated,
          totalGhosts: room.enemies.size
        });

        const remaining = Array.from(room.enemies.values()).filter((e) => !e.dead).length;
        if (remaining === 0) {
          broadcastRoom(room, {
            type: 'coop_victory',
            level: room.level,
            totalGhosts: room.enemies.size,
            ghostsDefeated: room.ghostsDefeated,
            damageByPlayer: room.damageByPlayer
          });
        }
      } else {
        broadcastRoom(room, {
          type: 'enemy_damaged',
          enemyId: enemy.id,
          hp: enemy.hp,
          maxHp: enemy.maxHp,
          damage: dmg,
          bySlot: slot
        });
      }
      return;
    }

    if (msg.type === 'enemy_sync' && slot === 1) {
      // Player 1 authoritative enemy position sync
      if (Array.isArray(msg.enemies)) {
        for (const e of msg.enemies) {
          const ref = room.enemies.get(e.id);
          if (ref && !ref.dead) {
            ref.x = e.x;
            ref.z = e.z;
          }
        }
        broadcastRoom(room, { type: 'enemy_sync', enemies: msg.enemies }, 1);
      }
      return;
    }

    if (msg.type === 'revive_player') {
      const targetSlot = slot === 1 ? 2 : 1;
      const target = room.players[targetSlot - 1];
      if (target && target.dead) {
        target.dead = false;
        target.hp = 50;
        broadcastRoom(room, { type: 'player_revived', targetSlot, bySlot: slot, hp: 50 });
      }
      return;
    }

    if (msg.type === 'coop_retry') {
      room.players.forEach((p) => {
        if (p) {
          p.hp = 100;
          p.dead = false;
        }
      });
      spawnLevelEnemies(room, room.level);
      broadcastRoom(room, {
        type: 'match_start',
        code: room.code,
        level: room.level,
        enemies: Array.from(room.enemies.values()),
        players: room.players.map((p) => ({
          slot: p.slot,
          weapon: p.weapon,
          fist: p.fist,
          hp: 100,
          maxHp: 100
        }))
      });
    }
  });

  ws.on('close', () => {
    const code = ws.roomCode;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;
    const slot = ws.playerSlot;
    broadcastRoom(room, { type: 'player_disconnected', slot, message: `Player ${slot} disconnected.` }, slot);
    rooms.delete(code);
  });
});

server.listen(PORT, () => {
  console.log(`Blood Moon Co-Op Server listening on port ${PORT}`);
});
