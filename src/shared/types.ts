/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type GameState = {
  players: Record<string, Player>;
  orbs: Record<string, Orb>;
  leaderboard: LeaderboardEntry[];
  aliveCount: number;
  serverTime?: number;
};

export type PlayerState = 'alive' | 'dead' | 'spectating';

export type Player = {
  id: string;
  name: string;
  color: string;
  skin?: SkinId;
  segments: { x: number; y: number }[];
  score: number;
  isBoosting: boolean;
  state: PlayerState;
  currentAngle: number;
  inputs: { left: boolean; right: boolean; boost: boolean };
  deathReason?: string;
  invulnerableUntil?: number;
  spawnEpoch?: number;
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

export type SkinId = 'classic' | 'pulse' | 'stripes' | 'gradient' | 'plasma' | 'prism';

export type SkinDefinition = {
  id: SkinId;
  name: string;
  description: string;
  requiredOrbs: number;
};

export const SKINS: SkinDefinition[] = [
  {
    id: 'classic',
    name: 'Clásico',
    description: 'Brillo neón uniforme sobre tu color base.',
    requiredOrbs: 0,
  },
  {
    id: 'pulse',
    name: 'Pulso Ciber',
    description: 'Nodos rítmicos de alto contraste sobre el cuerpo.',
    requiredOrbs: 50,
  },
  {
    id: 'stripes',
    name: 'Cebra Neón',
    description: 'Franjas alternadas con núcleo blanco helado.',
    requiredOrbs: 150,
  },
  {
    id: 'gradient',
    name: 'Degradado Dual',
    description: 'Transición suave hacia un tono complementario.',
    requiredOrbs: 350,
  },
  {
    id: 'plasma',
    name: 'Onda Plasma',
    description: 'Flujo energético animado de cabeza a cola.',
    requiredOrbs: 750,
  },
  {
    id: 'prism',
    name: 'Prisma',
    description: 'Espectro multicolor neón en movimiento continuo.',
    requiredOrbs: 1500,
  },
];

export type GameMode = '1p' | '2p';

export type BadgeId =
  | 'primeros_pasos'
  | 'titan_neon'
  | 'velocista'
  | 'cazador'
  | 'coleccionista';

export type BadgeMetric = 'maxLength' | 'totalBoostSeconds' | 'totalKills' | 'totalOrbs';

export type BadgeDefinition = {
  id: BadgeId;
  title: string;
  description: string;
  metric: BadgeMetric;
  target: number;
  accent: string;
  unit: string;
};

export const BADGES: BadgeDefinition[] = [
  {
    id: 'primeros_pasos',
    title: 'Primeros Pasos',
    description: 'Alcanza una longitud de 30 en cualquier partida.',
    metric: 'maxLength',
    target: 30,
    accent: '#50fa7b',
    unit: 'long.',
  },
  {
    id: 'titan_neon',
    title: 'Titán Neón',
    description: 'Alcanza una longitud de 100 y domina la red.',
    metric: 'maxLength',
    target: 100,
    accent: '#00f5d4',
    unit: 'long.',
  },
  {
    id: 'velocista',
    title: 'Velocista',
    description: 'Usa el boost durante 10 segundos acumulados.',
    metric: 'totalBoostSeconds',
    target: 10,
    accent: '#ffb86c',
    unit: 's',
  },
  {
    id: 'cazador',
    title: 'Cazador',
    description: 'Elimina a otra serpiente en la arena multijugador.',
    metric: 'totalKills',
    target: 1,
    accent: '#ff2a85',
    unit: 'elim.',
  },
  {
    id: 'coleccionista',
    title: 'Coleccionista',
    description: 'Come un total acumulado de 500 orbes neón.',
    metric: 'totalOrbs',
    target: 500,
    accent: '#bd93f9',
    unit: 'orbes',
  },
];

export type PlayerProfile = {
  name: string;
  color: string;
  skin: SkinId;
  p2Name: string;
  p2Color: string;
  p2Skin: SkinId;
  maxLength: number;
  totalOrbs: number;
  totalBoostSeconds: number;
  totalKills: number;
  unlockedBadges: Partial<Record<BadgeId, number>>;
  unlockedSkins: Partial<Record<SkinId, number>>;
};

export type Local2PResult = {
  crashedPlayer: 'p1' | 'p2';
  crashedName: string;
  reason: string;
  p1Name: string;
  p1Color: string;
  p1Score: number;
  p2Name: string;
  p2Color: string;
  p2Score: number;
  sessionOrbs: number;
};

export const WORLD_SIZE = 150;
export const BASE_SPEED = 15;
export const BOOST_SPEED = 30;
export const TICK_RATE = 60; // 60 updates per second
export const ORB_SPAWN_RATE = 0.1; // Orbs per tick
export const MAX_ORBS = 300;
export const INITIAL_LENGTH = 10;
export const MIN_BOOST_LENGTH = 6;
export const BOOST_DRAIN_RATE = 3.5; // Length/energy units consumed per second while boosting
export const INVULNERABILITY_MS = 10000; // 10 seconds of phase-through invulnerability on respawn
export const SEGMENT_SPACING = 0.5;
export const TURN_SPEED = Math.PI * 3; // Radians per second
