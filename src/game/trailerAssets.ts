import * as THREE from 'three';

export interface SkinPalette {
  name: string;
  suit: number;
  armor: number;
  accent: number;
}

export const SQUAD_SKINS: SkinPalette[] = [
  { name: 'Apex Vanguard', suit: 0x1e293b, armor: 0x0f172a, accent: 0xf59e0b },
  { name: 'Crimson Specter', suit: 0x3b1818, armor: 0x1c1917, accent: 0xef4444 },
  { name: 'Cobalt Recon', suit: 0x172554, armor: 0x1e293b, accent: 0x38bdf8 },
  { name: 'Jade Striker', suit: 0x14332a, armor: 0x1c2621, accent: 0x10b981 },
];

export type TrailerLootKey =
  | 'assault_rifle'
  | 'ak_rifle'
  | 'm416_rifle'
  | 'scar_rifle'
  | 'awm_sniper'
  | 'kar98k_sniper'
  | 'ump_smg'
  | 'mp5_smg'
  | 'shotgun'
  | 'pistol'
  | 'grenade'
  | 'smoke_grenade'
  | 'medkit'
  | 'helmet'
  | 'armor_vest';

export interface TrailerLootSpec {
  key: TrailerLootKey;
  label: string;
  category: string;
  color: number;
}

export const TRAILER_LOOT_ITEMS: TrailerLootSpec[] = [
  { key: 'assault_rifle', label: 'Assault Rifle', category: 'Primary', color: 0xf59e0b },
  { key: 'ak_rifle', label: 'AK-Style Rifle', category: '7.62mm', color: 0xd97706 },
  { key: 'm416_rifle', label: 'M416-Style Rifle', category: '5.56mm', color: 0xfbbf24 },
  { key: 'scar_rifle', label: 'SCAR-Style Rifle', category: 'Tactical', color: 0xeab308 },
  { key: 'awm_sniper', label: 'AWM-Style Sniper Rifle', category: 'Marksman', color: 0x10b981 },
  { key: 'kar98k_sniper', label: 'Kar98k-Style Sniper Rifle', category: 'Bolt Action', color: 0x34d399 },
  { key: 'ump_smg', label: 'UMP-Style SMG', category: 'Submachine', color: 0x38bdf8 },
  { key: 'mp5_smg', label: 'MP5-Style SMG', category: 'Close Range', color: 0x0ea5e9 },
  { key: 'shotgun', label: 'Combat Shotgun', category: '12-Gauge', color: 0xfb7185 },
  { key: 'pistol', label: 'Tactical Pistol', category: 'Sidearm', color: 0x94a3b8 },
  { key: 'grenade', label: 'Frag Grenades', category: 'Ordnance', color: 0xf97316 },
  { key: 'smoke_grenade', label: 'Smoke Grenades', category: 'Tactical', color: 0xcbd5e1 },
  { key: 'medkit', label: 'Med Kits', category: 'Medical', color: 0x22c55e },
  { key: 'helmet', label: 'Level-3 Helmet', category: 'Armor', color: 0x60a5fa },
  { key: 'armor_vest', label: 'Tactical Armor Vest', category: 'Armor', color: 0x3b82f6 },
];

export interface TrailerOperatorRig {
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
}

