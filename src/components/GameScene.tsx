/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore, globalGameState } from '../store/gameStore';
import {
  WORLD_SIZE,
  TURN_SPEED,
  BOOST_SPEED,
  BASE_SPEED,
  INITIAL_LENGTH,
  MIN_BOOST_LENGTH,
  BOOST_DRAIN_RATE,
  INVULNERABILITY_MS,
  SEGMENT_SPACING,
  MAX_ORBS,
  NEON_COLORS,
  GameState,
  Player,
  Orb,
  SkinId,
} from '../shared/types';
import { getSegmentRgb } from '../shared/skins';
import * as THREE from 'three';
import { Sphere, Grid } from '@react-three/drei';
import { soundEngine } from '../audio/soundEngine';

export const touchControlsRef = {
  left: false,
  right: false,
  boost: false,
};

const localCollectedOrbs = new Set<string>();
const RANDOM_ORB_COLORS = NEON_COLORS.map((c) => c.hex);
const _segRgb: [number, number, number] = [0, 0, 0];
const _segColor = new THREE.Color();

const applyHeadFresnelShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `
    #include <emissivemap_fragment>
    float fresnel = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 2.0);
    totalEmissiveRadiance += diffuseColor.rgb * (0.45 + fresnel * 3.0);
    `
  );
};

function Snake({
  playerId,
  color,
  skin,
  isLocal,
}: {
  playerId: string;
  color: string;
  skin: SkinId;
  isLocal: boolean;
}) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.Mesh>(null);
  const headMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const bodyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const currentPositions = useRef<{ x: number; y: number }[]>([]);
  const bodyEmissiveUniform = useMemo(() => ({ value: 0.45 }), []);

  // Ensure instanceColor buffer exists on mount before first WebGL program compile
  useLayoutEffect(() => {
    const mesh = bodyRef.current;
    if (mesh && !mesh.instanceColor) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(2000 * 3).fill(1), 3);
    }
  }, []);

  const applyBodyShader = useCallback(
    (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uEmissiveBoost = bodyEmissiveUniform;
      shader.fragmentShader =
        'uniform float uEmissiveBoost;\n' +
        shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `
          #include <emissivemap_fragment>
          float fresnel = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 2.0);
          totalEmissiveRadiance += diffuseColor.rgb * (uEmissiveBoost + fresnel * 1.6);
          `
        );
    },
    [bodyEmissiveUniform]
  );

  useFrame((state, delta) => {
    if (!bodyRef.current || !headRef.current) return;
    const gs = globalGameState.current;
    if (!gs) return;

    const player = gs.players[playerId];
    if (!player || player.segments.length === 0) {
      bodyRef.current.count = 0;
      headRef.current.visible = false;
      return;
    }

    const activeSkin: SkinId = player.skin || skin || 'classic';
    headRef.current.visible = true;
    const count = player.segments.length;
    bodyRef.current.count = Math.max(0, count - 1);

    while (currentPositions.current.length < count) {
      const idx = currentPositions.current.length;
      currentPositions.current.push({
        x: player.segments[idx]?.x || 0,
        y: player.segments[idx]?.y || 0,
      });
    }
    if (currentPositions.current.length > count) {
      currentPositions.current.length = count;
    }

    const elapsed = state.clock.elapsedTime;
    const serverNow = gs.serverTime ?? Date.now();
    const invulnRemaining = (player.invulnerableUntil || 0) - serverNow;
    const isInvulnerable = invulnRemaining > 0;

    const boostPulse = player.isBoosting ? 1 + Math.sin(elapsed * 22) * 0.08 : 1;

    if (headMatRef.current && bodyMatRef.current) {
      // Head color follows segment 0 of the active skin
      getSegmentRgb(activeSkin, color, 0, count, elapsed, _segRgb);
      headMatRef.current.color.setRGB(_segRgb[0], _segRgb[1], _segRgb[2]);
      headMatRef.current.emissive.setRGB(_segRgb[0], _segRgb[1], _segRgb[2]);

      if (isInvulnerable) {
        const freq = invulnRemaining < 2500 ? 24 : 11;
        const blink = 0.5 + 0.5 * Math.sin(elapsed * freq);
        headMatRef.current.transparent = true;
        headMatRef.current.opacity = 0.22 + blink * 0.74;
        bodyMatRef.current.transparent = true;
        bodyMatRef.current.opacity = 0.18 + blink * 0.68;
        headMatRef.current.emissiveIntensity = 0.25 + blink * 0.85;
        bodyEmissiveUniform.value = 0.2 + blink * 0.65;
      } else {
        if (headMatRef.current.transparent) {
          headMatRef.current.transparent = false;
          headMatRef.current.opacity = 1;
        }
        if (bodyMatRef.current.transparent) {
          bodyMatRef.current.transparent = false;
          bodyMatRef.current.opacity = 1;
        }
        const targetHeadEmissive = player.isBoosting ? 1.1 : 0.25;
        headMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
          headMatRef.current.emissiveIntensity,
          targetHeadEmissive,
          12,
          delta
        );
        bodyEmissiveUniform.value = THREE.MathUtils.damp(
          bodyEmissiveUniform.value,
          player.isBoosting ? 1.05 : 0.45,
          12,
          delta
        );
      }
    }

    for (let i = 0; i < count; i++) {
      const seg = player.segments[i];
      if (!seg) continue;
      const targetX = seg.x;
      const targetY = seg.y;

      const curr = currentPositions.current[i];
      if (isLocal) {
        curr.x = targetX;
        curr.y = targetY;
      } else {
        const dist = Math.abs(targetX - curr.x) + Math.abs(targetY - curr.y);
        if (dist > 10) {
          curr.x = targetX;
          curr.y = targetY;
        } else {
          const lerpFactor = Math.min(1, 16 * delta);
          curr.x += (targetX - curr.x) * lerpFactor;
          curr.y += (targetY - curr.y) * lerpFactor;
        }
      }

      if (i === 0) {
        headRef.current.position.set(curr.x, curr.y, 0.55);
        headRef.current.scale.setScalar(boostPulse);
      } else {
        const taper = i > count - 4 ? Math.max(0.55, (count - i) / 4) : 1;
        dummy.position.set(curr.x, curr.y, 0.5);
        dummy.scale.setScalar(taper * (player.isBoosting ? 1.04 : 1));
        dummy.updateMatrix();
        bodyRef.current.setMatrixAt(i - 1, dummy.matrix);

        getSegmentRgb(activeSkin, color, i, count, elapsed, _segRgb);
        _segColor.setRGB(_segRgb[0], _segRgb[1], _segRgb[2]);
        bodyRef.current.setColorAt(i - 1, _segColor);
      }
    }
    bodyRef.current.instanceMatrix.needsUpdate = true;
    if (bodyRef.current.instanceColor) {
      bodyRef.current.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group>
      <Sphere ref={headRef} castShadow receiveShadow args={[0.82, 18, 18]}>
        <meshStandardMaterial
          ref={headMatRef}
          color={color}
          emissive={color}
          emissiveIntensity={0.25}
          roughness={0.2}
          metalness={0.8}
          toneMapped={false}
          customProgramCacheKey={() => 'neon-snake-head'}
          onBeforeCompile={applyHeadFresnelShader}
        />
      </Sphere>
      <instancedMesh ref={bodyRef} args={[null as any, null as any, 2000]} castShadow receiveShadow frustumCulled={false}>
        <sphereGeometry args={[0.62, 16, 16]} />
        <meshStandardMaterial
          ref={bodyMatRef}
          color="#ffffff"
          roughness={0.22}
          metalness={0.78}
          toneMapped={false}
          customProgramCacheKey={() => 'neon-snake-body-instanced'}
          onBeforeCompile={applyBodyShader}
        />
      </instancedMesh>
    </group>
  );
}

const applyOrbShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `
    #include <emissivemap_fragment>
    totalEmissiveRadiance += diffuseColor.rgb * 2.5;
    `
  );
};

function Orbs() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorObj = useMemo(() => new THREE.Color(), []);

  useFrame((state) => {
    if (!meshRef.current) return;
    const gs = globalGameState.current;
    if (!gs) return;

    const elapsed = state.clock.elapsedTime;
    let i = 0;
    for (const orbId in gs.orbs) {
      if (i >= 1500) break;
      if (localCollectedOrbs.has(orbId)) continue;
      const orb = gs.orbs[orbId];
      const phase = (orb.x * 0.7 + orb.y * 1.1) % (Math.PI * 2);
      const pulse = 0.9 + Math.sin(elapsed * 4 + phase) * 0.14;
      const sizeScale = Math.min(1.4, 0.78 + orb.value * 0.22) * pulse;

      dummy.position.set(orb.x, orb.y, 0.48 + Math.sin(elapsed * 3 + phase) * 0.08);
      dummy.scale.setScalar(sizeScale);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
      colorObj.set(orb.color);
      meshRef.current.setColorAt(i, colorObj);
      i++;
    }
    meshRef.current.count = i;
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) {
      meshRef.current.instanceColor.needsUpdate = true;
    }
  });

  return (
    <instancedMesh ref={meshRef} args={[null as any, null as any, 1500]} castShadow receiveShadow frustumCulled={false}>
      <sphereGeometry args={[0.5, 14, 14]} />
      <meshStandardMaterial
        roughness={0.35}
        metalness={0.15}
        toneMapped={false}
        customProgramCacheKey={() => 'neon-orb'}
        onBeforeCompile={applyOrbShader}
      />
    </instancedMesh>
  );
}

