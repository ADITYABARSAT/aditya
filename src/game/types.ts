import * as THREE from 'three';

export type GameScreen = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type Difficulty = 'ROOKIE' | 'VETERAN' | 'LEGEND';

export type OutfitId =
  | 'apex_vanguard'
  | 'desert_mercenary'
  | 'crimson_raider'
  | 'arctic_ghost'
  | 'jungle_commando';

export interface OutfitSpec {
  id: OutfitId;
  name: string;
  subtitle: string;
  jacket: number;
  pants: number;
  vest: number;
  boots: number;
  pouches: number;
  visor: number;
  helmet: number;
  skinTone: number;
  swatchHex: string;
}

export type WeaponId = 'pistol' | 'smg' | 'ak47' | 'scar' | 'shotgun' | 'awm';

export type ScopeId = '2x' | '4x' | '6x' | '8x';

export interface ScopeSpec {
  id: ScopeId;
  label: string;
  fov: number;
  sensMult: number;
  spreadMult: number;
  color: string;
}

export type MatchPhase = 'WARMUP' | 'PLANE' | 'PARACHUTE' | 'COMBAT';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  damage: number;
  pellets: number;
  fireInterval: number;
  reloadTime: number;
  magSize: number;
  reserveMax: number;
  bulletSpeed: number;
  spread: number;
  range: number;
  moveSpeedMult: number;
  automatic: boolean;
  recoilKick: number;
  color: string;
  tierLabel: string;
}

export interface WeaponInstance {
  id: WeaponId;
  ammoInMag: number;
  reserveAmmo: number;
  scope: ScopeId;
}

export type ObstacleKind =
  | 'container_red'
  | 'container_olive'
  | 'container_slate'
  | 'bunker'
  | 'sandbag'
  | 'watchtower'
  | 'barrel'
  | 'rock'
  | 'gloo_wall';

export interface WorldBoxCollider {
  id: number;
  kind: ObstacleKind;
  x: number; // center X
  z: number; // center Z
  baseY: number;
  halfW: number;
  halfD: number;
  height: number;
  rotY?: number; // optional yaw for oriented Gloo Walls
  radius?: number; // for circular colliders (barrel, rock)
  hp: number;
  maxHp: number;
  destructible: boolean;
  blocksBullets: boolean;
  blocksMovement: boolean;
  exploded?: boolean;
  mesh?: THREE.Object3D;
}

export type LootKind = 'weapon' | 'armor' | 'medkit' | 'ammo' | 'grenade' | 'gloo_wall' | 'scope';

export interface LootItem3D {
  id: number;
  x: number;
  y: number;
  z: number;
  kind: LootKind;
  weaponId?: WeaponId;
  scopeId?: ScopeId;
  amount: number;
  bobPhase: number;
  mesh: THREE.Object3D;
}

export interface Crate3D {
  id: number;
  x: number;
  y: number;
  z: number;
  opened: boolean;
  isAirdrop: boolean;
  mesh: THREE.Group;
  beaconMesh: THREE.Mesh;
}

export interface OperatorRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  weaponGroup: THREE.Group;
  muzzleFlash: THREE.Mesh;
  visorMesh: THREE.Mesh;
  armorPlate: THREE.Mesh;
  parachuteGroup: THREE.Group;
  hitMaterials: THREE.MeshStandardMaterial[];
}

export interface Combatant3D {
  id: number;
  teamId: number;
  name: string;
  isPlayer: boolean;
  isHumanRemote?: boolean;
  remoteUid?: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  radius: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  medkits: number;
  grenades: number;
  glooWalls: number;
  inPlane: boolean;
  skydiving: boolean;
  parachuteOpen: boolean;
  jumpWaitTimer?: number;
  weapons: [WeaponInstance | null, WeaponInstance | null, WeaponInstance | null];
  activeSlot: 0 | 1 | 2;
  fireCooldown: number;
  reloadTimer: number;
  reloadingSlot: number | null;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;
  healTimer: number;
  hitFlashTimer: number;
  muzzleFlashTimer: number;
  recoilOffset: number;
  runCycle: number;
  isSprinting: boolean;
  kills: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  alive: boolean;
  rig: OperatorRig;
  // AI fields
  aiTargetId?: number | null;
  aiStrafeDir?: number;
  aiStateTimer?: number;
  aiReactionTimer?: number;
  aiWaypointX?: number;
  aiWaypointZ?: number;
}

export interface Projectile3D {
  active: boolean;
  ownerId: number;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  distTraveled: number;
  maxRange: number;
  mesh: THREE.Mesh;
}