export function createStyledOperator(skin: SkinPalette): TrailerOperatorRig {
  const root = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: skin.suit, roughness: 0.72, metalness: 0.15 });
  const armorMat = new THREE.MeshStandardMaterial({ color: skin.armor, roughness: 0.36, metalness: 0.58 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: skin.accent,
    emissive: skin.accent,
    emissiveIntensity: 0.7,
    roughness: 0.25,
    metalness: 0.65,
  });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.28, metalness: 0.85 });

  const hips = new THREE.Group();
  hips.position.y = 0.94;
  root.add(hips);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.28), suitMat);
  pelvis.castShadow = true;
  hips.add(pelvis);

  const makeLeg = (xOff: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff, -0.04, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.48, 0.21), suitMat);
    thigh.position.y = -0.24;
    thigh.castShadow = true;
    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.14, 0.23), armorMat);
    knee.position.set(0, -0.45, 0.02);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.42, 0.21), armorMat);
    boot.position.y = -0.68;
    boot.castShadow = true;
    leg.add(thigh, knee, boot);
    hips.add(leg);
    return leg;
  };
  const leftLeg = makeLeg(-0.14);
  const rightLeg = makeLeg(0.14);

  const torso = new THREE.Group();
  torso.position.y = 0.12;
  hips.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.32), suitMat);
  chest.position.y = 0.28;
  chest.castShadow = true;
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.44, 0.38), armorMat);
  vest.position.y = 0.31;
  vest.castShadow = true;
  const chestCore = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.4), accentMat);
  chestCore.position.y = 0.36;
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.42, 0.2), armorMat);
  pack.position.set(0, 0.32, -0.26);
  pack.castShadow = true;

  const lShoulder = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.26), armorMat);
  lShoulder.position.set(-0.36, 0.48, 0);
  const rShoulder = lShoulder.clone();
  rShoulder.position.x = 0.36;
  torso.add(chest, vest, chestCore, pack, lShoulder, rShoulder);

  const head = new THREE.Group();
  head.position.y = 0.62;
  torso.add(head);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), armorMat);
  helmet.scale.set(1, 1.06, 1.1);
  helmet.position.y = 0.18;
  helmet.castShadow = true;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.09, 0.15), accentMat);
  visor.position.set(0, 0.18, 0.16);
  head.add(helmet, visor);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.36, 0.46, 0.02);
  const lArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.14), suitMat);
  lArmMesh.position.set(0, -0.2, 0.12);
  lArmMesh.rotation.x = -0.85;
  leftArm.add(lArmMesh);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.36, 0.46, 0.02);
  const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.14), suitMat);
  rArmMesh.position.set(0, -0.2, 0.14);
  rArmMesh.rotation.x = -1.05;
  rightArm.add(rArmMesh);
  torso.add(leftArm, rightArm);

  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0.24, 0.34, 0.32);
  torso.add(weaponGroup);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.58), gunMat);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.5, 8), gunMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.03, 0.46);
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.1), armorMat);
  mag.position.set(0, -0.15, 0.08);
  mag.rotation.x = 0.22;
  const optic = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.2), accentMat);
  optic.position.set(0, 0.11, -0.02);
  weaponGroup.add(receiver, barrel, mag, optic);

  const flashGeo = new THREE.ConeGeometry(0.18, 0.48, 6);
  flashGeo.rotateX(Math.PI / 2);
  const muzzleFlash = new THREE.Mesh(
    flashGeo,
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.92 })
  );
  muzzleFlash.position.set(0, 0.03, 0.85);
  muzzleFlash.visible = false;
  weaponGroup.add(muzzleFlash);

  return { root, hips, torso, head, leftLeg, rightLeg, leftArm, rightArm, weaponGroup, muzzleFlash };
}

// Composite 10-part Military Transport Aircraft
export function createTransportPlane(): { group: THREE.Group; propellers: THREE.Mesh[] } {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.45, metalness: 0.65 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.35, metalness: 0.8 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.5,
    roughness: 0.3,
  });

  // Main fuselage
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.4, 24, 14), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  group.add(fuselage);

  // Nose cone & cockpit glass
  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.6, 5.2, 14), hullMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 14.5;
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 2.4), darkMat);
  cockpit.position.set(0, 1.3, 11.4);
  group.add(nose, cockpit);

  // Swept main wings
  const wing = new THREE.Mesh(new THREE.BoxGeometry(30, 0.48, 5.2), hullMat);
  wing.position.set(0, 1.2, 1.5);
  wing.castShadow = true;
  group.add(wing);

  // Tail vertical & horizontal stabilizers
  const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.6, 4.2), hullMat);
  vTail.position.set(0, 3.8, -10.5);
  const hTail = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.38, 2.6), hullMat);
  hTail.position.set(0, 1.5, -11.2);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 4.3), stripeMat);
  stripe.position.set(0, 5.2, -10.5);
  group.add(vTail, hTail, stripe);

  // Open rear cargo ramp
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.28, 4.5), darkMat);
  ramp.position.set(0, -1.6, -12.6);
  ramp.rotation.x = 0.42;
  group.add(ramp);

  // 4 Wing-mounted turboprop nacelles + spinning props
  const propellers: THREE.Mesh[] = [];
  const podXs = [-10.5, -5.5, 5.5, 10.5];
  for (const px of podXs) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.58, 3.8, 10), darkMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(px, 0.5, 3.4);
    group.add(pod);

    const prop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 0.1), stripeMat);
    prop.position.set(px, 0.5, 5.4);
    group.add(prop);
    propellers.push(prop);
  }

  return { group, propellers };
}

