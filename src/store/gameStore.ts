/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import {
  BADGES,
  BadgeDefinition,
  BadgeId,
  GameMode,
  GameState,
  NEON_COLORS,
  PlayerProfile,
  SKINS,
  SkinDefinition,
  SkinId,
} from '../shared/types';
import { soundEngine } from '../audio/soundEngine';

const PROFILE_STORAGE_KEY = 'neon_snake_profile_v1';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_SKIN_IDS = new Set<string>(SKINS.map((s) => s.id));

function createDefaultProfile(): PlayerProfile {
  let legacyName = '';
  let legacyColor = NEON_COLORS[0].hex;
  try {
    legacyName = localStorage.getItem('neon_snake_name') || '';
    const savedColor = localStorage.getItem('neon_snake_color') || '';
    if (HEX_COLOR_RE.test(savedColor)) legacyColor = savedColor;
  } catch {
    // ignore storage errors
  }

  return {
    name: legacyName,
    color: legacyColor,
    skin: 'classic',
    p2Name: '',
    p2Color: NEON_COLORS[1].hex,
    p2Skin: 'classic',
    maxLength: 0,
    totalOrbs: 0,
    totalBoostSeconds: 0,
    totalKills: 0,
    unlockedBadges: {},
    unlockedSkins: { classic: Date.now() },
  };
}

function evaluateNewSkins(profile: PlayerProfile): {
  updatedProfile: PlayerProfile;
  newlyUnlocked: SkinDefinition[];
} {
  const newlyUnlocked: SkinDefinition[] = [];
  let nextSkins: Partial<Record<SkinId, number>> | null = null;

  for (const skin of SKINS) {
    if (profile.unlockedSkins[skin.id]) continue;
    if (profile.totalOrbs >= skin.requiredOrbs) {
      if (!nextSkins) nextSkins = { ...profile.unlockedSkins };
      nextSkins[skin.id] = Date.now();
      newlyUnlocked.push(skin);
    }
  }

  if (!nextSkins) {
    return { updatedProfile: profile, newlyUnlocked };
  }

  return {
    updatedProfile: {
      ...profile,
      unlockedSkins: nextSkins,
    },
    newlyUnlocked,
  };
}

function loadProfile(): PlayerProfile {
  const fallback = createDefaultProfile();
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;

    const unlockedBadges: Partial<Record<BadgeId, number>> = {};
    if (parsed.unlockedBadges && typeof parsed.unlockedBadges === 'object') {
      for (const b of BADGES) {
        const ts = parsed.unlockedBadges[b.id];
        if (typeof ts === 'number' && Number.isFinite(ts)) {
          unlockedBadges[b.id] = ts;
        }
      }
    }

    const unlockedSkins: Partial<Record<SkinId, number>> = { classic: Date.now() };
    if (parsed.unlockedSkins && typeof parsed.unlockedSkins === 'object') {
      for (const s of SKINS) {
        const ts = parsed.unlockedSkins[s.id];
        if (typeof ts === 'number' && Number.isFinite(ts)) {
          unlockedSkins[s.id] = ts;
        }
      }
    }

    const totalOrbs =
      typeof parsed.totalOrbs === 'number' && Number.isFinite(parsed.totalOrbs)
        ? Math.max(0, parsed.totalOrbs)
        : 0;

    const rawSkin = typeof parsed.skin === 'string' && VALID_SKIN_IDS.has(parsed.skin) ? (parsed.skin as SkinId) : 'classic';
    const rawP2Skin = typeof parsed.p2Skin === 'string' && VALID_SKIN_IDS.has(parsed.p2Skin) ? (parsed.p2Skin as SkinId) : 'classic';

    const loaded: PlayerProfile = {
      name: typeof parsed.name === 'string' ? parsed.name.slice(0, 18) : fallback.name,
      color: typeof parsed.color === 'string' && HEX_COLOR_RE.test(parsed.color) ? parsed.color : fallback.color,
      skin: rawSkin,
      p2Name: typeof parsed.p2Name === 'string' ? parsed.p2Name.slice(0, 18) : fallback.p2Name,
      p2Color: typeof parsed.p2Color === 'string' && HEX_COLOR_RE.test(parsed.p2Color) ? parsed.p2Color : fallback.p2Color,
      p2Skin: rawP2Skin,
      maxLength: typeof parsed.maxLength === 'number' && Number.isFinite(parsed.maxLength) ? Math.max(0, parsed.maxLength) : 0,
      totalOrbs,
      totalBoostSeconds:
        typeof parsed.totalBoostSeconds === 'number' && Number.isFinite(parsed.totalBoostSeconds)
          ? Math.max(0, parsed.totalBoostSeconds)
          : 0,
      totalKills: typeof parsed.totalKills === 'number' && Number.isFinite(parsed.totalKills) ? Math.max(0, parsed.totalKills) : 0,
      unlockedBadges,
      unlockedSkins,
    };

    // Retroactively unlock skins earned by existing totalOrbs without spamming toasts on load
    const { updatedProfile } = evaluateNewSkins(loaded);
    if (!updatedProfile.unlockedSkins[updatedProfile.skin]) updatedProfile.skin = 'classic';
    if (!updatedProfile.unlockedSkins[updatedProfile.p2Skin]) updatedProfile.p2Skin = 'classic';
    return updatedProfile;
  } catch {
    return fallback;
  }
}

