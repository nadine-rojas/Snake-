/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type GameState = {
  players: Record<string, Player>;
  orbs: Record<string, Orb>;
  leaderboard: LeaderboardEntry[];
  aliveCount: number;
};

export type PlayerState = 'alive' | 'dead' | 'spectating';

export type Player = {
  id: string;
  name: string;
  color: string;
  segments: { x: number; y: number }[];
  score: number;
  isBoosting: boolean;
  state: PlayerState;
  currentAngle: number;
  inputs: { left: boolean; right: boolean; boost: boolean };
  deathReason?: string;
};

export type Orb = {
  id: string;
  x: number;
  y: number;
  value: number;
  color: string;
  droppedBy?: string;
  createdAt?: number;
};

export type LeaderboardEntry = {
  id: string;
  name: string;
  score: number;
  color: string;
};

export type NeonColorOption = {
  id: string;
  name: string;
  hex: string;
};

export const NEON_COLORS: NeonColorOption[] = [
  { id: 'cyan', name: 'Cian Eléctrico', hex: '#00f5d4' },
  { id: 'pink', name: 'Rosa Neón', hex: '#ff2a85' },
  { id: 'lime', name: 'Lima Láser', hex: '#50fa7b' },
  { id: 'amber', name: 'Ámbar Solar', hex: '#ffb86c' },
  { id: 'violet', name: 'Violeta Plasma', hex: '#bd93f9' },
  { id: 'blue', name: 'Azul Hiper', hex: '#38bdf8' },
  { id: 'yellow', name: 'Voltio', hex: '#f1fa8c' },
];

export const WORLD_SIZE = 150;
export const BASE_SPEED = 15;
export const BOOST_SPEED = 30;
export const TICK_RATE = 60; // 60 updates per second
export const ORB_SPAWN_RATE = 0.1; // Orbs per tick
export const MAX_ORBS = 300;
export const INITIAL_LENGTH = 15;
export const MIN_BOOST_LENGTH = 8;
export const BOOST_DRAIN_RATE = 3.5; // Length/energy units consumed per second while boosting
export const SEGMENT_SPACING = 0.5;
export const TURN_SPEED = Math.PI * 3; // Radians per second
