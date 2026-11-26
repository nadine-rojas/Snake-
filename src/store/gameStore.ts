/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import { GameState, NEON_COLORS } from '../shared/types';
import { soundEngine } from '../audio/soundEngine';

const getSavedString = (key: string, fallback: string): string => {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
};

interface GameStore {
  socket: Socket | null;
  gameState: GameState | null;
  playerId: string | null;
  playerName: string;
  playerColor: string;
  isMuted: boolean;
  deathReason: string | null;
  setPlayerName: (name: string) => void;
  setPlayerColor: (color: string) => void;
  toggleMute: () => void;
  setDeathReason: (reason: string | null) => void;
  connect: () => void;
  joinGame: (name?: string, color?: string) => void;
  sendPlayerState: (data: any) => void;
  sendCollectOrb: (orbId: string) => void;
}

export const globalGameState: { current: GameState | null } = { current: null };
let lastUiUpdate = 0;

export const useGameStore = create<GameStore>((set, get) => ({
  socket: null,
  gameState: null,
  playerId: null,
  playerName: getSavedString('neon_snake_name', ''),
  playerColor: getSavedString('neon_snake_color', NEON_COLORS[0].hex),
  isMuted: soundEngine.isMuted(),
  deathReason: null,

  setPlayerName: (name) => {
    try {
      localStorage.setItem('neon_snake_name', name);
    } catch {
      // ignore
    }
    set({ playerName: name });
  },

  setPlayerColor: (color) => {
    try {
      localStorage.setItem('neon_snake_color', color);
    } catch {
      // ignore
    }
    set({ playerColor: color });
  },

  toggleMute: () => {
    const next = !get().isMuted;
    soundEngine.setMuted(next);
    if (!next) {
      soundEngine.unlock();
    }
    set({ isMuted: next });
  },

  setDeathReason: (reason) => set({ deathReason: reason }),

  connect: () => {
    if (get().socket) return;

    const socket = io({ transports: ['websocket'] });

    socket.on('connect_error', (err) => {
      console.warn('Socket connection warning:', err.message);
    });

    socket.on('connect', () => {
      console.log('Connected to server');
    });

    socket.on('init', (id: string) => {
      set({ playerId: id, deathReason: null });
    });

    socket.on('state', (state: GameState) => {
      globalGameState.current = state;
      const now = Date.now();
      if (now - lastUiUpdate > 80) { // Smooth ~12.5Hz HUD updates
        set({ gameState: state });
        lastUiUpdate = now;
      }
    });

    set({ socket });
  },

  joinGame: (name, color) => {
    const { socket, playerName, playerColor } = get();
    soundEngine.unlock();
    const finalName = (name ?? playerName).trim();
    const finalColor = color ?? playerColor;
    if (name !== undefined) get().setPlayerName(name);
    if (color !== undefined) get().setPlayerColor(color);
    set({ deathReason: null });

    if (socket) {
      socket.emit('join', {
        name: finalName,
        color: finalColor,
      });
      soundEngine.playSpawn();
    }
  },

  sendPlayerState: (data) => {
    const { socket } = get();
    if (socket) {
      socket.emit('update_state', data);
    }
  },

  sendCollectOrb: (orbId) => {
    const { socket } = get();
    if (socket) {
      socket.emit('collect_orb', orbId);
    }
  },
}));
