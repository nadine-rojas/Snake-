/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FormEvent } from 'react';
import { useGameStore } from '../store/gameStore';
import { motion, AnimatePresence } from 'framer-motion';
import { Trophy, Volume2, VolumeX, Zap, Check } from 'lucide-react';
import { MIN_BOOST_LENGTH, NEON_COLORS } from '../shared/types';
import { Minimap } from './Minimap';
import { touchControlsRef } from './GameScene';

export function UI() {
  const {
    gameState,
    playerId,
    playerName,
    playerColor,
    isMuted,
    deathReason,
    setPlayerName,
    setPlayerColor,
    toggleMute,
    joinGame,
  } = useGameStore();

  const player = playerId && gameState ? gameState.players[playerId] : null;
  const isAlive = player?.state === 'alive';
  const isDead = player?.state === 'dead';
  const showMenu = !player || isDead;

  const currentScore = player ? Math.floor(player.score) : 0;
  const boostReserve = player ? Math.max(0, player.score - MIN_BOOST_LENGTH) : 0;
  const boostPercent = Math.min(100, Math.round((boostReserve / 25) * 100));
  const canBoost = player ? player.score > MIN_BOOST_LENGTH : false;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    joinGame(playerName, playerColor);
  };

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-4 select-none">
      {/* Top HUD Row */}
      <div className="flex justify-between items-start gap-4">
        {/* Top-Left: Title, Audio Toggle, & Live Player Energy/Length */}
        <div className="flex flex-col gap-2.5 pointer-events-auto z-10">
          <div className="flex items-center gap-3">
            <h1
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white whitespace-nowrap"
              style={{ textShadow: `0 0 18px ${player?.color || playerColor}55` }}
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
          </div>

          {isAlive && player && (
            <div className="bg-[#090b10]/85 border border-white/15 rounded-xl px-3.5 py-2.5 w-56 shadow-lg">
              <div className="flex items-baseline justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-white/65">Longitud</span>
                <span className="font-mono tabular-nums text-lg font-bold text-white">
                  {currentScore}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                <span className="flex items-center gap-1 text-white/75 font-medium">
                  <Zap size={12} style={{ color: canBoost ? player.color : '#6b7280' }} />
                  Energía Boost
                </span>
                <span className="font-mono tabular-nums text-white/70">
                  {player.isBoosting ? 'Activo' : canBoost ? 'Listo' : 'Mínimo'}
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-100"
                  style={{
                    width: `${boostPercent}%`,
                    backgroundColor: canBoost ? player.color : '#4b5563',
                    boxShadow: player.isBoosting ? `0 0 10px ${player.color}` : 'none',
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Top-Center: Clean Controls Hint */}
        {isAlive && (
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

        {/* Top-Right: Real-Time Leaderboard */}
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
      </div>

      {/* Bottom HUD Row: Touch Controls (mobile) & Minimap (bottom-right) */}
      <div className="flex items-end justify-between gap-4">
        {/* Touch Controls for mobile devices */}
        {isAlive ? (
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

        {/* Bottom-Right: Real-time Minimap */}
        <div className="z-10">
          <Minimap />
        </div>
      </div>

      {/* Start Menu & Respawn Screen */}
      <AnimatePresence>
        {showMenu && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 z-20 flex items-center justify-center pointer-events-auto bg-black/65 p-4"
          >
            <motion.form
              onSubmit={handleSubmit}
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18 }}
              className="bg-[#0c0f17]/95 border border-white/15 rounded-2xl shadow-2xl max-w-md w-full p-6 sm:p-7 flex flex-col gap-5"
            >
              {isDead ? (
                <div className="text-center border-b border-white/10 pb-4">
                  <h2 className="font-display text-3xl font-bold text-red-400 tracking-tight mb-1">
                    Has chocado
                  </h2>
                  <p className="text-sm text-white/75">
                    {deathReason || player?.deathReason || 'Colisión en la arena'}
                  </p>
                  <div className="mt-2 font-mono tabular-nums text-sm text-white/90">
                    Longitud final: <span className="font-bold">{currentScore}</span>
                  </div>
                </div>
              ) : (
                <div className="text-center border-b border-white/10 pb-4">
                  <h2 className="font-display text-3xl font-bold text-white tracking-tight mb-1">
                    Entrar a la arena
                  </h2>
                  <p className="text-sm text-white/65">
                    Elige tu nombre, color neón y domina la red.
                  </p>
                </div>
              )}

              {/* Name Input */}
              <div className="flex flex-col gap-2">
                <label htmlFor="player-name" className="text-xs font-semibold text-white/80">
                  Nombre de tu serpiente
                </label>
                <input
                  id="player-name"
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Ej. CyberViper"
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-white placeholder:text-white/35 text-sm font-medium focus:outline-none focus:border-white/50 transition-colors"
                  style={{
                    boxShadow: `0 0 0 1px ${playerColor}33`,
                  }}
                />
              </div>

              {/* Neon Color Picker */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white/80">Color neón</span>
                  <span className="text-white/60">
                    {NEON_COLORS.find((c) => c.hex === playerColor)?.name || 'Personalizado'}
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-2">
                  {NEON_COLORS.map((option) => {
                    const selected = playerColor === option.hex;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setPlayerColor(option.hex)}
                        aria-label={option.name}
                        title={option.name}
                        className={`h-10 rounded-xl flex items-center justify-center transition-transform cursor-pointer focus-visible:outline-2 focus-visible:outline-white ${
                          selected ? 'scale-105 ring-2 ring-white ring-offset-2 ring-offset-[#0c0f17]' : 'opacity-80 hover:opacity-100 hover:scale-105'
                        }`}
                        style={{
                          backgroundColor: option.hex,
                          boxShadow: selected ? `0 0 16px ${option.hex}` : 'none',
                        }}
                      >
                        {selected && <Check size={16} className="text-black stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>

                {/* Live Neon Snake Preview */}
                <div className="mt-1 flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-black/45 border border-white/10">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: playerColor, boxShadow: `0 0 12px ${playerColor}` }}
                    />
                    <span className="w-3 h-3 rounded-full opacity-90" style={{ backgroundColor: playerColor }} />
                    <span className="w-2.5 h-2.5 rounded-full opacity-75" style={{ backgroundColor: playerColor }} />
                    <span className="w-2 h-2 rounded-full opacity-60" style={{ backgroundColor: playerColor }} />
                  </div>
                  <span className="text-xs font-medium text-white/85 truncate max-w-[160px]">
                    {playerName.trim() || 'Snake'}
                  </span>
                </div>
              </div>

              {/* Controls Summary */}
              <div className="text-xs text-white/55 flex items-center justify-center gap-3">
                <span>A / D o Flechas: Girar</span>
                <span aria-hidden="true">·</span>
                <span>Espacio / W: Boost</span>
              </div>

              {/* Submit CTA */}
              <button
                type="submit"
                className="w-full py-3.5 px-6 rounded-xl font-display font-bold text-base text-black transition-transform active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
                style={{
                  backgroundColor: playerColor,
                  boxShadow: `0 0 24px ${playerColor}66`,
                }}
              >
                {isDead ? 'Volver a jugar' : 'Jugar'}
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
