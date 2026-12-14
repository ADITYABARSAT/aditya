import { ScopeId, ScopeSpec, WeaponId, WeaponSpec } from './types';

export const PLAYABLE_HALF = 195; // 390m x 390m playable 3D battlefield
export const TERRAIN_SIZE = 760; // Extended horizon terrain mesh
export const TOTAL_COMBATANTS = 35;

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    name: 'P-9 Sidearm',
    shortName: 'P-9',
    damage: 20,
    pellets: 1,
    fireInterval: 0.22,
    reloadTime: 1.0,
    magSize: 12,
    reserveMax: 72,
    bulletSpeed: 135,
    spread: 0.018,
    range: 130,
    moveSpeedMult: 1.04,
    automatic: false,
    recoilKick: 0.018,
    color: '#94a3b8',
    tierLabel: 'Sidearm',
  },
  smg: {
    id: 'smg',
    name: 'MP5-X SMG',
    shortName: 'MP5-X',
    damage: 16,
    pellets: 1,
    fireInterval: 0.082,
    reloadTime: 1.3,
    magSize: 32,
    reserveMax: 160,
    bulletSpeed: 150,
    spread: 0.032,
    range: 118,
    moveSpeedMult: 1.03,
    automatic: true,
    recoilKick: 0.013,
    color: '#38bdf8',
    tierLabel: 'SMG',
  },
  ak47: {
    id: 'ak47',
    name: 'AK-47 Assault',
    shortName: 'AK-47',
    damage: 29,
    pellets: 1,
    fireInterval: 0.135,
    reloadTime: 1.65,
    magSize: 30,
    reserveMax: 150,
    bulletSpeed: 185,
    spread: 0.02,
    range: 185,
    moveSpeedMult: 0.94,
    automatic: true,
    recoilKick: 0.026,
    color: '#f59e0b',
    tierLabel: 'Assault',
  },
  scar: {
    id: 'scar',
    name: 'SCAR-L Tactical',
    shortName: 'SCAR-L',
    damage: 24,
    pellets: 1,
    fireInterval: 0.108,
    reloadTime: 1.5,
    magSize: 30,
    reserveMax: 150,
    bulletSpeed: 190,
    spread: 0.013,
    range: 180,
    moveSpeedMult: 0.96,
    automatic: true,
    recoilKick: 0.018,
    color: '#fb923c',
    tierLabel: 'Assault',
  },
  shotgun: {
    id: 'shotgun',
    name: 'M1887 Breacher',
    shortName: 'M1887',
    damage: 15,
    pellets: 7,
    fireInterval: 0.65,
    reloadTime: 1.75,
    magSize: 6,
    reserveMax: 36,
    bulletSpeed: 135,
    spread: 0.082,
    range: 75,
    moveSpeedMult: 0.97,
    automatic: false,
    recoilKick: 0.055,
    color: '#fb7185',
    tierLabel: 'Shotgun',
  },
  awm: {
    id: 'awm',
    name: 'AWM Sniper',
    shortName: 'AWM',
    damage: 88,
    pellets: 1,
    fireInterval: 0.95,
    reloadTime: 2.1,
    magSize: 5,
    reserveMax: 25,
    bulletSpeed: 270,
    spread: 0.002,
    range: 280,
    moveSpeedMult: 0.9,
    automatic: false,
    recoilKick: 0.06,
    color: '#34d399',
    tierLabel: 'Sniper',
  },
};

export const STORM_PHASES = [
  { wait: 16, shrink: 18, targetRadius: 138, damage: 4 },
  { wait: 14, shrink: 16, targetRadius: 92, damage: 8 },
  { wait: 12, shrink: 15, targetRadius: 54, damage: 13 },
  { wait: 10, shrink: 14, targetRadius: 26, damage: 20 },
  { wait: 8, shrink: 12, targetRadius: 8, damage: 30 },
];

export const BOT_CALLSIGNS = [
  'Kestrel',
  'Valkyrie',
  'Rift',
  'Specter',
  'Talon',
  'Javelin',
  'Nomad',
  'Rook',
  'Mantis',
  'Cipher',
  'Wraith',
  'Brimstone',
  'Vector',
  'Sentinel',
  'Echo',
  'Titan',
  'Cobalt',
  'Fury',
  'Viper',
  'Reaper',
  'Phantom',
  'Striker',
  'Raven',
  'Aegis',
  'Nova',
  'Pulse',
  'Hawk',
  'Blaze',
  'Orion',
  'Frost',
  'Drifter',
  'Jackal',
  'Apex',
  'Sable',
  'Zephyr',
  'Lynx',
  'Tempest',
  'Onyx',
];

export const WALK_SPEED = 9.8;
export const SPRINT_SPEED = 14.8;
export const JUMP_VELOCITY = 10.6;
export const GRAVITY = 28.0;
export const DASH_SPEED = 27.0;
export const DASH_DURATION = 0.2;
export const DASH_COOLDOWN = 1.8;
export const PLAYER_RADIUS = 0.65;
export const PLAYER_HEIGHT = 1.95;
export const CRATE_INTERACT_RANGE = 4.2;

export const WARMUP_DURATION = 16; // 16s pre-match staging lobby
export const PLANE_ALTITUDE = 88;
export const PLANE_SPEED = 26;
export const CHUTE_AUTO_ALTITUDE = 38;
export const GLOO_WALL_HP = 260;
export const GLOO_WALL_START = 2;
export const GLOO_WALL_MAX = 6;

export const SCOPE_ORDER: ScopeId[] = ['2x', '4x', '6x', '8x'];

export const SCOPES: Record<ScopeId, ScopeSpec> = {
  '2x': {
    id: '2x',
    label: '2X',
    fov: 46,
    sensMult: 0.72,
    spreadMult: 0.48,
    color: '#38bdf8',
  },
  '4x': {
    id: '4x',
    label: '4X',
    fov: 33,
    sensMult: 0.54,
    spreadMult: 0.34,
    color: '#f59e0b',
  },
  '6x': {
    id: '6x',
    label: '6X',
    fov: 23,
    sensMult: 0.4,
    spreadMult: 0.24,
    color: '#a855f7',
  },
  '8x': {
    id: '8x',
    label: '8X',
    fov: 15,
    sensMult: 0.28,
    spreadMult: 0.16,
    color: '#34d399',
  },
};

export function defaultScopeForWeapon(id: WeaponId): ScopeId {
  if (id === 'awm') return '8x';
  if (id === 'ak47' || id === 'scar') return '4x';
  return '2x';
}
