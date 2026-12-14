import { PLAYABLE_HALF, TOTAL_COMBATANTS } from './constants';
import { ObstacleKind, ScopeId, WeaponId } from './types';

export interface MapColliderBlueprint {
  kind: ObstacleKind;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  radius?: number;
  rotY: number;
  destructible: boolean;
  hp: number;
}

export interface MapCrateBlueprint {
  x: number;
  z: number;
  isAirdrop: boolean;
}

export interface MapLootBlueprint {
  x: number;
  z: number;
  kind: 'weapon' | 'armor' | 'medkit' | 'grenade' | 'gloo_wall' | 'scope';
  weaponId?: WeaponId;
  scopeId?: ScopeId;
  amount: number;
}

export interface MapPropInstance {
  x: number;
  z: number;
  scale: number;
  rotY: number;
}

export interface ArenaMap3DData {
  colliders: MapColliderBlueprint[];
  crates: MapCrateBlueprint[];
  loot: MapLootBlueprint[];
  trees: MapPropInstance[];
  rocks: MapPropInstance[];
  spawnPoints: Array<{ x: number; z: number }>;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function generateArenaMap3D(seed: number): ArenaMap3DData {
  const rand = seededRand(seed);
  const colliders: MapColliderBlueprint[] = [];
  const crates: MapCrateBlueprint[] = [];
  const loot: MapLootBlueprint[] = [];
  const trees: MapPropInstance[] = [];
  const rocks: MapPropInstance[] = [];

  const addBox = (
    x: number,
    z: number,
    w: number,
    d: number,
    height: number,
    kind: ObstacleKind,
    rotY = 0,
    destructible = false,
    hp = 9999
  ) => {
    const swap = Math.abs(Math.sin(rotY)) > 0.7;
    colliders.push({
      kind,
      x,
      z,
      halfW: (swap ? d : w) / 2,
      halfD: (swap ? w : d) / 2,
      height,
      rotY,
      destructible,
      hp,
    });
  };

  const addBarrel = (x: number, z: number) => {
    colliders.push({
      kind: 'barrel',
      x,
      z,
      halfW: 0.7,
      halfD: 0.7,
      height: 1.6,
      radius: 0.72,
      rotY: 0,
      destructible: true,
      hp: 45,
    });
  };

  // 1. SECTOR ZERO (Central Helipad at 0,0)
  addBox(0, -24, 7.4, 1.1, 1.4, 'sandbag', 0, true, 160);
  addBox(0, 24, 7.4, 1.1, 1.4, 'sandbag', 0, true, 160);
  addBox(-24, 0, 7.4, 1.1, 1.4, 'sandbag', Math.PI / 2, true, 160);
  addBox(24, 0, 7.4, 1.1, 1.4, 'sandbag', Math.PI / 2, true, 160);
  crates.push({ x: 0, z: 0, isAirdrop: true });
  addBarrel(-15, -14);
  addBarrel(15, 14);

  // 2. NORTH CARGO YARD (z = -95)
  addBox(-34, -96, 5.4, 11.4, 3.2, 'container_red', 0);
  addBox(-14, -104, 5.4, 11.4, 3.2, 'container_olive', Math.PI / 2);
  addBox(12, -92, 5.4, 11.4, 3.2, 'container_slate', 0);
  addBox(32, -105, 5.4, 11.4, 3.2, 'container_red', Math.PI / 2);
  addBox(-22, -78, 5.4, 11.4, 3.2, 'container_slate', Math.PI / 2);
  addBox(22, -74, 5.4, 11.4, 3.2, 'container_olive', 0);
  addBox(0, -118, 4.6, 4.6, 4.5, 'watchtower', 0);
  addBarrel(-6, -86);
  addBarrel(24, -84);
  crates.push({ x: -24, z: -92, isAirdrop: false }, { x: 18, z: -98, isAirdrop: false }, { x: 0, z: -76, isAirdrop: false });

  // 3. WEST BUNKER COMPLEX (x = -98)
  addBox(-98, -24, 9.5, 4.8, 3.2, 'bunker', 0);
  addBox(-98, 24, 9.5, 4.8, 3.2, 'bunker', 0);
  addBox(-114, 0, 9.5, 4.8, 3.2, 'bunker', Math.PI / 2);
  addBox(-82, 0, 7.4, 1.1, 1.4, 'sandbag', Math.PI / 2, true, 160);
  addBox(-74, -16, 4.6, 4.6, 4.5, 'watchtower', 0);
  addBarrel(-92, -10);
  crates.push({ x: -96, z: 4, isAirdrop: false }, { x: -78, z: 20, isAirdrop: false });

  // 4. EAST REFINERY OUTPOST (x = +98)
  addBox(96, -22, 5.4, 11.4, 3.2, 'container_slate', Math.PI / 2);
  addBox(86, 8, 5.4, 11.4, 3.2, 'container_red', 0);
  addBox(112, 10, 5.4, 11.4, 3.2, 'container_olive', 0);
  addBox(98, 30, 9.5, 4.8, 3.2, 'bunker', 0);
  addBarrel(98, -2);
  addBarrel(88, 22);
  crates.push({ x: 98, z: 16, isAirdrop: false }, { x: 108, z: -12, isAirdrop: false });

  // 5. SOUTH MOTOR DEPOT (z = +98)
  addBox(-26, 94, 5.4, 11.4, 3.2, 'container_olive', Math.PI / 2);
  addBox(26, 94, 5.4, 11.4, 3.2, 'container_red', Math.PI / 2);
  addBox(-12, 114, 7.4, 1.1, 1.4, 'sandbag', 0, true, 160);
  addBox(12, 114, 7.4, 1.1, 1.4, 'sandbag', 0, true, 160);
  addBox(0, 82, 4.6, 4.6, 4.5, 'watchtower', 0);
  addBarrel(-10, 98);
  crates.push({ x: 0, z: 102, isAirdrop: true }, { x: -24, z: 108, isAirdrop: false }, { x: 24, z: 108, isAirdrop: false });

  // 6. QUADRANT OUTPOSTS
  const quads = [
    { x: -64, z: -64 },
    { x: 64, z: -64 },
    { x: -64, z: 64 },
    { x: 64, z: 64 },
  ];
  quads.forEach((q, idx) => {
    addBox(q.x, q.z, 5.4, 11.4, 3.2, idx % 2 === 0 ? 'container_olive' : 'container_slate', (idx % 2) * (Math.PI / 2));
    addBox(q.x + (idx % 2 === 0 ? 10 : -10), q.z + 10, 7.4, 1.1, 1.4, 'sandbag', 0, true, 160);
    addBarrel(q.x - 8, q.z - 8);
    crates.push({ x: q.x + 6, z: q.z - 6, isAirdrop: false });
  });

  // 7. PERIMETER CRATES
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.4;
    crates.push({
      x: Math.cos(a) * 142,
      z: Math.sin(a) * 142,
      isAirdrop: i % 5 === 0,
    });
  }

