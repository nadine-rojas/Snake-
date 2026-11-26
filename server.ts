/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import express from 'express';
import { createServer as createViteServer } from 'vite';
import { Server } from 'socket.io';
import { createServer } from 'http';
import { v4 as uuidv4 } from 'uuid';
import {
  GameState,
  Player,
  WORLD_SIZE,
  TICK_RATE,
  MAX_ORBS,
  INITIAL_LENGTH,
  MIN_BOOST_LENGTH,
  BOOST_DRAIN_RATE,
  SEGMENT_SPACING,
  NEON_COLORS,
} from './src/shared/types.ts';

const app = express();
  app.set("trust proxy", 2);
const httpServer = createServer(app);
const io = new Server(httpServer, {
    allowRequest: (req, cb) => {
      const ok = isAllowedWsOrigin(req);
      cb(ok ? null : 'Origin not allowed', ok);
    },
    cors: {
      origin: (origin, cb) => {
        if (!origin || typeof origin !== 'string') return cb(new Error('Origin required'));
        try {
          const parsed = new URL(origin);
          const h = parsed.hostname.toLowerCase();
          const appUrl = (process.env.APP_URL || '').trim();
          if (appUrl) {
            try {
              if (parsed.origin === new URL(appUrl).origin) return cb(null, true);
            } catch {}
          }
          const isCloudRun = Boolean(process.env.K_SERVICE || appUrl);
          if (!isCloudRun && (h === 'localhost' || h === '127.0.0.1')) return cb(null, true);
          if (h === 'ai.studio' || h.endsWith('.ai.studio') || h === 'aistudio.google.com') {
            return cb(null, true);
          }
        } catch {}
        return cb(new Error('Origin not allowed'));
      },
    },
  // Long snakes send many segments per update; keep a bounded but roomy limit.
  maxHttpBufferSize: 256 * 1024,
});

const MAX_SEGMENTS = 4000;
const isFiniteNum = (v: any): v is number => typeof v === 'number' && Number.isFinite(v);
const isValidSegment = (s: any) => !!s && typeof s === 'object' && isFiniteNum(s.x) && isFiniteNum(s.y);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const PORT = 3000;

const COLORS = NEON_COLORS.map((c) => c.hex);

const state: GameState = {
  players: {},
  orbs: {},
  leaderboard: [],
  aliveCount: 0,
};

const boostOrbBanks: Record<string, number> = {};

function spawnOrb(
  x?: number,
  y?: number,
  value = 1,
  color?: string,
  force = false,
  droppedBy?: string,
) {
  if (!force && Object.keys(state.orbs).length >= MAX_ORBS) return;
  const id = uuidv4();
  const margin = WORLD_SIZE / 2 - 2;
  const clampedX = x !== undefined ? Math.max(-margin, Math.min(margin, x)) : (Math.random() - 0.5) * (WORLD_SIZE - 6);
  const clampedY = y !== undefined ? Math.max(-margin, Math.min(margin, y)) : (Math.random() - 0.5) * (WORLD_SIZE - 6);

  state.orbs[id] = {
    id,
    x: clampedX,
    y: clampedY,
    value,
    color: color ?? COLORS[Math.floor(Math.random() * COLORS.length)],
    droppedBy,
    createdAt: Date.now(),
  };
}

// Initial orbs
for (let i = 0; i < 180; i++) {
  spawnOrb();
}

let snakeCounter = 1;