// Stylish tactical parachute canopy + suspension cords
export function createParachuteRig(): THREE.Group {
  const group = new THREE.Group();
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.65,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });
  const cordMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0 });

  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(3.2, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.46),
    canopyMat
  );
  canopy.scale.set(1.25, 0.65, 0.9);
  canopy.position.y = 4.2;
  canopy.castShadow = true;

  const centerBand = new THREE.Mesh(
    new THREE.SphereGeometry(3.24, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.22),
    trimMat
  );
  centerBand.scale.set(1.25, 0.65, 0.9);
  centerBand.position.y = 4.2;
  group.add(canopy, centerBand);

  // 4 suspension lines down to operator shoulders
  const lineAnchors = [
    [-2.4, 3.8, -1.1],
    [2.4, 3.8, -1.1],
    [-2.4, 3.8, 1.1],
    [2.4, 3.8, 1.1],
  ];
  for (const [ax, ay, az] of lineAnchors) {
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(ax, ay, az),
      new THREE.Vector3(ax > 0 ? 0.25 : -0.25, 1.45, 0),
    ]);
    group.add(new THREE.Line(lineGeo, cordMat));
  }

  return group;
}

// Distinct 3D Loot Pedestal Model for Scene 4 showcase
export function createTrailerLootPedestal(spec: TrailerLootSpec): THREE.Group {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x18202c, roughness: 0.45, metalness: 0.65 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: spec.color,
    emissive: spec.color,
    emissiveIntensity: 0.65,
    roughness: 0.28,
    metalness: 0.72,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a26, roughness: 0.75, metalness: 0.1 });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.3, metalness: 0.85 });

  // Glowing floor ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.6, 20),
    new THREE.MeshBasicMaterial({ color: spec.color, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  group.add(ring);

  const item = new THREE.Group();
  item.position.y = 0.65;
  group.add(item);

  if (spec.key === 'helmet') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), glowMat);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.24), baseMat);
    visor.position.set(0, -0.03, 0.18);
    item.add(dome, visor);
  } else if (spec.key === 'armor_vest') {
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, 0.28), glowMat);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.32), baseMat);
    item.add(vest, plate);
  } else if (spec.key === 'medkit') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.36, 0.44), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }));
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.1), glowMat);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.38, 0.3), glowMat);
    item.add(box, crossH, crossV);
  } else if (spec.key === 'grenade' || spec.key === 'smoke_grenade') {
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.36, 12),
      spec.key === 'smoke_grenade' ? new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5 }) : glowMat
    );
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.18), baseMat);
    cap.position.y = 0.2;
    item.add(cyl, cap);
  } else {
    // Detailed distinct weapon silhouettes (Snipers longer w/ scope, AK wood stock, Shotguns pump, SMG compact, Pistol short)
    const isSniper = spec.key === 'awm_sniper' || spec.key === 'kar98k_sniper';
    const isSmg = spec.key === 'ump_smg' || spec.key === 'mp5_smg';
    const isPistol = spec.key === 'pistol';
    const isAk = spec.key === 'ak_rifle' || spec.key === 'kar98k_sniper';

    const bodyLen = isSniper ? 1.05 : isPistol ? 0.36 : isSmg ? 0.58 : 0.78;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, bodyLen), gunMat);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, isSniper ? 0.75 : isPistol ? 0.2 : 0.45, 8), gunMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, bodyLen * 0.55);
    const accent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, bodyLen * 0.45), glowMat);
    accent.position.set(0, 0.09, 0);
    item.add(body, barrel, accent);

    if (!isPistol) {
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 0.28), isAk ? woodMat : baseMat);
      stock.position.set(0, -0.02, -bodyLen * 0.5 - 0.08);
      item.add(stock);
    }
    if (isSniper) {
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.36, 10), glowMat);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0, 0.15, 0.05);
      item.add(scope);
    }
  }

  return group;
}

// Composite 6-part Armored Tactical 4x4 Vehicle for Scene 5 Combat
export function createArmoredBuggy(): { group: THREE.Group; wheels: THREE.Mesh[] } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3f4936, roughness: 0.58, metalness: 0.42 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.35, metalness: 0.78 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.88, metalness: 0.1 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 4.6), bodyMat);
  chassis.position.y = 0.95;
  chassis.castShadow = true;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 2.2), steelMat);
  cab.position.set(0, 1.75, -0.2);
  cab.castShadow = true;
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 8), steelMat);
  turret.rotation.x = Math.PI / 2;
  turret.position.set(0, 2.35, 0.6);
  group.add(chassis, cab, turret);

  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.42, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelPos = [
    [-1.25, 0.55, 1.5],
    [1.25, 0.55, 1.5],
    [-1.25, 0.55, -1.5],
    [1.25, 0.55, -1.5],
  ];
  for (const [wx, wy, wz] of wheelPos) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }

  return { group, wheels };
}
