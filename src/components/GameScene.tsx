/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore, globalGameState } from '../store/gameStore';
import {
  WORLD_SIZE,
  TURN_SPEED,
  BOOST_SPEED,
  BASE_SPEED,
  MIN_BOOST_LENGTH,
  BOOST_DRAIN_RATE,
  SEGMENT_SPACING,
} from '../shared/types';
import * as THREE from 'three';
import { Sphere, Grid } from '@react-three/drei';
import { soundEngine } from '../audio/soundEngine';

export const touchControlsRef = {
  left: false,
  right: false,
  boost: false,
};

const localCollectedOrbs = new Set<string>();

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

const applyBodyFresnelShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `
    #include <emissivemap_fragment>
    float fresnel = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 2.0);
    totalEmissiveRadiance += diffuseColor.rgb * (0.4 + fresnel * 1.5);
    `
  );
};

function Snake({ playerId, color, isLocal }: { playerId: string; color: string; isLocal: boolean }) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.Mesh>(null);
  const headMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const bodyMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const currentPositions = useRef<{ x: number; y: number }[]>([]);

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

    const boostPulse = player.isBoosting
      ? 1 + Math.sin(state.clock.elapsedTime * 22) * 0.08
      : 1;

    if (headMatRef.current && bodyMatRef.current) {
      const targetEmissive = player.isBoosting ? 1.1 : 0.25;
      headMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        headMatRef.current.emissiveIntensity,
        targetEmissive,
        12,
        delta
      );
      bodyMatRef.current.emissiveIntensity = THREE.MathUtils.damp(
        bodyMatRef.current.emissiveIntensity,
        player.isBoosting ? 0.85 : 0.15,
        12,
        delta
      );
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
      }
    }
    bodyRef.current.instanceMatrix.needsUpdate = true;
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
          color={color}
          emissive={color}
          emissiveIntensity={0.15}
          roughness={0.22}
          metalness={0.78}
          toneMapped={false}
          customProgramCacheKey={() => 'neon-snake-body'}
          onBeforeCompile={applyBodyFresnelShader}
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
      {/* Top */}
      <mesh position={[0, half, height / 2]}>
        <boxGeometry args={[WORLD_SIZE + thickness, thickness, height]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      {/* Bottom */}
      <mesh position={[0, -half, height / 2]}>
        <boxGeometry args={[WORLD_SIZE + thickness, thickness, height]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      {/* Left */}
      <mesh position={[-half, 0, height / 2]}>
        <boxGeometry args={[thickness, WORLD_SIZE + thickness, height]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
      {/* Right */}
      <mesh position={[half, 0, height / 2]}>
        <boxGeometry args={[thickness, WORLD_SIZE + thickness, height]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function GameScene() {
  const { gameState, playerId, sendPlayerState, sendCollectOrb, setDeathReason } = useGameStore();
  const { camera } = useThree();
  const inputs = useRef({ left: false, right: false, boost: false });
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const [lightTarget] = useState(() => new THREE.Object3D());

  const localPlayerRef = useRef<{
    active: boolean;
    segments: { x: number; y: number }[];
    score: number;
    currentAngle: number;
    isBoosting: boolean;
    lastSendTime: number;
  }>({
    active: false,
    segments: [],
    score: 15,
    currentAngle: 0,
    isBoosting: false,
    lastSendTime: 0,
  });

  useEffect(() => {
    const isInputFocused = (e: KeyboardEvent) =>
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused(e)) return;
      if ((e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') && !inputs.current.left) {
        inputs.current.left = true;
      }
      if ((e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') && !inputs.current.right) {
        inputs.current.right = true;
      }
      if ((e.key === ' ' || e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') && !inputs.current.boost) {
        inputs.current.boost = true;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if ((e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') && inputs.current.left) {
        inputs.current.left = false;
      }
      if ((e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') && inputs.current.right) {
        inputs.current.right = false;
      }
      if ((e.key === ' ' || e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') && inputs.current.boost) {
        inputs.current.boost = false;
      }
    };

    const handleBlur = () => {
      inputs.current = { left: false, right: false, boost: false };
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
    const gs = globalGameState.current;
    const perspCam = camera as THREE.PerspectiveCamera;

    if (!gs || !playerId || !gs.players[playerId] || gs.players[playerId].state !== 'alive') {
      localPlayerRef.current.active = false;
      // Gentle cinematic overview camera when in menu or dead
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
      return;
    }

    const serverPlayer = gs.players[playerId];

    // Initialize from server when spawning
    if (!localPlayerRef.current.active && serverPlayer.segments.length > 0) {
      localPlayerRef.current.active = true;
      localPlayerRef.current.segments = serverPlayer.segments.map((s) => ({ x: s.x, y: s.y }));
      localPlayerRef.current.score = serverPlayer.score;
      localPlayerRef.current.currentAngle = serverPlayer.currentAngle;
      localPlayerRef.current.isBoosting = false;
    }

    if (!localPlayerRef.current.active || localPlayerRef.current.segments.length === 0) return;

    const turnLeft = inputs.current.left || touchControlsRef.left;
    const turnRight = inputs.current.right || touchControlsRef.right;
    const wantBoost = inputs.current.boost || touchControlsRef.boost;

    if (turnLeft) localPlayerRef.current.currentAngle += TURN_SPEED * delta;
    if (turnRight) localPlayerRef.current.currentAngle -= TURN_SPEED * delta;

    localPlayerRef.current.isBoosting = wantBoost && localPlayerRef.current.score > MIN_BOOST_LENGTH;
    const speed = localPlayerRef.current.isBoosting ? BOOST_SPEED : BASE_SPEED;

    // Move head
    const segs = localPlayerRef.current.segments;
    const head = {
      x: segs[0].x + Math.cos(localPlayerRef.current.currentAngle) * speed * delta,
      y: segs[0].y + Math.sin(localPlayerRef.current.currentAngle) * speed * delta,
    };

    // Boundary check (laser wall collision)
    const boundary = WORLD_SIZE / 2 - 0.6;
    let collided = false;
    let crashReason = '';

    if (Math.abs(head.x) >= boundary || Math.abs(head.y) >= boundary) {
      head.x = Math.max(-boundary, Math.min(boundary, head.x));
      head.y = Math.max(-boundary, Math.min(boundary, head.y));
      collided = true;
      crashReason = 'Chocaste contra el muro láser';
    }

    segs[0] = head;

    // Frame-rate independent chain constraint for body segments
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

    // Consume size/energy while boosting
    if (localPlayerRef.current.isBoosting) {
      localPlayerRef.current.score -= BOOST_DRAIN_RATE * delta;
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

    // Check orb collisions
    const now = Date.now();
    for (const orbId in gs.orbs) {
      if (localCollectedOrbs.has(orbId)) continue;
      const orb = gs.orbs[orbId];
      // Prevent immediately eating orbs you just dropped behind your own tail while boosting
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
        soundEngine.playEat(orb.value);
      }
    }

    // Cleanup localCollectedOrbs occasionally
    if (Math.random() < 0.05) {
      for (const id of localCollectedOrbs) {
        if (!gs.orbs[id]) localCollectedOrbs.delete(id);
      }
    }

    // Check player-to-player collisions
    if (!collided) {
      for (const otherId in gs.players) {
        if (otherId === playerId) continue;
        const other = gs.players[otherId];
        if (other.state !== 'alive') continue;
        for (const seg of other.segments) {
          const dx = head.x - seg.x;
          const dy = head.y - seg.y;
          if (dx * dx + dy * dy < 2.25) {
            collided = true;
            crashReason = `Chocaste contra ${other.name}`;
            break;
          }
        }
        if (collided) break;
      }
    }

    if (collided) {
      localPlayerRef.current.active = false;
      soundEngine.playCollision();
      setDeathReason(crashReason);
      gs.players[playerId].state = 'dead';
      sendPlayerState({
        segments: localPlayerRef.current.segments,
        score: localPlayerRef.current.score,
        currentAngle: localPlayerRef.current.currentAngle,
        isBoosting: false,
        state: 'dead',
        deathReason: crashReason,
      });
      return;
    }

    // Overwrite global state for local rendering & minimap smoothness
    gs.players[playerId].segments = localPlayerRef.current.segments;
    gs.players[playerId].score = localPlayerRef.current.score;
    gs.players[playerId].currentAngle = localPlayerRef.current.currentAngle;
    gs.players[playerId].isBoosting = localPlayerRef.current.isBoosting;

    // Send state to server at 20Hz
    if (now - localPlayerRef.current.lastSendTime > 50) {
      sendPlayerState({
        segments: localPlayerRef.current.segments,
        score: localPlayerRef.current.score,
        currentAngle: localPlayerRef.current.currentAngle,
        isBoosting: localPlayerRef.current.isBoosting,
        state: 'alive',
      });
      localPlayerRef.current.lastSendTime = now;
    }

    // Dynamic camera zoom & boost FOV feedback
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

    // Make the directional light follow the camera to keep shadows crisp
    if (lightRef.current) {
      lightRef.current.position.set(camera.position.x + 10, camera.position.y - 10, 30);
      lightTarget.position.set(camera.position.x, camera.position.y, 0);
    }
  });

  if (!gameState) return null;

  return (
    <>
      <ambientLight intensity={0.45} />

      <directionalLight
        ref={lightRef}
        target={lightTarget}
        castShadow
        intensity={2}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-near={0.1}
        shadow-camera-far={100}
        shadow-bias={-0.001}
      />
      <primitive object={lightTarget} />

      {/* Ground plane to receive shadows */}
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
        fadeDistance={110}
        fadeStrength={1}
      />

      <ArenaBoundary />

      <Orbs />

      {Object.values(gameState.players).map((player) => {
        if (player.state !== 'alive' || player.segments.length === 0) return null;
        return (
          <Snake
            key={player.id}
            playerId={player.id}
            color={player.color}
            isLocal={player.id === playerId}
          />
        );
      })}
    </>
  );
}