function ArenaBoundary() {
  const half = WORLD_SIZE / 2;
  const thickness = 0.6;
  const height = 1.1;

  return (
    <group>
      <mesh position={[0, half, height / 2]}>
        <boxGeometry args={[WORLD_SIZE + thickness, thickness, height]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      <mesh position={[0, -half, height / 2]}>
        <boxGeometry args={[WORLD_SIZE + thickness, thickness, height]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      <mesh position={[-half, 0, height / 2]}>
        <boxGeometry args={[thickness, WORLD_SIZE + thickness, height]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      <mesh position={[half, 0, height / 2]}>
        <boxGeometry args={[thickness, WORLD_SIZE + thickness, height]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
    </group>
  );
}

function createLocalOrb(
  id: string,
  x?: number,
  y?: number,
  color?: string,
  droppedBy?: string
): Orb {
  const margin = WORLD_SIZE / 2 - 2;
  const clampedX =
    x !== undefined ? Math.max(-margin, Math.min(margin, x)) : (Math.random() - 0.5) * (WORLD_SIZE - 8);
  const clampedY =
    y !== undefined ? Math.max(-margin, Math.min(margin, y)) : (Math.random() - 0.5) * (WORLD_SIZE - 8);
  return {
    id,
    x: clampedX,
    y: clampedY,
    value: 1,
    color: color ?? RANDOM_ORB_COLORS[Math.floor(Math.random() * RANDOM_ORB_COLORS.length)],
    droppedBy,
    createdAt: Date.now(),
  };
}

function createLocalSnake(
  id: string,
  name: string,
  color: string,
  skin: SkinId,
  startX: number,
  startY: number,
  angle: number,
  invulnerableUntil = 0
): Player {
  const segments = [];
  for (let i = 0; i < INITIAL_LENGTH; i++) {
    segments.push({
      x: startX - Math.cos(angle) * i * SEGMENT_SPACING,
      y: startY - Math.sin(angle) * i * SEGMENT_SPACING,
    });
  }
  return {
    id,
    name,
    color,
    skin,
    segments,
    score: INITIAL_LENGTH,
    isBoosting: false,
    state: 'alive',
    currentAngle: angle,
    inputs: { left: false, right: false, boost: false },
    invulnerableUntil,
  };
}

function findSafeLocalSpawn(otherSnake: Player | null): { x: number; y: number; angle: number } {
  const spawnRange = WORLD_SIZE - 42;
  let bestX = 0;
  let bestY = 0;
  let bestDistSq = -1;

  for (let attempt = 0; attempt < 20; attempt++) {
    const cx = (Math.random() - 0.5) * spawnRange;
    const cy = (Math.random() - 0.5) * spawnRange;
    let minSq = Infinity;

    if (otherSnake && otherSnake.state === 'alive') {
      for (let i = 0; i < otherSnake.segments.length; i += 2) {
        const seg = otherSnake.segments[i];
        const dx = cx - seg.x;
        const dy = cy - seg.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < minSq) minSq = dSq;
      }
    }

    if (minSq === Infinity) {
      bestX = cx;
      bestY = cy;
      break;
    }
    if (minSq > bestDistSq) {
      bestDistSq = minSq;
      bestX = cx;
      bestY = cy;
    }
  }

  const toCenter = Math.atan2(-bestY, -bestX);
  const angle = toCenter + (Math.random() - 0.5) * 1.1;
  return { x: bestX, y: bestY, angle };
}

export function GameScene() {
  const {
    gameState,
    playerId,
    gameMode,
    hasJoined1P,
    local2PStatus,
    profile,
    sendPlayerState,
    sendCollectOrb,
    triggerCrashNotice,
    recordLength,
    recordOrbEaten,
    recordBoostTime,
    flushProfile,
    setLocal2PStateSnapshot,
  } = useGameStore();

  const { camera } = useThree();
  const p1Inputs = useRef({ left: false, right: false, boost: false });
  const p2Inputs = useRef({ left: false, right: false, boost: false });
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const [lightTarget] = useState(() => new THREE.Object3D());

  const localPlayerRef = useRef<{
    active: boolean;
    awaitingRespawn: boolean;
    spawnEpoch: number;
    segments: { x: number; y: number }[];
    score: number;
    currentAngle: number;
    isBoosting: boolean;
    lastSendTime: number;
  }>({
    active: false,
    awaitingRespawn: false,
    spawnEpoch: 0,
    segments: [],
    score: INITIAL_LENGTH,
    currentAngle: 0,
    isBoosting: false,
    lastSendTime: 0,
  });

  const local2PWorldRef = useRef<{
    initialized: boolean;
    orbSeq: number;
    sessionOrbs: number;
    boostBanks: { p1: number; p2: number };
    state: GameState | null;
  }>({
    initialized: false,
    orbSeq: 0,
    sessionOrbs: 0,
    boostBanks: { p1: 0, p2: 0 },
    state: null,
  });

  useEffect(() => {
    if (gameMode !== '2p' || local2PStatus !== 'playing') {
      local2PWorldRef.current.initialized = false;
    }
  }, [gameMode, local2PStatus]);

  useEffect(() => {
    const isInputFocused = (e: KeyboardEvent) =>
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused(e)) return;

      const storeState = useGameStore.getState();
      const in2P = storeState.gameMode === '2p';
      const isActivelyPlaying = in2P
        ? storeState.local2PStatus === 'playing'
        : storeState.hasJoined1P;

      if (
        isActivelyPlaying &&
        (e.code === 'Space' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight')
      ) {
        e.preventDefault();
      }

      if (in2P) {
        if (e.code === 'KeyA') p1Inputs.current.left = true;
        if (e.code === 'KeyD') p1Inputs.current.right = true;
        if (e.code === 'KeyW' || e.code === 'Space') p1Inputs.current.boost = true;

        if (e.code === 'ArrowLeft') p2Inputs.current.left = true;
        if (e.code === 'ArrowRight') p2Inputs.current.right = true;
        if (e.code === 'ArrowUp' || e.code === 'ShiftRight') p2Inputs.current.boost = true;
      } else {
        if (e.code === 'KeyA' || e.code === 'ArrowLeft') p1Inputs.current.left = true;
        if (e.code === 'KeyD' || e.code === 'ArrowRight') p1Inputs.current.right = true;
        if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') p1Inputs.current.boost = true;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyA') p1Inputs.current.left = false;
      if (e.code === 'KeyD') p1Inputs.current.right = false;
      if (e.code === 'KeyW' || e.code === 'Space') p1Inputs.current.boost = false;

      if (e.code === 'ArrowLeft') {
        p2Inputs.current.left = false;
        if (useGameStore.getState().gameMode === '1p') p1Inputs.current.left = false;
      }
      if (e.code === 'ArrowRight') {
        p2Inputs.current.right = false;
        if (useGameStore.getState().gameMode === '1p') p1Inputs.current.right = false;
      }
      if (e.code === 'ArrowUp') {
        p2Inputs.current.boost = false;
        if (useGameStore.getState().gameMode === '1p') p1Inputs.current.boost = false;
      }
      if (e.code === 'ShiftRight') {
        p2Inputs.current.boost = false;
      }
    };

    const handleBlur = () => {
      p1Inputs.current = { left: false, right: false, boost: false };
      p2Inputs.current = { left: false, right: false, boost: false };
      touchControlsRef.left = false;
      touchControlsRef.right = false;
      touchControlsRef.boost = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const perspCam = camera as THREE.PerspectiveCamera;

    // ---------------------------------------------------------
    // MODE 2P: CONTINUOUS LOCAL ARENA
    // ---------------------------------------------------------
    if (gameMode === '2p') {
      localPlayerRef.current.active = false;
      localPlayerRef.current.awaitingRespawn = false;

      if (local2PStatus === 'playing') {
        if (!local2PWorldRef.current.initialized) {
          const p1Name = profile.name.trim() || 'Jugador 1';
          const p2Name = profile.p2Name.trim() || 'Jugador 2';
          const now = Date.now();
          const p1 = createLocalSnake('local-p1', p1Name, profile.color, profile.skin, -10, -8, Math.PI / 2, 0);
          const p2 = createLocalSnake('local-p2', p2Name, profile.p2Color, profile.p2Skin, 10, -8, Math.PI / 2, 0);

          const orbs: Record<string, Orb> = {};
          let seq = 0;
          for (let i = 0; i < 180; i++) {
            const id = `l2p-orb-${seq++}`;
            orbs[id] = createLocalOrb(id);
          }

          local2PWorldRef.current = {
            initialized: true,
            orbSeq: seq,
            sessionOrbs: 0,
            boostBanks: { p1: 0, p2: 0 },
            state: {
              players: {
                'local-p1': p1,
                'local-p2': p2,
              },
              orbs,
              leaderboard: [
                { id: p1.id, name: p1.name, score: p1.score, color: p1.color },
                { id: p2.id, name: p2.name, score: p2.score, color: p2.color },
              ],
              aliveCount: 2,
              serverTime: now,
            },
          };
          globalGameState.current = local2PWorldRef.current.state;
        }

        const world = local2PWorldRef.current;
        const lgs = world.state;
        if (!lgs) return;

        const p1 = lgs.players['local-p1'];
        const p2 = lgs.players['local-p2'];
        const now = Date.now();
        lgs.serverTime = now;
        const boundary = WORLD_SIZE / 2 - 0.6;

        const stepSnake = (
          snake: Player,
          inp: { left: boolean; right: boolean; boost: boolean },
          bankKey: 'p1' | 'p2'
        ): boolean => {
          if (inp.left) snake.currentAngle += TURN_SPEED * delta;
          if (inp.right) snake.currentAngle -= TURN_SPEED * delta;

          snake.isBoosting = inp.boost && snake.score > MIN_BOOST_LENGTH;
          const speed = snake.isBoosting ? BOOST_SPEED : BASE_SPEED;

          const segs = snake.segments;
          const head = {
            x: segs[0].x + Math.cos(snake.currentAngle) * speed * delta,
            y: segs[0].y + Math.sin(snake.currentAngle) * speed * delta,
          };

          let hitWall = false;
          if (Math.abs(head.x) >= boundary || Math.abs(head.y) >= boundary) {
            head.x = Math.max(-boundary, Math.min(boundary, head.x));
            head.y = Math.max(-boundary, Math.min(boundary, head.y));
            hitWall = true;
          }

          segs[0] = head;
          for (let i = 1; i < segs.length; i++) {
            const prev = segs[i - 1];
            const curr = segs[i];
            const dx = curr.x - prev.x;
            const dy = curr.y - prev.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0.0001) {
              curr.x = prev.x + (dx / dist) * SEGMENT_SPACING;
              curr.y = prev.y + (dy / dist) * SEGMENT_SPACING;
            }
          }

          if (snake.isBoosting) {
            const drained = BOOST_DRAIN_RATE * delta;
            snake.score -= drained;
            recordBoostTime(delta);
            soundEngine.playBoostTick();

            world.boostBanks[bankKey] += drained;
            if (world.boostBanks[bankKey] >= 1 && segs.length > 0) {
              world.boostBanks[bankKey] -= 1;
              const tail = segs[segs.length - 1];
              const jx = (Math.random() - 0.5) * 0.35;
              const jy = (Math.random() - 0.5) * 0.35;
              const oid = `l2p-orb-${world.orbSeq++}`;
              lgs.orbs[oid] = createLocalOrb(oid, tail.x + jx, tail.y + jy, snake.color, snake.id);
            }

            if (snake.score <= MIN_BOOST_LENGTH) {
              snake.isBoosting = false;
              snake.score = MIN_BOOST_LENGTH;
            }
          }

          const targetLen = Math.max(MIN_BOOST_LENGTH, Math.floor(snake.score));
          while (segs.length < targetLen) {
            const tail = segs[segs.length - 1];
            segs.push({ x: tail.x, y: tail.y });
          }
          while (segs.length > targetLen && segs.length > 2) {
            segs.pop();
          }

          for (const orbId in lgs.orbs) {
            const orb = lgs.orbs[orbId];
            if (orb.droppedBy === snake.id && orb.createdAt && now - orb.createdAt < 900) {
              continue;
            }
            const dx = head.x - orb.x;
            const dy = head.y - orb.y;
            if (dx * dx + dy * dy < 4) {
              snake.score += orb.value;
              delete lgs.orbs[orbId];
              world.sessionOrbs += 1;
              recordOrbEaten(1);
              recordLength(snake.score);
              soundEngine.playEat(orb.value);
            }
          }

          return hitWall;
        };

        const p1WallHit = stepSnake(p1, p1Inputs.current, 'p1');
        const p2WallHit = stepSnake(p2, p2Inputs.current, 'p2');

        let p1SnakeHit = false;
        let p2SnakeHit = false;
        const p1Solid = now >= (p1.invulnerableUntil || 0);
        const p2Solid = now >= (p2.invulnerableUntil || 0);

        if (p1Solid && p2Solid) {
          const h1 = p1.segments[0];
          const h2 = p2.segments[0];

          for (let i = 0; i < p2.segments.length; i++) {
            const seg = p2.segments[i];
            const dx = h1.x - seg.x;
            const dy = h1.y - seg.y;
            if (dx * dx + dy * dy < 2.25) {
              p1SnakeHit = true;
              break;
            }
          }

          for (let i = 0; i < p1.segments.length; i++) {
            const seg = p1.segments[i];
            const dx = h2.x - seg.x;
            const dy = h2.y - seg.y;
            if (dx * dx + dy * dy < 2.25) {
              p2SnakeHit = true;
              break;
            }
          }
        }

        const p1Dead = p1WallHit || p1SnakeHit;
        const p2Dead = p2WallHit || p2SnakeHit;

        const respawnCrashedSnake = (
          crashed: Player,
          other: Player,
          bankKey: 'p1' | 'p2',
          reason: string
        ) => {
          crashed.segments.forEach((seg, i) => {
            if (i % 2 === 0 || i === crashed.segments.length - 1) {
              const oid = `l2p-orb-${world.orbSeq++}`;
              lgs.orbs[oid] = createLocalOrb(oid, seg.x, seg.y, crashed.color, crashed.id);
            }
          });

          soundEngine.playCollision();
          recordLength(crashed.score);
          flushProfile();

          const safe = findSafeLocalSpawn(other);
          const fresh = createLocalSnake(
            crashed.id,
            crashed.name,
            crashed.color,
            crashed.skin || 'classic',
            safe.x,
            safe.y,
            safe.angle,
            now + INVULNERABILITY_MS
          );
          crashed.segments = fresh.segments;
          crashed.score = INITIAL_LENGTH;
          crashed.currentAngle = safe.angle;
          crashed.isBoosting = false;
          crashed.invulnerableUntil = fresh.invulnerableUntil;
          world.boostBanks[bankKey] = 0;

          triggerCrashNotice(`${crashed.name} ${reason} · Reaparece (10s de fase)`);
        };

        if (p1Dead && p2Dead) {
          const p1Clone: Player = { ...p1, segments: [...p1.segments] };
          const p2Clone: Player = { ...p2, segments: [...p2.segments] };
          respawnCrashedSnake(p1, p2Clone, 'p1', p1WallHit ? 'chocó con el muro' : 'chocó');
          respawnCrashedSnake(p2, p1Clone, 'p2', p2WallHit ? 'chocó con el muro' : 'chocó');
        } else if (p1Dead) {
          respawnCrashedSnake(p1, p2, 'p1', p1WallHit ? 'chocó con el muro' : `chocó con ${p2.name}`);
        } else if (p2Dead) {
          respawnCrashedSnake(p2, p1, 'p2', p2WallHit ? 'chocó con el muro' : `chocó con ${p1.name}`);
        }

        if (Math.random() < 0.2 && Object.keys(lgs.orbs).length < MAX_ORBS) {
          const oid = `l2p-orb-${world.orbSeq++}`;
          lgs.orbs[oid] = createLocalOrb(oid);
        }

        lgs.leaderboard = [p1, p2]
          .sort((a, b) => b.score - a.score)
          .map((p) => ({ id: p.id, name: p.name, score: Math.floor(p.score), color: p.color }));

        setLocal2PStateSnapshot(lgs, world.sessionOrbs);

        const h1 = p1.segments[0];
        const h2 = p2.segments[0];
        const midX = (h1.x + h2.x) * 0.5;
        const midY = (h1.y + h2.y) * 0.5;

        const spanX = Math.abs(h1.x - h2.x) + 28;
        const spanY = Math.abs(h1.y - h2.y) + 24;
        const tanHalfFov = Math.tan(THREE.MathUtils.degToRad((perspCam.fov || 60) * 0.5));
        const aspect = Math.max(0.5, perspCam.aspect || 1.6);

        const neededZ = Math.max(
          28,
          spanY / (2 * tanHalfFov),
          spanX / (2 * tanHalfFov * aspect)
        );
        const targetZ = THREE.MathUtils.clamp(neededZ, 28, 145);

        camera.position.x = THREE.MathUtils.damp(camera.position.x, midX, 8, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, midY, 8, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 5, delta);
        camera.lookAt(camera.position.x, camera.position.y, 0);

        if (perspCam.fov) {
          const anyBoosting = p1.isBoosting || p2.isBoosting;
          const targetFov = anyBoosting ? 63 : 60;
          if (Math.abs(perspCam.fov - targetFov) > 0.05) {
            perspCam.fov = THREE.MathUtils.damp(perspCam.fov, targetFov, 6, delta);
            perspCam.updateProjectionMatrix();
          }
        }

        if (lightRef.current) {
          lightRef.current.position.set(camera.position.x + 12, camera.position.y - 12, 40);
          lightTarget.position.set(camera.position.x, camera.position.y, 0);
        }
        return;
      }

      const t = state.clock.elapsedTime * 0.12;
      const idleX = Math.cos(t) * 18;
      const idleY = Math.sin(t) * 18;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, idleX, 1.5, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, idleY, 1.5, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, 46, 2, delta);
      camera.lookAt(camera.position.x * 0.3, camera.position.y * 0.3, 0);
      return;
    }

    // ---------------------------------------------------------
    // MODE 1P: ONLINE MULTIPLAYER ARENA WITH INSTANT RESPAWN
    // ---------------------------------------------------------
    const gs = globalGameState.current;
    const serverPlayer = gs && playerId ? gs.players[playerId] : null;

    if (!hasJoined1P || !gs || !playerId || !serverPlayer || serverPlayer.state !== 'alive') {
      localPlayerRef.current.active = false;
      if (!hasJoined1P) {
        localPlayerRef.current.awaitingRespawn = false;
        const t = state.clock.elapsedTime * 0.12;
        const idleX = Math.cos(t) * 18;
        const idleY = Math.sin(t) * 18;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, idleX, 1.5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, idleY, 1.5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, 46, 2, delta);
        camera.lookAt(camera.position.x * 0.3, camera.position.y * 0.3, 0);
        if (perspCam.fov && Math.abs(perspCam.fov - 60) > 0.05) {
          perspCam.fov = THREE.MathUtils.damp(perspCam.fov, 60, 6, delta);
          perspCam.updateProjectionMatrix();
        }
      }
      return;
    }

    const serverEpoch = serverPlayer.spawnEpoch || 1;
    if (
      (!localPlayerRef.current.active && !localPlayerRef.current.awaitingRespawn && serverPlayer.segments.length > 0) ||
      (serverEpoch !== localPlayerRef.current.spawnEpoch && serverPlayer.segments.length > 0)
    ) {
      localPlayerRef.current.active = true;
      localPlayerRef.current.awaitingRespawn = false;
      localPlayerRef.current.spawnEpoch = serverEpoch;
      localPlayerRef.current.segments = serverPlayer.segments.map((s) => ({ x: s.x, y: s.y }));
      localPlayerRef.current.score = serverPlayer.score;
      localPlayerRef.current.currentAngle = serverPlayer.currentAngle;
      localPlayerRef.current.isBoosting = false;
      recordLength(serverPlayer.score);
    }

    if (!localPlayerRef.current.active || localPlayerRef.current.awaitingRespawn || localPlayerRef.current.segments.length === 0) {
      return;
    }

    const turnLeft = p1Inputs.current.left || touchControlsRef.left;
    const turnRight = p1Inputs.current.right || touchControlsRef.right;
    const wantBoost = p1Inputs.current.boost || touchControlsRef.boost;

    if (turnLeft) localPlayerRef.current.currentAngle += TURN_SPEED * delta;
    if (turnRight) localPlayerRef.current.currentAngle -= TURN_SPEED * delta;

    localPlayerRef.current.isBoosting = wantBoost && localPlayerRef.current.score > MIN_BOOST_LENGTH;
    const speed = localPlayerRef.current.isBoosting ? BOOST_SPEED : BASE_SPEED;

    const segs = localPlayerRef.current.segments;
    const head = {
      x: segs[0].x + Math.cos(localPlayerRef.current.currentAngle) * speed * delta,
      y: segs[0].y + Math.sin(localPlayerRef.current.currentAngle) * speed * delta,
    };

    const boundary = WORLD_SIZE / 2 - 0.6;
    let collided = false;
    let crashReason = '';
    let killerId: string | undefined;

    if (Math.abs(head.x) >= boundary || Math.abs(head.y) >= boundary) {
      head.x = Math.max(-boundary, Math.min(boundary, head.x));
      head.y = Math.max(-boundary, Math.min(boundary, head.y));
      collided = true;
      crashReason = 'Chocaste contra el muro láser';
    }

    segs[0] = head;

    for (let i = 1; i < segs.length; i++) {
      const prev = segs[i - 1];
      const curr = segs[i];
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.0001) {
        curr.x = prev.x + (dx / dist) * SEGMENT_SPACING;
        curr.y = prev.y + (dy / dist) * SEGMENT_SPACING;
      }
    }

    if (localPlayerRef.current.isBoosting) {
      localPlayerRef.current.score -= BOOST_DRAIN_RATE * delta;
      recordBoostTime(delta);
      soundEngine.playBoostTick();
      if (localPlayerRef.current.score <= MIN_BOOST_LENGTH) {
        localPlayerRef.current.isBoosting = false;
        localPlayerRef.current.score = MIN_BOOST_LENGTH;
      }
    }

    const targetLength = Math.max(MIN_BOOST_LENGTH, Math.floor(localPlayerRef.current.score));
    while (segs.length < targetLength) {
      const tail = segs[segs.length - 1];
      segs.push({ x: tail.x, y: tail.y });
    }
    while (segs.length > targetLength && segs.length > 2) {
      segs.pop();
    }

    const now = Date.now();
    for (const orbId in gs.orbs) {
      if (localCollectedOrbs.has(orbId)) continue;
      const orb = gs.orbs[orbId];
      if (orb.droppedBy === playerId && orb.createdAt && now - orb.createdAt < 900) {
        continue;
      }
      const dx = head.x - orb.x;
      const dy = head.y - orb.y;
      if (dx * dx + dy * dy < 4) {
        localPlayerRef.current.score += orb.value;
        localCollectedOrbs.add(orbId);
        delete gs.orbs[orbId];
        sendCollectOrb(orbId);
        recordOrbEaten(1);
        recordLength(localPlayerRef.current.score);
        soundEngine.playEat(orb.value);
      }
    }

    if (Math.random() < 0.05) {
      for (const id of localCollectedOrbs) {
        if (!gs.orbs[id]) localCollectedOrbs.delete(id);
      }
    }

    const serverNow = gs.serverTime ?? now;
    const isSelfSolid = (serverPlayer.invulnerableUntil || 0) <= serverNow;

    if (!collided && isSelfSolid) {
      for (const otherId in gs.players) {
        if (otherId === playerId) continue;
        const other = gs.players[otherId];
        if (other.state !== 'alive') continue;
        if ((other.invulnerableUntil || 0) > serverNow) continue;
        for (const seg of other.segments) {
          const dx = head.x - seg.x;
          const dy = head.y - seg.y;
          if (dx * dx + dy * dy < 2.25) {
            collided = true;
            killerId = otherId;
            crashReason = `Chocaste contra ${other.name}`;
            break;
          }
        }
        if (collided) break;
      }
    }

    if (collided) {
      localPlayerRef.current.active = false;
      localPlayerRef.current.awaitingRespawn = true;
      soundEngine.playCollision();
      recordLength(localPlayerRef.current.score);
      flushProfile();
      triggerCrashNotice(`${crashReason} · Reapareces con 10s de fase`);
      sendPlayerState({
        segments: localPlayerRef.current.segments,
        score: localPlayerRef.current.score,
        currentAngle: localPlayerRef.current.currentAngle,
        isBoosting: false,
        state: 'dead',
        deathReason: crashReason,
        killerId,
        spawnEpoch: localPlayerRef.current.spawnEpoch,
      });
      return;
    }

    gs.players[playerId].segments = localPlayerRef.current.segments;
    gs.players[playerId].score = localPlayerRef.current.score;
    gs.players[playerId].currentAngle = localPlayerRef.current.currentAngle;
    gs.players[playerId].isBoosting = localPlayerRef.current.isBoosting;

    if (now - localPlayerRef.current.lastSendTime > 50) {
      sendPlayerState({
        segments: localPlayerRef.current.segments,
        score: localPlayerRef.current.score,
        currentAngle: localPlayerRef.current.currentAngle,
        isBoosting: localPlayerRef.current.isBoosting,
        state: 'alive',
        spawnEpoch: localPlayerRef.current.spawnEpoch,
      });
      localPlayerRef.current.lastSendTime = now;
    }

    const targetZ = Math.min(48, Math.max(22, 20 + localPlayerRef.current.score * 0.22));
    camera.position.x = THREE.MathUtils.damp(camera.position.x, head.x, 10, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, head.y, 10, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 4, delta);
    camera.lookAt(camera.position.x, camera.position.y, 0);

    if (perspCam.fov) {
      const targetFov = localPlayerRef.current.isBoosting ? 66 : 60;
      if (Math.abs(perspCam.fov - targetFov) > 0.05) {
        perspCam.fov = THREE.MathUtils.damp(perspCam.fov, targetFov, 7, delta);
        perspCam.updateProjectionMatrix();
      }
    }

    if (lightRef.current) {
      lightRef.current.position.set(camera.position.x + 10, camera.position.y - 10, 30);
      lightTarget.position.set(camera.position.x, camera.position.y, 0);
    }
  });

  const activeState = gameState || globalGameState.current;
  if (!activeState) return null;

  return (
    <>
      <ambientLight intensity={0.45} />

      <directionalLight
        ref={lightRef}
        target={lightTarget}
        castShadow
        intensity={2}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-near={0.1}
        shadow-camera-far={180}
        shadow-bias={-0.001}
      />
      <primitive object={lightTarget} />

      <mesh receiveShadow position={[0, 0, -0.2]}>
        <planeGeometry args={[WORLD_SIZE, WORLD_SIZE]} />
        <meshStandardMaterial color="#090b10" roughness={0.9} metalness={0.1} />
      </mesh>

      <Grid
        position={[0, 0, -0.1]}
        rotation={[Math.PI / 2, 0, 0]}
        args={[WORLD_SIZE, WORLD_SIZE]}
        cellSize={1}
        cellThickness={0.5}
        cellColor="#1e3a8a"
        sectionSize={10}
        sectionThickness={1}
        sectionColor="#3b82f6"
        fadeDistance={240}
        fadeStrength={1}
      />

      <ArenaBoundary />

      <Orbs />

      {Object.values(activeState.players).map((player) => {
        if (player.state !== 'alive' || player.segments.length === 0) return null;
        const isLocal =
          gameMode === '2p'
            ? player.id === 'local-p1' || player.id === 'local-p2'
            : player.id === playerId;
        return (
          <Snake
            key={player.id}
            playerId={player.id}
            color={player.color}
            skin={player.skin || 'classic'}
            isLocal={isLocal}
          />
        );
      })}
    </>
  );
}
