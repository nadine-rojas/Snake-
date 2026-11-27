/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { globalGameState, useGameStore } from '../store/gameStore';
import { WORLD_SIZE } from '../shared/types';

export function Minimap() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playerId = useGameStore((s) => s.playerId);
  const gameMode = useGameStore((s) => s.gameMode);
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let rafId = 0;
    let lastCoordsUpdate = 0;

    const render = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssSize = canvas.clientWidth || 152;
        const targetSize = Math.round(cssSize * dpr);
        if (canvas.width !== targetSize || canvas.height !== targetSize) {
          canvas.width = targetSize;
          canvas.height = targetSize;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          const halfWorld = WORLD_SIZE / 2;
          const toMapX = (wx: number) => ((wx + halfWorld) / WORLD_SIZE) * w;
          const toMapY = (wy: number) => ((halfWorld - wy) / WORLD_SIZE) * h;

          ctx.clearRect(0, 0, w, h);

          ctx.fillStyle = 'rgba(7, 9, 14, 0.92)';
          ctx.fillRect(0, 0, w, h);

          ctx.strokeStyle = 'rgba(59, 130, 246, 0.14)';
          ctx.lineWidth = Math.max(1, dpr * 0.75);
          const step = w / 4;
          ctx.beginPath();
          for (let i = 1; i < 4; i++) {
            const p = i * step;
            ctx.moveTo(p, 0);
            ctx.lineTo(p, h);
            ctx.moveTo(0, p);
            ctx.lineTo(w, p);
          }
          ctx.stroke();

          ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
          ctx.lineWidth = Math.max(1.5, dpr);
          ctx.strokeRect(1, 1, w - 2, h - 2);

          const gs = globalGameState.current;
          if (gs) {
            const orbRadius = Math.max(1, dpr * 0.9);
            for (const orbId in gs.orbs) {
              const orb = gs.orbs[orbId];
              ctx.fillStyle = orb.color;
              ctx.globalAlpha = 0.55;
              ctx.fillRect(toMapX(orb.x) - orbRadius * 0.5, toMapY(orb.y) - orbRadius * 0.5, orbRadius, orbRadius);
            }
            ctx.globalAlpha = 1;

            const isLocalHighlight = (id: string) =>
              gameMode === '2p' ? id === 'local-p1' || id === 'local-p2' : id === playerId;

            // Draw non-highlighted snakes first
            for (const id in gs.players) {
              const p = gs.players[id];
              if (p.state !== 'alive' || p.segments.length === 0 || isLocalHighlight(id)) continue;

              ctx.strokeStyle = p.color;
              ctx.globalAlpha = 0.5;
              ctx.lineWidth = Math.max(1.5, dpr * 1.2);
              ctx.beginPath();
              const stride = Math.max(1, Math.floor(p.segments.length / 24));
              for (let i = 0; i < p.segments.length; i += stride) {
                const seg = p.segments[i];
                const mx = toMapX(seg.x);
                const my = toMapY(seg.y);
                if (i === 0) ctx.moveTo(mx, my);
                else ctx.lineTo(mx, my);
              }
              ctx.stroke();

              const head = p.segments[0];
              ctx.globalAlpha = 0.95;
              ctx.fillStyle = p.color;
              ctx.beginPath();
              ctx.arc(toMapX(head.x), toMapY(head.y), Math.max(2.2, dpr * 2), 0, Math.PI * 2);
              ctx.fill();
            }

            // Draw local player(s) on top
            const drawLocalPlayer = (id: string) => {
              const me = gs.players[id];
              if (!me || me.state !== 'alive' || me.segments.length === 0) return;

              const head = me.segments[0];
              const hx = toMapX(head.x);
              const hy = toMapY(head.y);

              ctx.globalAlpha = 0.78;
              ctx.strokeStyle = me.color;
              ctx.lineWidth = Math.max(2, dpr * 1.6);
              ctx.beginPath();
              const stride = Math.max(1, Math.floor(me.segments.length / 30));
              for (let i = 0; i < me.segments.length; i += stride) {
                const seg = me.segments[i];
                const mx = toMapX(seg.x);
                const my = toMapY(seg.y);
                if (i === 0) ctx.moveTo(mx, my);
                else ctx.lineTo(mx, my);
              }
              ctx.stroke();

              ctx.globalAlpha = 1;
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = Math.max(1.2, dpr * 1.1);
              ctx.beginPath();
              ctx.arc(hx, hy, Math.max(4, dpr * 3.8), 0, Math.PI * 2);
              ctx.stroke();

              const dirX = Math.cos(me.currentAngle);
              const dirY = -Math.sin(me.currentAngle);
              const arrowLen = Math.max(6, dpr * 5.2);
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.moveTo(hx + dirX * arrowLen, hy + dirY * arrowLen);
              ctx.lineTo(hx - dirY * (arrowLen * 0.45), hy + dirX * (arrowLen * 0.45));
              ctx.lineTo(hx + dirY * (arrowLen * 0.45), hy - dirX * (arrowLen * 0.45));
              ctx.closePath();
              ctx.fill();
            };

            if (gameMode === '2p') {
              drawLocalPlayer('local-p1');
              drawLocalPlayer('local-p2');
              const now = performance.now();
              if (now - lastCoordsUpdate > 300) {
                setCoords(null);
                lastCoordsUpdate = now;
              }
            } else if (playerId && gs.players[playerId]?.state === 'alive' && gs.players[playerId].segments.length > 0) {
              drawLocalPlayer(playerId);
              const head = gs.players[playerId].segments[0];
              const now = performance.now();
              if (now - lastCoordsUpdate > 150) {
                setCoords({ x: Math.round(head.x), y: Math.round(head.y) });
                lastCoordsUpdate = now;
              }
            } else {
              const now = performance.now();
              if (now - lastCoordsUpdate > 300) {
                setCoords(null);
                lastCoordsUpdate = now;
              }
            }
          }
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [playerId, gameMode]);

  return (
    <div className="pointer-events-none select-none bg-[#090b10]/85 border border-white/15 rounded-xl p-2 shadow-2xl">
      <div className="flex items-center justify-between gap-3 px-0.5 pb-1.5 text-[11px] font-medium text-white/70">
        <span className="font-display tracking-wide text-white/90">Radar</span>
        <span className="font-mono tabular-nums text-[10px] text-white/55">
          {gameMode === '2p'
            ? '2J Local'
            : coords
              ? `${coords.x}, ${coords.y}`
              : `${WORLD_SIZE}×${WORLD_SIZE}`}
        </span>
      </div>
      <canvas
        ref={canvasRef}
        className="w-32 h-32 sm:w-40 sm:h-40 rounded-lg block border border-white/10"
      />
    </div>
  );
}