let lastProfileSaveTime = 0;
function saveProfile(profile: PlayerProfile, immediate = false) {
  const now = performance.now();
  if (!immediate && now - lastProfileSaveTime < 450) return;
  lastProfileSaveTime = now;
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    localStorage.setItem('neon_snake_name', profile.name);
    localStorage.setItem('neon_snake_color', profile.color);
  } catch {
    // ignore storage quota errors
  }
}

function evaluateNewBadges(profile: PlayerProfile): { updatedProfile: PlayerProfile; newlyUnlocked: BadgeDefinition[] } {
  const newlyUnlocked: BadgeDefinition[] = [];
  let nextBadges: Partial<Record<BadgeId, number>> | null = null;

  for (const badge of BADGES) {
    if (profile.unlockedBadges[badge.id]) continue;
    const metricValue = profile[badge.metric];
    if (metricValue >= badge.target) {
      if (!nextBadges) nextBadges = { ...profile.unlockedBadges };
      nextBadges[badge.id] = Date.now();
      newlyUnlocked.push(badge);
    }
  }

  if (!nextBadges) {
    return { updatedProfile: profile, newlyUnlocked };
  }

  return {
    updatedProfile: {
      ...profile,
      unlockedBadges: nextBadges,
    },
    newlyUnlocked,
  };
}

interface GameStore {
  socket: Socket | null;
  gameState: GameState | null;
  playerId: string | null;

  gameMode: GameMode;
  hasJoined1P: boolean;
  profile: PlayerProfile;
  activeBadgeToast: BadgeDefinition | null;
  badgeQueue: BadgeDefinition[];
  activeSkinToast: SkinDefinition | null;
  skinQueue: SkinDefinition[];
  crashNotice: string | null;

  isMuted: boolean;
  local2PStatus: 'idle' | 'playing';
  local2PSessionOrbs: number;

  setGameMode: (mode: GameMode) => void;
  setPlayerName: (name: string) => void;
  setPlayerColor: (color: string) => void;
  setPlayerSkin: (skin: SkinId) => void;
  setP2Name: (name: string) => void;
  setP2Color: (color: string) => void;
  setP2Skin: (skin: SkinId) => void;
  toggleMute: () => void;
  triggerCrashNotice: (message: string) => void;

  recordLength: (length: number) => void;
  recordOrbEaten: (count?: number) => void;
  recordBoostTime: (seconds: number) => void;
  recordKill: () => void;
  flushProfile: () => void;
  dismissBadgeToast: () => void;
  dismissSkinToast: () => void;

  connect: () => void;
  joinGame: (name?: string, color?: string, skin?: SkinId) => void;
  startLocal2P: () => void;
  returnToMenu: () => void;
  setLocal2PStateSnapshot: (state: GameState, sessionOrbs: number) => void;

  sendPlayerState: (data: any) => void;
  sendCollectOrb: (orbId: string) => void;
}

export const globalGameState: { current: GameState | null } = { current: null };
let lastUiUpdate = 0;
let toastTimerId: number | null = null;
let skinToastTimerId: number | null = null;
let crashNoticeTimerId: number | null = null;

