/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FormEvent, useEffect, useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Award,
  Check,
  Crown,
  Crosshair,
  Footprints,
  Home,
  Lock,
  Palette,
  Shield,
  Sparkles,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  BADGES,
  BadgeId,
  MIN_BOOST_LENGTH,
  NEON_COLORS,
  Player,
  SKINS,
  SkinId,
} from '../shared/types';
import { getSegmentCssColor } from '../shared/skins';
import { Minimap } from './Minimap';
import { touchControlsRef } from './GameScene';

function BadgeIcon({ id, size = 18, color }: { id: BadgeId; size?: number; color?: string }) {
  const props = { size, style: color ? { color } : undefined };
  switch (id) {
    case 'primeros_pasos':
      return <Footprints {...props} />;
    case 'titan_neon':
      return <Crown {...props} />;
    case 'velocista':
      return <Zap {...props} />;
    case 'cazador':
      return <Crosshair {...props} />;
    case 'coleccionista':
      return <Sparkles {...props} />;
  }
}

function PlayerStatusCard({
  player,
  label,
  serverTime,
}: {
  player: Player;
  label?: string;
  serverTime: number;
}) {
  const score = Math.floor(player.score);
  const reserve = Math.max(0, player.score - MIN_BOOST_LENGTH);
  const percent = Math.min(100, Math.round((reserve / 25) * 100));
  const canBoost = player.score > MIN_BOOST_LENGTH;
  const invulnSec = Math.max(0, Math.ceil(((player.invulnerableUntil || 0) - serverTime) / 1000));

  return (
    <div className="bg-[#090b10]/85 border border-white/15 rounded-xl px-3.5 py-2.5 w-52 sm:w-56 shadow-lg">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: player.color, boxShadow: `0 0 8px ${player.color}` }}
          />
          <span className="text-xs font-semibold text-white truncate">
            {label ? `${label}: ${player.name}` : player.name}
          </span>
        </div>
        <span className="font-mono tabular-nums text-base font-bold text-white shrink-0">
          {score}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
        <span className="flex items-center gap-1 text-white/70 font-medium">
          <Zap size={11} style={{ color: canBoost ? player.color : '#6b7280' }} />
          Boost
        </span>
        {invulnSec > 0 ? (
          <span className="flex items-center gap-1 font-mono tabular-nums text-cyan-300 font-semibold">
            <Shield size={11} />
            Fase {invulnSec}s
          </span>
        ) : (
          <span className="font-mono tabular-nums text-white/65">
            {player.isBoosting ? 'Activo' : canBoost ? 'Listo' : 'Mínimo'}
          </span>
        )}
      </div>
      <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-100"
          style={{
            width: `${percent}%`,
            backgroundColor: canBoost ? player.color : '#4b5563',
            boxShadow: player.isBoosting ? `0 0 10px ${player.color}` : 'none',
          }}
        />
      </div>
    </div>
  );
}

function ColorSwatchPicker({
  selectedColor,
  onSelect,
  idPrefix,
}: {
  selectedColor: string;
  onSelect: (hex: string) => void;
  idPrefix: string;
}) {
  return (
    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
      {NEON_COLORS.map((option) => {
        const selected = selectedColor === option.hex;
        return (
          <button
            key={`${idPrefix}-${option.id}`}
            type="button"
            onClick={() => onSelect(option.hex)}
            aria-label={option.name}
            title={option.name}
            className={`h-8 sm:h-9 rounded-lg flex items-center justify-center transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-white ${
              selected
                ? 'scale-105 ring-2 ring-white ring-offset-2 ring-offset-[#0c0f17]'
                : 'opacity-80 hover:opacity-100 hover:scale-105'
            }`}
            style={{
              backgroundColor: option.hex,
              boxShadow: selected ? `0 0 14px ${option.hex}` : 'none',
            }}
          >
            {selected && <Check size={14} className="text-black stroke-[3]" />}
          </button>
        );
      })}
    </div>
  );
}