export interface Grenade3D {
  id: number;
  ownerId: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  elapsed: number;
  fuseTime: number;
  radius: number;
  damage: number;
  mesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

export interface Particle3D {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  baseScale: number;
  isRing: boolean;
  mesh: THREE.Mesh;
}

export interface KillFeedEntry {
  id: number;
  killerName: string;
  victimName: string;
  weaponName: string;
  killerIsPlayer: boolean;
  victimIsPlayer: boolean;
  timestamp: number;
}

export interface StormZone3D {
  phase: number;
  currentX: number;
  currentZ: number;
  currentRadius: number;
  targetX: number;
  targetZ: number;
  targetRadius: number;
  startX: number;
  startZ: number;
  startRadius: number;
  state: 'WAITING' | 'SHRINKING';
  timer: number;
  duration: number;
  damagePerSec: number;
}

export interface MinimapSnapshot {
  playableHalf: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  stormX: number;
  stormZ: number;
  stormRadius: number;
  nextStormX: number;
  nextStormZ: number;
  nextStormRadius: number;
  crates: Array<{ x: number; z: number; isAirdrop: boolean }>;
  pingEnemies: Array<{ x: number; z: number; age: number }>;
  allies: Array<{ x: number; z: number; name: string; alive: boolean }>;
}

export interface SquadHudEntry {
  id: number;
  name: string;
  hp: number;
  maxHp: number;
  armor: number;
  alive: boolean;
  isLocal: boolean;
  isHuman: boolean;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  aliveCount: number;
  totalCombatants: number;
  kills: number;
  damageDealt: number;
  medkits: number;
  grenades: number;
  glooWalls: number;
  matchPhase: MatchPhase;
  phaseTimer: number;
  altitudeMeters: number;
  parachuteDeployed: boolean;
  canOpenParachute: boolean;
  playersInPlane: number;
  activeScope: ScopeId;
  weapons: Array<{
    slot: 0 | 1 | 2;
    id: WeaponId | null;
    name: string;
    shortName: string;
    ammoInMag: number;
    magSize: number;
    reserveAmmo: number;
    color: string;
    scope: ScopeId;
  }>;
  activeSlot: 0 | 1 | 2;
  isReloading: boolean;
  reloadProgress: number;
  isHealing: boolean;
  healProgress: number;
  dashReadyRatio: number;
  isSprinting: boolean;
  isAds: boolean;
  pointerLocked: boolean;
  inStorm: boolean;
  stormPhase: number;
  stormState: 'WAITING' | 'SHRINKING';
  stormTimer: number;
  interactPrompt: string | null;
  killFeed: KillFeedEntry[];
  announcement: string | null;
  hitmarkerActive: boolean;
  hitmarkerKill: boolean;
  hitmarkerHeadshot: boolean;
  aimLocked: boolean;
  aimTargetDist: number | null;
  damageFlash: number;
  squadMembers: SquadHudEntry[];
  minimap: MinimapSnapshot;
}

export interface MatchSummary {
  won: boolean;
  placement: number;
  totalCombatants: number;
  kills: number;
  damageDealt: number;
  accuracy: number;
  survivalSeconds: number;
  eliminatedBy: string | null;
  vrDelta: number;
  previousVr: number;
  newVr: number;
  difficulty: Difficulty;
}

export interface RankTier {
  name: string;
  minVr: number;
  color: string;
  accentHex: string;
}

export interface CareerStats {
  vr: number;
  matchesPlayed: number;
  wins: number;
  totalKills: number;
  bestPlacement: number | null;
  highestKills: number;
}

export type PlayerOnlineStatus = 'online' | 'in_lobby' | 'in_match' | 'offline';

export interface PlayerProfile {
  uid: string;
  callsign: string;
  friendCode: string;
  outfitId: OutfitId;
  vr: number;
  wins: number;
  kills: number;
  status: PlayerOnlineStatus;
  isPublic: boolean;
}

export interface FriendRecord {
  pairId: string;
  friendUid: string;
  callsign: string;
  friendCode: string;
  outfitId: OutfitId;
  vr: number;
  wins: number;
  kills: number;
  status: PlayerOnlineStatus;
  isOnlineLive: boolean;
  relation: 'friend' | 'incoming' | 'outgoing';
}

export interface SquadMember {
  uid: string;
  callsign: string;
  friendCode: string;
  outfitId: OutfitId;
  isLeader: boolean;
  isAi?: boolean;
}

export interface SquadState {
  squadId: string;
  code: string;
  leaderUid: string;
  difficulty: Difficulty;
  fillAiAllies: boolean;
  members: SquadMember[];
}

export interface SquadInvite {
  squadId: string;
  code: string;
  fromUid: string;
  fromCallsign: string;
  fromOutfit: OutfitId;
}