export const useGameStore = create<GameStore>((set, get) => {
  const enqueueBadges = (badges: BadgeDefinition[]) => {
    if (badges.length === 0) return;

    const showNext = () => {
      const { badgeQueue } = get();
      if (badgeQueue.length === 0) {
        set({ activeBadgeToast: null });
        toastTimerId = null;
        return;
      }
      const [next, ...rest] = badgeQueue;
      soundEngine.playBadgeUnlock();
      set({ activeBadgeToast: next, badgeQueue: rest });
      if (toastTimerId !== null) window.clearTimeout(toastTimerId);
      toastTimerId = window.setTimeout(showNext, 3800);
    };

    set((s) => ({ badgeQueue: [...s.badgeQueue, ...badges] }));
    if (!get().activeBadgeToast) {
      showNext();
    }
  };

  const enqueueSkins = (skins: SkinDefinition[]) => {
    if (skins.length === 0) return;

    const showNext = () => {
      const { skinQueue } = get();
      if (skinQueue.length === 0) {
        set({ activeSkinToast: null });
        skinToastTimerId = null;
        return;
      }
      const [next, ...rest] = skinQueue;
      soundEngine.playBadgeUnlock();
      set({ activeSkinToast: next, skinQueue: rest });
      if (skinToastTimerId !== null) window.clearTimeout(skinToastTimerId);
      skinToastTimerId = window.setTimeout(showNext, 3800);
    };

    set((s) => ({ skinQueue: [...s.skinQueue, ...skins] }));
    if (!get().activeSkinToast) {
      showNext();
    }
  };

  const applyProfileUpdate = (mutator: (p: PlayerProfile) => PlayerProfile, immediateSave = false) => {
    const current = get().profile;
    const mutated = mutator(current);
    const { updatedProfile: withBadges, newlyUnlocked: newBadges } = evaluateNewBadges(mutated);
    const { updatedProfile: finalProfile, newlyUnlocked: newSkins } = evaluateNewSkins(withBadges);
    const mustSaveNow = immediateSave || newBadges.length > 0 || newSkins.length > 0;
    saveProfile(finalProfile, mustSaveNow);
    set({ profile: finalProfile });
    if (newBadges.length > 0) {
      enqueueBadges(newBadges);
    }
    if (newSkins.length > 0) {
      enqueueSkins(newSkins);
    }
  };

  return {
    socket: null,
    gameState: null,
    playerId: null,

    gameMode: '1p',
    hasJoined1P: false,
    profile: loadProfile(),
    activeBadgeToast: null,
    badgeQueue: [],
    activeSkinToast: null,
    skinQueue: [],
    crashNotice: null,

    isMuted: soundEngine.isMuted(),
    local2PStatus: 'idle',
    local2PSessionOrbs: 0,

    setGameMode: (mode) => {
      set({
        gameMode: mode,
        local2PStatus: 'idle',
        local2PSessionOrbs: 0,
        crashNotice: null,
      });
    },

    setPlayerName: (name) => {
      applyProfileUpdate((p) => ({ ...p, name: name.slice(0, 18) }), true);
    },

    setPlayerColor: (color) => {
      if (!HEX_COLOR_RE.test(color)) return;
      applyProfileUpdate((p) => ({ ...p, color }), true);
    },

    setPlayerSkin: (skin) => {
      const { profile } = get();
      const def = SKINS.find((s) => s.id === skin);
      if (!def) return;
      if (!profile.unlockedSkins[skin] && profile.totalOrbs < def.requiredOrbs) return;
      applyProfileUpdate((p) => ({ ...p, skin }), true);
    },

    setP2Name: (p2Name) => {
      applyProfileUpdate((p) => ({ ...p, p2Name: p2Name.slice(0, 18) }), true);
    },

    setP2Color: (p2Color) => {
      if (!HEX_COLOR_RE.test(p2Color)) return;
      applyProfileUpdate((p) => ({ ...p, p2Color }), true);
    },

    setP2Skin: (p2Skin) => {
      const { profile } = get();
      const def = SKINS.find((s) => s.id === p2Skin);
      if (!def) return;
      if (!profile.unlockedSkins[p2Skin] && profile.totalOrbs < def.requiredOrbs) return;
      applyProfileUpdate((p) => ({ ...p, p2Skin }), true);
    },

    toggleMute: () => {
      const next = !get().isMuted;
      soundEngine.setMuted(next);
      if (!next) soundEngine.unlock();
      set({ isMuted: next });
    },

    triggerCrashNotice: (message) => {
      if (crashNoticeTimerId !== null) window.clearTimeout(crashNoticeTimerId);
      set({ crashNotice: message });
      crashNoticeTimerId = window.setTimeout(() => {
        set({ crashNotice: null });
        crashNoticeTimerId = null;
      }, 2400);
    },

    recordLength: (length) => {
      const floored = Math.floor(length);
      if (floored <= get().profile.maxLength) return;
      applyProfileUpdate((p) => (floored > p.maxLength ? { ...p, maxLength: floored } : p), false);
    },

    recordOrbEaten: (count = 1) => {
      applyProfileUpdate((p) => ({ ...p, totalOrbs: p.totalOrbs + count }), false);
    },

    recordBoostTime: (seconds) => {
      if (seconds <= 0) return;
      applyProfileUpdate((p) => ({ ...p, totalBoostSeconds: p.totalBoostSeconds + seconds }), false);
    },

    recordKill: () => {
      applyProfileUpdate((p) => ({ ...p, totalKills: p.totalKills + 1 }), true);
    },

    flushProfile: () => {
      saveProfile(get().profile, true);
    },

    dismissBadgeToast: () => {
      if (toastTimerId !== null) {
        window.clearTimeout(toastTimerId);
        toastTimerId = null;
      }
      const { badgeQueue } = get();
      if (badgeQueue.length > 0) {
        const [next, ...rest] = badgeQueue;
        soundEngine.playBadgeUnlock();
        set({ activeBadgeToast: next, badgeQueue: rest });
        toastTimerId = window.setTimeout(() => get().dismissBadgeToast(), 3800);
      } else {
        set({ activeBadgeToast: null });
      }
    },

    dismissSkinToast: () => {
      if (skinToastTimerId !== null) {
        window.clearTimeout(skinToastTimerId);
        skinToastTimerId = null;
      }
      const { skinQueue } = get();
      if (skinQueue.length > 0) {
        const [next, ...rest] = skinQueue;
        soundEngine.playBadgeUnlock();
        set({ activeSkinToast: next, skinQueue: rest });
        skinToastTimerId = window.setTimeout(() => get().dismissSkinToast(), 3800);
      } else {
        set({ activeSkinToast: null });
      }
    },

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
        set({ playerId: id, hasJoined1P: true, crashNotice: null });
      });

      socket.on('respawned', (data: {
        segments: { x: number; y: number }[];
        score: number;
        currentAngle: number;
        invulnerableUntil: number;
        spawnEpoch: number;
        serverTime: number;
      }) => {
        const { playerId } = get();
        const gs = globalGameState.current;
        if (gs && playerId && gs.players[playerId]) {
          gs.serverTime = data.serverTime;
          gs.players[playerId].segments = data.segments;
          gs.players[playerId].score = data.score;
          gs.players[playerId].currentAngle = data.currentAngle;
          gs.players[playerId].isBoosting = false;
          gs.players[playerId].state = 'alive';
          gs.players[playerId].invulnerableUntil = data.invulnerableUntil;
          gs.players[playerId].spawnEpoch = data.spawnEpoch;
          set({ gameState: { ...gs } });
        }
      });

      socket.on('player_killed', () => {
        get().recordKill();
      });

      socket.on('state', (state: GameState) => {
        if (get().gameMode !== '1p') return;
        globalGameState.current = state;
        const now = Date.now();
        if (now - lastUiUpdate > 80) {
          set({ gameState: state });
          lastUiUpdate = now;
        }
      });

      set({ socket });
    },

    joinGame: (name, color, skin) => {
      const { socket, profile } = get();
      soundEngine.unlock();
      const finalName = (name ?? profile.name).trim();
      const finalColor = color ?? profile.color;
      const finalSkin = skin ?? profile.skin;

      applyProfileUpdate(
        (p) => ({
          ...p,
          name: name !== undefined ? name.slice(0, 18) : p.name,
          color: color && HEX_COLOR_RE.test(color) ? color : p.color,
          skin: finalSkin,
        }),
        true
      );
      set({ gameMode: '1p', hasJoined1P: true, crashNotice: null });

      if (socket) {
        socket.emit('join', {
          name: finalName,
          color: finalColor,
          skin: finalSkin,
        });
        soundEngine.playSpawn();
      }
    },

    startLocal2P: () => {
      soundEngine.unlock();
      saveProfile(get().profile, true);
      set({
        gameMode: '2p',
        local2PStatus: 'playing',
        local2PSessionOrbs: 0,
        crashNotice: null,
      });
      soundEngine.playSpawn();
    },

    returnToMenu: () => {
      const { gameMode, socket } = get();
      saveProfile(get().profile, true);
      if (gameMode === '1p') {
        if (socket) {
          socket.emit('leave');
        }
        set({ hasJoined1P: false, crashNotice: null });
      } else {
        set({ local2PStatus: 'idle', crashNotice: null });
      }
    },

    setLocal2PStateSnapshot: (state, sessionOrbs) => {
      globalGameState.current = state;
      const now = Date.now();
      if (now - lastUiUpdate > 80) {
        set({ gameState: state, local2PSessionOrbs: sessionOrbs });
        lastUiUpdate = now;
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
  };
});