  // 8. FLOOR LOOT (AK-47, SCAR-L, M1887 Shotgun, AWM Sniper, MP5-X SMG, Gloo Walls, Armor, Medkits, Grenades)
  const floorWeapons: WeaponId[] = [
    'ak47',
    'shotgun',
    'awm',
    'scar',
    'smg',
    'ak47',
    'shotgun',
    'scar',
    'awm',
    'ak47',
    'smg',
    'shotgun',
    'scar',
    'ak47',
    'awm',
    'smg',
    'shotgun',
    'ak47',
    'scar',
    'awm',
    'smg',
    'shotgun',
    'ak47',
    'scar',
  ];

  // Compound & hot-drop ground guns + Gloo Walls near landmarks
  const landmarkLoot: MapLootBlueprint[] = [
    { x: -10, z: -12, kind: 'weapon', weaponId: 'ak47', amount: 1 },
    { x: 11, z: -10, kind: 'weapon', weaponId: 'shotgun', amount: 1 },
    { x: -12, z: 12, kind: 'weapon', weaponId: 'awm', amount: 1 },
    { x: 12, z: 11, kind: 'gloo_wall', amount: 2 },
    { x: -28, z: -88, kind: 'weapon', weaponId: 'ak47', amount: 1 },
    { x: 18, z: -86, kind: 'weapon', weaponId: 'awm', amount: 1 },
    { x: -90, z: 12, kind: 'weapon', weaponId: 'shotgun', amount: 1 },
    { x: 92, z: -10, kind: 'weapon', weaponId: 'scar', amount: 1 },
    { x: 8, z: 92, kind: 'weapon', weaponId: 'ak47', amount: 1 },
    { x: -14, z: 96, kind: 'gloo_wall', amount: 2 },
    { x: -6, z: -15, kind: 'scope', scopeId: '4x', amount: 1 },
    { x: 14, z: 14, kind: 'scope', scopeId: '6x', amount: 1 },
    { x: -18, z: 16, kind: 'scope', scopeId: '8x', amount: 1 },
    { x: 20, z: -14, kind: 'scope', scopeId: '2x', amount: 1 },
  ];
  loot.push(...landmarkLoot);