io.on('connection', (socket) => {
  console.log('Player connected:', socket.id);

  // Wrap every handler so a malformed client message can never throw out of
  // the socket.io event loop and crash the process.
  const safeOn = (event: string, handler: (...args: any[]) => void) => {
    socket.on(event, (...args: any[]) => {
      try {
        handler(...args);
      } catch (err) {
        console.error(`Error handling '${event}' from ${socket.id}:`, err);
      }
    });
  };

  safeOn('join', (payload?: { name?: unknown; color?: unknown }) => {
    const rawName = typeof payload?.name === 'string' ? payload.name.replace(/[\r\n\t]/g, ' ').trim() : '';
    const name = rawName ? rawName.slice(0, 18) : `Snake-${snakeCounter++}`;
    const rawColor = typeof payload?.color === 'string' ? payload.color.trim() : '';
    const color = HEX_COLOR_RE.test(rawColor) ? rawColor : COLORS[Math.floor(Math.random() * COLORS.length)];

    const spawnRange = WORLD_SIZE - 36;
    const startX = (Math.random() - 0.5) * spawnRange;
    const startY = (Math.random() - 0.5) * spawnRange;
    // Aim broadly toward center so new players don't spawn facing straight into the barrier
    const toCenter = Math.atan2(-startY, -startX);
    const angle = toCenter + (Math.random() - 0.5) * 1.4;

    const segments = [];
    for (let i = 0; i < INITIAL_LENGTH; i++) {
      segments.push({
        x: startX - Math.cos(angle) * i * SEGMENT_SPACING,
        y: startY - Math.sin(angle) * i * SEGMENT_SPACING,
      });
    }

    boostOrbBanks[socket.id] = 0;
    state.players[socket.id] = {
      id: socket.id,
      name,
      color,
      segments,
      score: INITIAL_LENGTH,
      isBoosting: false,
      state: 'alive',
      currentAngle: angle,
      inputs: { left: false, right: false, boost: false },
      deathReason: undefined,
    };

    socket.emit('init', socket.id);
  });

  safeOn('update_state', (data: { segments: any[]; score: number; currentAngle: number; isBoosting: boolean; state: string; deathReason?: unknown }) => {
    if (!data || typeof data !== 'object') return;
    if (!Array.isArray(data.segments) || data.segments.length > MAX_SEGMENTS || !data.segments.every(isValidSegment)) return;
    if (!isFiniteNum(data.score) || !isFiniteNum(data.currentAngle)) return;
    const player = Object.prototype.hasOwnProperty.call(state.players, socket.id) ? state.players[socket.id] : undefined;
    if (player && player.state === 'alive' && data.segments.length > 0) {
      player.segments = data.segments.map((seg: any) => ({ x: seg.x, y: seg.y }));
      player.score = data.score;
      player.currentAngle = data.currentAngle;
      player.isBoosting = !!data.isBoosting;

      if (data.state === 'dead') {
        player.state = 'dead';
        player.isBoosting = false;
        player.deathReason = typeof data.deathReason === 'string' ? data.deathReason.slice(0, 48) : undefined;
        delete boostOrbBanks[socket.id];
        // Drop orbs along the fallen snake
        player.segments.forEach((seg, i) => {
          if (i % 2 === 0) spawnOrb(seg.x, seg.y, 1, player.color, true, player.id);
        });
      }
    }
  });

  safeOn('collect_orb', (orbId: string) => {
    if (typeof orbId !== 'string') return;
    if (Object.prototype.hasOwnProperty.call(state.orbs, orbId)) {
      delete state.orbs[orbId];
    }
  });

  safeOn('disconnect', () => {
    console.log('Player disconnected:', socket.id);
    const player = state.players[socket.id];
    if (player && player.state === 'alive') {
      // Drop orbs
      player.segments.forEach((seg, i) => {
        if (i % 2 === 0) spawnOrb(seg.x, seg.y, 1, player.color, true, player.id);
      });
    }
    delete boostOrbBanks[socket.id];
    delete state.players[socket.id];
  });
});

// Game Loop
setInterval(() => {
  try {
    // Deterministic boost orb trail behind boosting snakes (1 orb per 1 unit of energy/size spent)
    const drainPerTick = BOOST_DRAIN_RATE / TICK_RATE;
    for (const id in state.players) {
      const player = state.players[id];
      if (player.state === 'alive' && player.isBoosting && player.score > MIN_BOOST_LENGTH && player.segments.length > 0) {
        boostOrbBanks[id] = (boostOrbBanks[id] || 0) + drainPerTick;
        if (boostOrbBanks[id] >= 1) {
          boostOrbBanks[id] -= 1;
          const tail = player.segments[player.segments.length - 1];
          const jitterX = (Math.random() - 0.5) * 0.35;
          const jitterY = (Math.random() - 0.5) * 0.35;
          spawnOrb(tail.x + jitterX, tail.y + jitterY, 1, player.color, true, player.id);
        }
      }
    }

    // Spawn random ambient orbs
    if (Math.random() < 0.2) {
      spawnOrb();
    }

    // Update leaderboard & alive count
    const alivePlayers = Object.values(state.players).filter((p) => p.state === 'alive');
    state.aliveCount = alivePlayers.length;
    state.leaderboard = alivePlayers
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((p) => ({ id: p.id, name: p.name, score: Math.floor(p.score), color: p.color }));

    // Broadcast state
    io.emit('state', state);
  } catch (err) {
    console.error('Game loop tick failed:', err);
  }
}, 1000 / TICK_RATE);

function isAllowedWsOrigin(req: any): boolean {
  const origin = req?.headers?.origin;
  if (!origin || typeof origin !== "string") return false;
  try {
    const parsed = new URL(origin);
    const h = parsed.hostname.toLowerCase();
    const appUrl = (process.env.APP_URL || "").trim();
    if (appUrl) {
      try {
        if (parsed.origin === new URL(appUrl).origin) return true;
      } catch {}
    }
    const xfh = String(req?.headers?.["x-forwarded-host"] || "").split(",")[0].trim().toLowerCase();
    if (xfh && parsed.host.toLowerCase() === xfh) return true;
    const isCloudRun = Boolean(process.env.K_SERVICE || appUrl);
    if (!isCloudRun && (h === "localhost" || h === "127.0.0.1")) return true;
    if (!isCloudRun) {
      const hostHeader = String(req?.headers?.host || "").split(",")[0].trim().toLowerCase();
      if (hostHeader && parsed.host.toLowerCase() === hostHeader) return true;
    }
    return h === "ai.studio" || h.endsWith(".ai.studio") || h === "aistudio.google.com";
  } catch {
    return false;
  }
}

async function startServer() {
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