function SkinPatternDots({
  skinId,
  baseColor,
  count = 5,
}: {
  skinId: SkinId;
  baseColor: string;
  count?: number;
}) {
  return (
    <div className="flex items-center gap-1">
      {Array.from({ length: count }).map((_, idx) => {
        const c = getSegmentCssColor(skinId, baseColor, idx, count, 0.4);
        const sizeClass = idx === 0 ? 'w-3 h-3' : idx < 3 ? 'w-2.5 h-2.5' : 'w-2 h-2';
        return (
          <span
            key={idx}
            className={`${sizeClass} rounded-full`}
            style={{
              backgroundColor: c,
              boxShadow: idx === 0 ? `0 0 8px ${c}` : 'none',
            }}
          />
        );
      })}
    </div>
  );
}

function SkinSelector({
  selectedSkin,
  baseColor,
  totalOrbs,
  unlockedSkins,
  onSelect,
  idPrefix,
}: {
  selectedSkin: SkinId;
  baseColor: string;
  totalOrbs: number;
  unlockedSkins: Partial<Record<SkinId, number>>;
  onSelect: (skin: SkinId) => void;
  idPrefix: string;
}) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {SKINS.map((skin) => {
        const isUnlocked = Boolean(unlockedSkins[skin.id]) || totalOrbs >= skin.requiredOrbs;
        const isSelected = selectedSkin === skin.id;

        return (
          <button
            key={`${idPrefix}-${skin.id}`}
            type="button"
            disabled={!isUnlocked}
            onClick={() => isUnlocked && onSelect(skin.id)}
            title={
              isUnlocked
                ? `${skin.name}: ${skin.description}`
                : `${skin.name} · Requiere ${skin.requiredOrbs} orbes`
            }
            className={`px-2 py-2 rounded-lg border text-left transition-all flex flex-col gap-1.5 ${
              isSelected
                ? 'bg-white/12 border-white/60 text-white shadow-sm cursor-pointer'
                : isUnlocked
                  ? 'bg-black/45 border-white/12 text-white/80 hover:border-white/30 cursor-pointer'
                  : 'bg-black/30 border-white/8 text-white/40 cursor-not-allowed'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold truncate">{skin.name}</span>
              {!isUnlocked && <Lock size={10} className="shrink-0 text-white/40" />}
            </div>

            {isUnlocked ? (
              <SkinPatternDots skinId={skin.id} baseColor={baseColor} count={5} />
            ) : (
              <span className="font-mono tabular-nums text-[10px] text-white/45">
                {skin.requiredOrbs} orbes
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function UI() {
  const {
    gameState,
    playerId,
    gameMode,
    hasJoined1P,
    profile,
    activeBadgeToast,
    activeSkinToast,
    crashNotice,
    isMuted,
    local2PStatus,
    local2PSessionOrbs,
    setGameMode,
    setPlayerName,
    setPlayerColor,
    setPlayerSkin,
    setP2Name,
    setP2Color,
    setP2Skin,
    toggleMute,
    joinGame,
    startLocal2P,
    returnToMenu,
    dismissBadgeToast,
    dismissSkinToast,
  } = useGameStore();

  const [badgesOpen, setBadgesOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && badgesOpen) {
        setBadgesOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [badgesOpen]);

  const player1P = playerId && gameState ? gameState.players[playerId] : null;
  const localP1 = gameMode === '2p' && gameState ? gameState.players['local-p1'] : null;
  const localP2 = gameMode === '2p' && gameState ? gameState.players['local-p2'] : null;

  const isPlaying = gameMode === '2p' ? local2PStatus === 'playing' : hasJoined1P;
  const showMenu = !isPlaying;
  const serverTime = gameState?.serverTime ?? Date.now();

  const unlockedBadgeCount = Object.keys(profile.unlockedBadges).length;
  const unlockedSkinCount = SKINS.filter(
    (s) => Boolean(profile.unlockedSkins[s.id]) || profile.totalOrbs >= s.requiredOrbs
  ).length;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (gameMode === '2p') {
      startLocal2P();
    } else {
      joinGame(profile.name, profile.color, profile.skin);
    }
  };

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-4 select-none">
      {/* Top-Center Notifications: Badge Unlocks + Skin Unlocks + Respawn Notice */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 pointer-events-none">
        <AnimatePresence>
          {activeBadgeToast && (
            <motion.div
              key={`badge-${activeBadgeToast.id}`}
              initial={{ opacity: 0, y: -20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96 }}
              transition={{ duration: 0.22 }}
              onClick={dismissBadgeToast}
              className="pointer-events-auto cursor-pointer bg-[#0c0f17]/95 border border-white/20 rounded-xl px-4 py-3 shadow-2xl flex items-center gap-3 min-w-[270px] max-w-sm"
              style={{ boxShadow: `0 0 28px ${activeBadgeToast.accent}33` }}
            >
              <div
                className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: `${activeBadgeToast.accent}22`,
                  border: `1px solid ${activeBadgeToast.accent}66`,
                }}
              >
                <BadgeIcon id={activeBadgeToast.id} size={20} color={activeBadgeToast.accent} />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-white/65">
                  Insignia desbloqueada
                </div>
                <div className="font-display text-sm font-bold text-white truncate">
                  {activeBadgeToast.title}
                </div>
                <div className="text-xs text-white/70 truncate">
                  {activeBadgeToast.description}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {activeSkinToast && (
            <motion.div
              key={`skin-${activeSkinToast.id}`}
              initial={{ opacity: 0, y: -20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96 }}
              transition={{ duration: 0.22 }}
              onClick={dismissSkinToast}
              className="pointer-events-auto cursor-pointer bg-[#0c0f17]/95 border border-white/20 rounded-xl px-4 py-3 shadow-2xl flex items-center gap-3 min-w-[270px] max-w-sm"
              style={{ boxShadow: `0 0 28px ${profile.color}33` }}
            >
              <div
                className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-white/8 border border-white/15"
              >
                <Palette size={19} style={{ color: profile.color }} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-white/65">
                  Nueva skin desbloqueada
                </div>
                <div className="font-display text-sm font-bold text-white truncate">
                  {activeSkinToast.name}
                </div>
                <div className="mt-1">
                  <SkinPatternDots skinId={activeSkinToast.id} baseColor={profile.color} count={6} />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {crashNotice && isPlaying && (
            <motion.div
              key={crashNotice}
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.16 }}
              className="bg-[#0c0f17]/92 border border-red-400/35 rounded-xl px-3.5 py-2 text-xs font-medium text-white shadow-xl whitespace-nowrap"
            >
              {crashNotice}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Top HUD Row */}
      <div className="flex justify-between items-start gap-4">
        <div className="flex flex-col gap-2.5 pointer-events-auto z-10">
          <div className="flex items-center gap-2">
            <h1
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white whitespace-nowrap"
              style={{ textShadow: `0 0 18px ${profile.color}55` }}
            >
              NEON SNAKE 2
            </h1>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Activar sonido' : 'Silenciar sonido'}
              title={isMuted ? 'Activar sonido' : 'Silenciar sonido'}
              className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#090b10]/85 border border-white/15 text-white/80 hover:text-white hover:border-white/30 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              {isMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            {isPlaying && (
              <button
                type="button"
                onClick={returnToMenu}
                aria-label="Volver al menú"
                className="h-9 px-3 flex items-center gap-1.5 rounded-lg bg-[#090b10]/85 border border-white/15 text-xs font-semibold text-white/80 hover:text-white hover:border-white/30 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                <Home size={14} />
                <span className="hidden sm:inline">Menú</span>
              </button>
            )}
          </div>

          {isPlaying && gameMode === '1p' && player1P && (
            <PlayerStatusCard player={player1P} serverTime={serverTime} />
          )}

          {isPlaying && gameMode === '2p' && localP1 && localP2 && (
            <div className="flex flex-col sm:flex-row gap-2">
              <PlayerStatusCard player={localP1} label="J1" serverTime={serverTime} />
              <PlayerStatusCard player={localP2} label="J2" serverTime={serverTime} />
            </div>
          )}
        </div>

        {/* Top-Center: Clean Controls Hint */}
        {isPlaying && !activeBadgeToast && !activeSkinToast && !crashNotice && gameMode === '1p' && (
          <div className="hidden md:flex items-center gap-4 bg-[#090b10]/80 border border-white/12 rounded-xl px-3.5 py-2 text-xs text-white/75">
            <div className="flex items-center gap-1.5">
              <kbd className="font-mono text-[11px] bg-white/10 border border-white/15 px-1.5 py-0.5 rounded text-white">A</kbd>
              <kbd className="font-mono text-[11px] bg-white/10 border border-white/15 px-1.5 py-0.5 rounded text-white">D</kbd>
              <span className="text-white/65">Girar</span>
            </div>
            <span className="text-white/25" aria-hidden="true">·</span>
            <div className="flex items-center gap-1.5">
              <kbd className="font-mono text-[11px] bg-white/10 border border-white/15 px-1.5 py-0.5 rounded text-white">ESPACIO</kbd>
              <span className="text-white/65">Boost (suelta orbes)</span>
            </div>
          </div>
        )}

        {isPlaying && !activeBadgeToast && !activeSkinToast && !crashNotice && gameMode === '2p' && (
          <div className="hidden lg:flex items-center gap-4 bg-[#090b10]/80 border border-white/12 rounded-xl px-3.5 py-2 text-xs text-white/75">
            <span className="text-white/85 font-medium">J1: A/D · W/Espacio</span>
            <span className="text-white/25" aria-hidden="true">·</span>
            <span className="text-white/85 font-medium">J2: ←/→ · ↑/Shift Der.</span>
          </div>
        )}

        {/* Top-Right: Real-Time Leaderboard (1P) or Arena 2J Session Board (2P) */}
        {gameMode === '2p' ? (
          <div className="pointer-events-auto z-10 w-56 sm:w-64 bg-[#090b10]/85 border border-white/15 rounded-xl p-3.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-white/10">
              <div className="flex items-center gap-2 text-white font-display font-semibold text-sm">
                <Users size={15} className="text-cyan-400 shrink-0" />
                <span>Arena 2 Jugadores</span>
              </div>
              <span className="font-mono tabular-nums text-[11px] text-white/55">
                Local
              </span>
            </div>
            <div className="flex flex-col gap-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-white/65">Longitud J1 / J2</span>
                <span className="font-mono tabular-nums font-bold text-white">
                  {localP1 ? Math.floor(localP1.score) : 0} / {localP2 ? Math.floor(localP2.score) : 0}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-white/65">Orbes de la sesión</span>
                <span className="font-mono tabular-nums font-semibold text-white/90">
                  {local2PSessionOrbs}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-white/65">Récord personal</span>
                <span className="font-mono tabular-nums font-semibold text-amber-300">
                  {profile.maxLength}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="pointer-events-auto z-10 w-56 sm:w-64 bg-[#090b10]/85 border border-white/15 rounded-xl p-3.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-white/10">
              <div className="flex items-center gap-2 text-white font-display font-semibold text-sm">
                <Trophy size={15} className="text-amber-400 shrink-0" />
                <span>Clasificación</span>
              </div>
              <span className="font-mono tabular-nums text-[11px] text-white/55">
                {gameState ? `${gameState.aliveCount} activos` : 'Conectando'}
              </span>
            </div>

            {gameState && gameState.leaderboard.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                {gameState.leaderboard.map((entry, i) => {
                  const isSelf = entry.id === playerId;
                  return (
                    <div
                      key={entry.id}
                      className={`flex justify-between items-center text-xs px-2 py-1 rounded-md ${
                        isSelf ? 'bg-white/10 border border-white/15' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-white/45 w-4 shrink-0">
                          {i + 1}.
                        </span>
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: entry.color, boxShadow: `0 0 6px ${entry.color}` }}
                        />
                        <span className="font-medium text-white truncate max-w-[115px]">
                          {entry.name}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] text-white/65 shrink-0">(Tú)</span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-white/90 pl-2">
                        {entry.score}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-white/45 py-1">Esperando jugadores en la arena</p>
            )}
          </div>
        )}
      </div>

      {/* Bottom HUD Row: Touch Controls (mobile 1P) & Minimap (bottom-right) */}
      <div className="flex items-end justify-between gap-4">
        {isPlaying && gameMode === '1p' ? (
          <div className="flex sm:hidden items-center gap-2 pointer-events-auto z-10">
            <button
              type="button"
              onPointerDown={() => { touchControlsRef.left = true; }}
              onPointerUp={() => { touchControlsRef.left = false; }}
              onPointerLeave={() => { touchControlsRef.left = false; }}
              onPointerCancel={() => { touchControlsRef.left = false; }}
              className="w-12 h-12 rounded-xl bg-[#090b10]/85 border border-white/20 text-white font-bold active:bg-white/20"
              aria-label="Girar izquierda"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={() => { touchControlsRef.right = true; }}
              onPointerUp={() => { touchControlsRef.right = false; }}
              onPointerLeave={() => { touchControlsRef.right = false; }}
              onPointerCancel={() => { touchControlsRef.right = false; }}
              className="w-12 h-12 rounded-xl bg-[#090b10]/85 border border-white/20 text-white font-bold active:bg-white/20"
              aria-label="Girar derecha"
            >
              ▶
            </button>
            <button
              type="button"
              onPointerDown={() => { touchControlsRef.boost = true; }}
              onPointerUp={() => { touchControlsRef.boost = false; }}
              onPointerLeave={() => { touchControlsRef.boost = false; }}
              onPointerCancel={() => { touchControlsRef.boost = false; }}
              className="h-12 px-4 rounded-xl bg-[#090b10]/85 border border-white/20 text-white text-xs font-semibold active:bg-white/20"
            >
              Boost
            </button>
          </div>
        ) : (
          <div />
        )}

        <div className="z-10">
          <Minimap />
        </div>
      </div>

      {/* Initial Start Menu */}
      <AnimatePresence>
        {showMenu && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 z-20 flex items-center justify-center pointer-events-auto bg-black/65 p-4 overflow-y-auto"
          >
            <motion.form
              onSubmit={handleSubmit}
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18 }}
              className={`bg-[#0c0f17]/95 border border-white/15 rounded-2xl shadow-2xl w-full p-5 sm:p-6 flex flex-col gap-4 my-auto ${
                gameMode === '2p' ? 'max-w-3xl' : 'max-w-md'
              }`}
            >
              {/* Header + Profile Summary + Badges Button */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2.5 text-xs text-white/70 font-mono tabular-nums">
                  <span>Récord: <strong className="text-white">{profile.maxLength}</strong></span>
                  <span className="text-white/25" aria-hidden="true">·</span>
                  <span>Orbes: <strong className="text-white">{profile.totalOrbs}</strong></span>
                  <span className="text-white/25" aria-hidden="true">·</span>
                  <span>Skins: <strong className="text-white">{unlockedSkinCount}/{SKINS.length}</strong></span>
                </div>

                <button
                  type="button"
                  onClick={() => setBadgesOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/15 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-400"
                >
                  <Award size={14} className="text-amber-400" />
                  <span>Insignias ({unlockedBadgeCount}/{BADGES.length})</span>
                </button>
              </div>

              <div className="text-center">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {gameMode === '2p' ? 'Arena Local 2 Jugadores' : 'Entrar a la arena'}
                </h2>
                <p className="text-xs sm:text-sm text-white/60 mt-0.5">
                  {gameMode === '2p'
                    ? 'Personalicen su color, patrón neón y jueguen sin interrupciones.'
                    : 'Elige tu nombre, color neón y skin desbloqueada por orbes.'}
                </p>
              </div>

              {/* Mode Selector: 1 Jugador / 2 Jugadores */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/50 border border-white/10">
                <button
                  type="button"
                  onClick={() => setGameMode('1p')}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    gameMode === '1p'
                      ? 'bg-white text-black shadow-sm'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <User size={15} />
                  <span>1 Jugador</span>
                </button>
                <button
                  type="button"
                  onClick={() => setGameMode('2p')}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    gameMode === '2p'
                      ? 'bg-white text-black shadow-sm'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <Users size={15} />
                  <span>2 Jugadores</span>
                </button>
              </div>

              {/* Player Configuration Forms */}
              {gameMode === '1p' ? (
                <div className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="player-name" className="text-xs font-semibold text-white/80">
                      Nombre de tu serpiente
                    </label>
                    <input
                      id="player-name"
                      type="text"
                      maxLength={18}
                      value={profile.name}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Ej. CyberViper"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-white placeholder:text-white/35 text-sm font-medium focus:outline-none focus:border-white/50 transition-colors"
                      style={{ boxShadow: `0 0 0 1px ${profile.color}33` }}
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white/80">Color neón base</span>
                      <span className="text-white/60">
                        {NEON_COLORS.find((c) => c.hex === profile.color)?.name || 'Personalizado'}
                      </span>
                    </div>
                    <ColorSwatchPicker
                      selectedColor={profile.color}
                      onSelect={setPlayerColor}
                      idPrefix="p1-solo"
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white/80">Skin (patrón / degradado)</span>
                      <span className="text-white/60">
                        {SKINS.find((s) => s.id === profile.skin)?.name || 'Clásico'}
                      </span>
                    </div>
                    <SkinSelector
                      selectedSkin={profile.skin}
                      baseColor={profile.color}
                      totalOrbs={profile.totalOrbs}
                      unlockedSkins={profile.unlockedSkins}
                      onSelect={setPlayerSkin}
                      idPrefix="p1-solo-skin"
                    />
                  </div>

                  {/* Live Combined Snake Preview */}
                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-black/45 border border-white/10">
                    <SkinPatternDots skinId={profile.skin} baseColor={profile.color} count={7} />
                    <span className="text-xs font-medium text-white/85 truncate max-w-[160px]">
                      {profile.name.trim() || 'Snake'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {/* Player 1 Column */}
                  <div className="flex flex-col gap-2.5 p-3.5 rounded-xl bg-black/35 border border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-white">Jugador 1</span>
                      <span className="font-mono text-[11px] text-white/60">A/D · W/Espacio</span>
                    </div>
                    <input
                      type="text"
                      maxLength={18}
                      value={profile.name}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Nombre Jugador 1"
                      aria-label="Nombre Jugador 1"
                      className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white placeholder:text-white/35 text-sm font-medium focus:outline-none focus:border-white/50"
                      style={{ boxShadow: `0 0 0 1px ${profile.color}33` }}
                    />
                    <ColorSwatchPicker
                      selectedColor={profile.color}
                      onSelect={setPlayerColor}
                      idPrefix="p1-duo"
                    />
                    <SkinSelector
                      selectedSkin={profile.skin}
                      baseColor={profile.color}
                      totalOrbs={profile.totalOrbs}
                      unlockedSkins={profile.unlockedSkins}
                      onSelect={setPlayerSkin}
                      idPrefix="p1-duo-skin"
                    />
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-black/45 border border-white/8">
                      <SkinPatternDots skinId={profile.skin} baseColor={profile.color} count={6} />
                      <span className="text-xs text-white/80 truncate max-w-[110px]">
                        {profile.name.trim() || 'Jugador 1'}
                      </span>
                    </div>
                  </div>

                  {/* Player 2 Column */}
                  <div className="flex flex-col gap-2.5 p-3.5 rounded-xl bg-black/35 border border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-white">Jugador 2</span>
                      <span className="font-mono text-[11px] text-white/60">←/→ · ↑/Shift Der.</span>
                    </div>
                    <input
                      type="text"
                      maxLength={18}
                      value={profile.p2Name}
                      onChange={(e) => setP2Name(e.target.value)}
                      placeholder="Nombre Jugador 2"
                      aria-label="Nombre Jugador 2"
                      className="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white placeholder:text-white/35 text-sm font-medium focus:outline-none focus:border-white/50"
                      style={{ boxShadow: `0 0 0 1px ${profile.p2Color}33` }}
                    />
                    <ColorSwatchPicker
                      selectedColor={profile.p2Color}
                      onSelect={setP2Color}
                      idPrefix="p2-duo"
                    />
                    <SkinSelector
                      selectedSkin={profile.p2Skin}
                      baseColor={profile.p2Color}
                      totalOrbs={profile.totalOrbs}
                      unlockedSkins={profile.unlockedSkins}
                      onSelect={setP2Skin}
                      idPrefix="p2-duo-skin"
                    />
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-black/45 border border-white/8">
                      <SkinPatternDots skinId={profile.p2Skin} baseColor={profile.p2Color} count={6} />
                      <span className="text-xs text-white/80 truncate max-w-[110px]">
                        {profile.p2Name.trim() || 'Jugador 2'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Primary CTA */}
              <button
                type="submit"
                className="w-full py-3.5 px-6 rounded-xl font-display font-bold text-base text-black transition-transform active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-white mt-0.5"
                style={{
                  backgroundColor: profile.color,
                  boxShadow: `0 0 24px ${profile.color}66`,
                }}
              >
                {gameMode === '2p' ? 'Jugar 2 Jugadores' : 'Jugar'}
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Badges / Achievements Modal */}
      <AnimatePresence>
        {badgesOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 z-30 flex items-center justify-center pointer-events-auto bg-black/75 p-4"
            onClick={() => setBadgesOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#0c0f17] border border-white/15 rounded-2xl shadow-2xl max-w-lg w-full p-6 flex flex-col gap-5 max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-3.5">
                <div className="flex items-center gap-2.5">
                  <Award size={20} className="text-amber-400" />
                  <div>
                    <h2 className="font-display text-xl font-bold text-white">Insignias</h2>
                    <p className="text-xs text-white/60">
                      {unlockedBadgeCount} de {BADGES.length} desbloqueadas · Guardado automático
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setBadgesOpen(false)}
                  aria-label="Cerrar panel de insignias"
                  className="w-9 h-9 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 flex items-center justify-center text-white/75 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center bg-black/40 border border-white/10 rounded-xl p-3">
                <div>
                  <div className="text-[11px] text-white/55">Récord</div>
                  <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                    {profile.maxLength}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-white/55">Orbes</div>
                  <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                    {profile.totalOrbs}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-white/55">Boost</div>
                  <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                    {Math.floor(profile.totalBoostSeconds)}s
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-white/55">Elim.</div>
                  <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                    {profile.totalKills}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                {BADGES.map((badge) => {
                  const unlockedAt = profile.unlockedBadges[badge.id];
                  const isUnlocked = Boolean(unlockedAt);
                  const currentVal = Math.floor(profile[badge.metric]);
                  const clamped = Math.min(badge.target, currentVal);
                  const pct = Math.min(100, Math.round((clamped / badge.target) * 100));

                  return (
                    <div
                      key={badge.id}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        isUnlocked
                          ? 'bg-white/6 border-white/20'
                          : 'bg-black/35 border-white/10 opacity-85'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: isUnlocked ? `${badge.accent}22` : 'rgba(255,255,255,0.05)',
                            border: `1px solid ${isUnlocked ? `${badge.accent}66` : 'rgba(255,255,255,0.1)'}`,
                          }}
                        >
                          <BadgeIcon
                            id={badge.id}
                            size={18}
                            color={isUnlocked ? badge.accent : '#6b7280'}
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-sm font-bold text-white">
                              {badge.title}
                            </span>
                            {isUnlocked ? (
                              <span
                                className="text-[11px] font-semibold flex items-center gap-1 shrink-0"
                                style={{ color: badge.accent }}
                              >
                                <Check size={12} />
                                Desbloqueada
                              </span>
                            ) : (
                              <span className="text-[11px] text-white/45 flex items-center gap-1 shrink-0">
                                <Lock size={11} />
                                Bloqueada
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-white/65 mt-0.5">{badge.description}</p>

                          <div className="mt-2 flex items-center gap-2.5">
                            <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: isUnlocked ? badge.accent : '#9ca3af',
                                }}
                              />
                            </div>
                            <span className="font-mono tabular-nums text-[11px] text-white/70 shrink-0">
                              {clamped}/{badge.target} {badge.unit}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