  const floorScopes: ScopeId[] = ['2x', '4x', '6x', '8x', '4x', '6x', '8x', '2x'];
  for (let i = 0; i < 56; i++) {
    const angle = (i / 56) * Math.PI * 2 + rand() * 0.22;
    const dist = 24 + rand() * 145;
    const lx = Math.cos(angle) * dist;
    const lz = Math.sin(angle) * dist;
    if (i < 24) {
      loot.push({ x: lx, z: lz, kind: 'weapon', weaponId: floorWeapons[i], amount: 1 });
    } else if (i < 33) {
      loot.push({ x: lx, z: lz, kind: 'gloo_wall', amount: 2 });
    } else if (i < 41) {
      loot.push({ x: lx, z: lz, kind: 'scope', scopeId: floorScopes[i - 33], amount: 1 });
    } else if (i < 48) {
      loot.push({ x: lx, z: lz, kind: 'armor', amount: 50 });
    } else if (i < 52) {
      loot.push({ x: lx, z: lz, kind: 'medkit', amount: 1 });
    } else {
      loot.push({ x: lx, z: lz, kind: 'grenade', amount: 1 });
    }
  }

  // 9. INSTANCED PINE TREES & ROCK OUTCROPS
  const clearOfCore = (px: number, pz: number) => {
    if (Math.hypot(px, pz) < 34) return false; // Keep central helipad clear
    if (Math.abs(px) < 10 || Math.abs(pz) < 10) return false; // Keep main road lanes clear
    for (const c of colliders) {
      if (Math.abs(px - c.x) < c.halfW + 4.5 && Math.abs(pz - c.z) < c.halfD + 4.5) return false;
    }
    return true;
  };

  for (let i = 0; i < 110; i++) {
    const px = (rand() - 0.5) * (PLAYABLE_HALF * 2.25);
    const pz = (rand() - 0.5) * (PLAYABLE_HALF * 2.25);
    if (clearOfCore(px, pz)) {
      trees.push({
        x: px,
        z: pz,
        scale: 0.85 + rand() * 0.3, // ±15% natural variation
        rotY: rand() * Math.PI * 2,
      });
    }
  }

  for (let i = 0; i < 70; i++) {
    const px = (rand() - 0.5) * (PLAYABLE_HALF * 2.15);
    const pz = (rand() - 0.5) * (PLAYABLE_HALF * 2.15);
    if (clearOfCore(px, pz)) {
      const scale = 0.85 + rand() * 0.3;
      rocks.push({
        x: px,
        z: pz,
        scale,
        rotY: rand() * Math.PI * 2,
      });
      // Add solid collision cylinder for boulders inside playable bounds
      if (Math.abs(px) < PLAYABLE_HALF && Math.abs(pz) < PLAYABLE_HALF) {
        colliders.push({
          kind: 'rock',
          x: px,
          z: pz,
          halfW: 1.5 * scale,
          halfD: 1.5 * scale,
          height: 1.8 * scale,
          radius: 1.45 * scale,
          rotY: 0,
          destructible: false,
          hp: 9999,
        });
      }
    }
  }

  // 10. 35 BALANCED STAGGERED RING SPAWN POINTS
  const spawnPoints: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < TOTAL_COMBATANTS; i++) {
    const angle = (i / TOTAL_COMBATANTS) * Math.PI * 2 + (rand() - 0.5) * 0.08;
    const ringBias = i % 2 === 0 ? 148 : 114;
    const dist = ringBias + rand() * 24;
    let sx = Math.cos(angle) * dist;
    let sz = Math.sin(angle) * dist;
    // Nudge clear of any box collider
    for (let attempt = 0; attempt < 6; attempt++) {
      let hit = false;
      for (const c of colliders) {
        if (Math.abs(sx - c.x) < c.halfW + 2.5 && Math.abs(sz - c.z) < c.halfD + 2.5) {
          hit = true;
          sx *= 0.92;
          sz *= 0.92;
          break;
        }
      }
      if (!hit) break;
    }
    spawnPoints.push({ x: sx, z: sz });
  }

  return { colliders, crates, loot, trees, rocks, spawnPoints };
}
