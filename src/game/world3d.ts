import * as THREE from 'three';
import { PLAYABLE_HALF, SCOPES, TERRAIN_SIZE, WEAPONS } from './constants';
import { OUTFITS } from './outfits';
import { LootKind, OperatorRig, OutfitSpec, ScopeId, WeaponId } from './types';

// Continuous rolling 3D terrain heightfield (Sector Zero central plateau + rolling ridges + outer mountains)
export function groundHeightAt(x: number, z: number): number {
  const distCenter = Math.hypot(x, z);
  // Central helipad plateau is smooth & level
  const plateauBlend = THREE.MathUtils.smoothstep(distCenter, 26, 62);

  // Rolling hills inside playable arena
  const hill1 = Math.sin(x * 0.022) * Math.cos(z * 0.022) * 3.4;
  const hill2 = Math.sin(x * 0.048 + 1.2) * Math.sin(z * 0.041 - 0.7) * 1.45;
  const roadFlatten =
    Math.min(Math.abs(x), Math.abs(z)) < 9
      ? THREE.MathUtils.smoothstep(Math.min(Math.abs(x), Math.abs(z)), 4, 11)
      : 1;

  let h = (hill1 + hill2) * plateauBlend * (0.25 + 0.75 * roadFlatten);

  // Natural mountain rim beyond playable perimeter so world never looks like a floating box
  if (distCenter > PLAYABLE_HALF - 8) {
    const rim = THREE.MathUtils.smoothstep(distCenter, PLAYABLE_HALF - 8, PLAYABLE_HALF + 78);
    const ridgeNoise = 0.65 + 0.35 * Math.sin(x * 0.06 + z * 0.04);
    h += rim * rim * 28 * ridgeNoise;
  }

  return h;
}

export function createTerrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2d372b';
  ctx.fillRect(0, 0, 512, 512);

  // Organic soil & grass variation speckles
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 1 + Math.random() * 3;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(54, 68, 48, 0.35)' : 'rgba(28, 34, 26, 0.35)';
    ctx.fillRect(x, y, s, s);
  }

  // Subtle tactical grid overlay
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  for (let g = 0; g <= 512; g += 64) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 512);
    ctx.moveTo(0, g);
    ctx.lineTo(512, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createHelipadTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#28303b';
  ctx.fillRect(0, 0, 512, 512);

  // Concrete wear
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }

  // Amber landing circle
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(256, 256, 200, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
  ctx.lineWidth = 6;
  ctx.setLineDash([24, 18]);
  ctx.beginPath();
  ctx.arc(256, 256, 165, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Helipad H
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(184, 152, 28, 208);
  ctx.fillRect(300, 152, 28, 208);
  ctx.fillRect(184, 242, 144, 28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTerrainMesh(maxAnisotropy: number): THREE.Group {
  const group = new THREE.Group();
  const segs = 128;
  const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color('#2d3a2c');
  const cRoad = new THREE.Color('#272e38');
  const cDirt = new THREE.Color('#473e31');
  const cRock = new THREE.Color('#3b4048');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vz = pos.getZ(i);
    const vy = groundHeightAt(vx, vz);
    pos.setY(i, vy);

    const dist = Math.hypot(vx, vz);
    const onRoad = (Math.abs(vx) < 7.5 || Math.abs(vz) < 7.5) && dist < PLAYABLE_HALF;
    if (dist > PLAYABLE_HALF - 4) {
      tmp.copy(cRock).lerp(cDirt, Math.min(1, (vy - 2) * 0.08));
    } else if (onRoad) {
      tmp.copy(cRoad);
    } else if (vy > 2.2) {
      tmp.copy(cGrass).lerp(cDirt, 0.55);
    } else {
      tmp.copy(cGrass);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: createTerrainTexture(maxAnisotropy),
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.04,
  });

  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;
  group.add(terrain);

  // Central Sector Zero Helipad disk (offset +0.04 on Y to avoid Z-fighting)
  const padGeo = new THREE.CircleGeometry(24, 48);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({
    map: createHelipadTexture(maxAnisotropy),
    roughness: 0.78,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const pad = new THREE.Mesh(padGeo, padMat);
  pad.position.y = groundHeightAt(0, 0) + 0.05;
  pad.receiveShadow = true;
  group.add(pad);

  return group;
}

// Composite multi-layered articulated 3D tactical operator with realistic dressing
export function createOperatorRig(isPlayer: boolean, outfit?: OutfitSpec): OperatorRig {
  const root = new THREE.Group();
  const hitMaterials: THREE.MeshStandardMaterial[] = [];

  const o: OutfitSpec = outfit || (isPlayer ? OUTFITS[0] : OUTFITS[2]);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: o.jacket,
    roughness: 0.78,
    metalness: 0.08,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: o.pants,
    roughness: 0.84,
    metalness: 0.05,
  });
  const vestMat = new THREE.MeshStandardMaterial({
    color: o.vest,
    roughness: 0.45,
    metalness: 0.42,
  });
  const pouchMat = new THREE.MeshStandardMaterial({
    color: o.pouches,
    roughness: 0.72,
    metalness: 0.14,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: o.helmet,
    roughness: 0.36,
    metalness: 0.55,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? o.visor : 0xef4444,
    emissive: isPlayer ? o.visor : 0xef4444,
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.65,
  });
  const gunMetalMat = new THREE.MeshStandardMaterial({
    color: 0x161a20,
    roughness: 0.28,
    metalness: 0.86,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: o.boots,
    roughness: 0.88,
    metalness: 0.12,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: o.skinTone,
    roughness: 0.68,
    metalness: 0.04,
  });
  hitMaterials.push(jacketMat, vestMat);

  // Hips / pelvis pivot at y=0.94
  const hips = new THREE.Group();
  hips.position.y = 0.94;
  root.add(hips);

  const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.29), pantsMat);
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  // Tactical Utility Belt + Buckle + Right-Thigh Holster
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.09, 0.33), bootMat);
  belt.position.y = 0.08;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.095, 0.35), gunMetalMat);
  buckle.position.y = 0.08;
  hips.add(belt, buckle);

  // Left & Right Legs (cargo pockets, knee pads, combat boots with soles)
  const buildLeg = (xOffset: number, hasHolster: boolean) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOffset, -0.04, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.48, 0.22), pantsMat);
    thigh.position.y = -0.24;
    thigh.castShadow = true;
    const cargoPocket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.17), pouchMat);
    cargoPocket.position.set(xOffset < 0 ? -0.1 : 0.1, -0.25, 0);
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.15, 0.25), vestMat);
    kneePad.position.set(0, -0.45, 0.02);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.36, 0.19), pantsMat);
    shin.position.y = -0.64;
    shin.castShadow = true;
    const bootUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.24), bootMat);
    bootUpper.position.set(0, -0.8, 0.03);
    bootUpper.castShadow = true;
    const bootSole = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.06, 0.27), gunMetalMat);
    bootSole.position.set(0, -0.88, 0.04);
    legGroup.add(thigh, cargoPocket, kneePad, shin, bootUpper, bootSole);

    if (hasHolster) {
      const holster = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.14), bootMat);
      holster.position.set(0.11, -0.22, 0.02);
      legGroup.add(holster);
    }

    hips.add(legGroup);
    return legGroup;
  };
  const leftLeg = buildLeg(-0.14, false);
  const rightLeg = buildLeg(0.14, true);

  // Torso (tactical jacket + collar + armored vest + 3 front mag pouches + backpack + radio antenna)
  const torso = new THREE.Group();
  torso.position.y = 0.12;
  hips.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.33), jacketMat);
  chest.position.y = 0.28;
  chest.castShadow = true;
  torso.add(chest);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.12, 12), pouchMat);
  collar.position.y = 0.57;
  torso.add(collar);

  const armorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.45, 0.38), vestMat);
  armorPlate.position.y = 0.31;
  armorPlate.castShadow = true;
  torso.add(armorPlate);

  // 3 Front Tactical Rifle Magazine Pouches on chest rig
  for (let p = -1; p <= 1; p++) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.08), pouchMat);
    pouch.position.set(p * 0.14, 0.2, 0.21);
    torso.add(pouch);
  }

  // Tactical Backpack + Rolled Bedroll + Comms Antenna
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.22), pouchMat);
  backpack.position.set(0, 0.32, -0.27);
  backpack.castShadow = true;
  const packStrapL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.46, 0.42), bootMat);
  packStrapL.position.set(-0.18, 0.34, -0.02);
  const packStrapR = packStrapL.clone();
  packStrapR.position.x = 0.18;
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.48, 6), gunMetalMat);
  antenna.position.set(-0.15, 0.68, -0.32);
  torso.add(backpack, packStrapL, packStrapR, antenna);

  // Shoulder Pauldrons
  const leftShoulder = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.28), vestMat);
  leftShoulder.position.set(-0.36, 0.48, 0);
  const rightShoulder = leftShoulder.clone();
  rightShoulder.position.x = 0.36;
  torso.add(leftShoulder, rightShoulder);

  // Head + Neck + Face/Balaclava + Ballistic Helmet + Visor + NVG Mount
  const head = new THREE.Group();
  head.position.y = 0.62;
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.14, 10), skinMat);
  neck.position.y = 0.04;
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 12), skinMat);
  face.position.y = 0.16;
  const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.14, 12), bootMat);
  mask.position.set(0, 0.11, 0.02);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.215, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), helmetMat);
  helmet.scale.set(1.02, 1.04, 1.1);
  helmet.position.y = 0.18;
  helmet.castShadow = true;
  const visorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.075, 0.14), accentMat);
  visorMesh.position.set(0, 0.19, 0.155);
  const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.09), gunMetalMat);
  nvgMount.position.set(0, 0.28, 0.19);
  head.add(neck, face, mask, helmet, visorMesh, nvgMount);

  // Arms + Forearm Guards + Tactical Gloves
  const buildArm = (xOffset: number, rotX: number) => {
    const arm = new THREE.Group();
    arm.position.set(xOffset, 0.46, 0.02);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.34, 0.15), jacketMat);
    sleeve.position.set(0, -0.14, 0.08);
    sleeve.rotation.x = rotX;
    sleeve.castShadow = true;
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.14), bootMat);
    glove.position.set(0, -0.32, 0.22);
    glove.rotation.x = rotX;
    arm.add(sleeve, glove);
    torso.add(arm);
    return arm;
  };
  const leftArm = buildArm(-0.36, -0.88);
  const rightArm = buildArm(0.36, -1.08);

  // Weapon Group attached to torso/arms facing +Z forward
  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0.24, 0.34, 0.32);
  torso.add(weaponGroup);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.56), gunMetalMat);
  receiver.castShadow = true;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.48, 8), gunMetalMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.03, 0.44);
  const magazine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.1), vestMat);
  magazine.position.set(0, -0.14, 0.08);
  magazine.rotation.x = 0.2;
  const optic = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.18), accentMat);
  optic.position.set(0, 0.1, -0.02);
  weaponGroup.add(receiver, barrel, magazine, optic);

  // Muzzle flash cone
  const flashGeo = new THREE.ConeGeometry(0.16, 0.42, 6);
  flashGeo.rotateX(Math.PI / 2);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.9,
  });
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.position.set(0, 0.03, 0.78);
  muzzleFlash.visible = false;
  weaponGroup.add(muzzleFlash);

  // Tactical Parachute Rig (attached above backpack, shown during PARACHUTE drop)
  const parachuteGroup = new THREE.Group();
  parachuteGroup.position.set(0, 1.45, -0.15);
  parachuteGroup.visible = false;

  const canopyMat = new THREE.MeshStandardMaterial({
    color: isPlayer ? 0xf59e0b : o.visor,
    roughness: 0.55,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const canopyTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.6,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });

  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(2.35, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.44),
    canopyMat
  );
  canopy.scale.set(1.25, 0.65, 0.92);
  canopy.position.y = 2.05;
  canopy.castShadow = true;

  const canopyStripe = new THREE.Mesh(
    new THREE.SphereGeometry(2.38, 16, 8, -0.35, 0.7, 0, Math.PI * 0.44),
    canopyTrimMat
  );
  canopyStripe.scale.set(1.25, 0.65, 0.92);
  canopyStripe.position.y = 2.05;

  const cordMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const cordOffsets: Array<[number, number]> = [
    [-1.65, -0.95],
    [1.65, -0.95],
    [-1.65, 0.95],
    [1.65, 0.95],
  ];
  for (const [cx, cz] of cordOffsets) {
    const len = Math.hypot(cx, 2.35, cz);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 4), cordMat);
    cord.position.set(cx * 0.48, 1.15, cz * 0.48);
    cord.lookAt(cx, 2.3, cz);
    cord.rotateX(Math.PI / 2);
    parachuteGroup.add(cord);
  }
  parachuteGroup.add(canopy, canopyStripe);
  torso.add(parachuteGroup);

  return {
    root,
    hips,
    torso,
    head,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    weaponGroup,
    muzzleFlash,
    visorMesh,
    armorPlate,
    parachuteGroup,
    hitMaterials,
  };
}

// Composite 6-part shipping container (bottom-center pivoted at y=0)
export function createShippingContainer(colorHex: number): THREE.Group {
  const group = new THREE.Group();
  const w = 5.4;
  const h = 3.2;
  const d = 11.4;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.65,
    metalness: 0.35,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e242c,
    roughness: 0.42,
    metalness: 0.72,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Corner steel frame posts + top beams
  const postGeo = new THREE.BoxGeometry(0.26, h + 0.06, 0.26);
  const corners = [
    [-w / 2 + 0.1, -d / 2 + 0.1],
    [w / 2 - 0.1, -d / 2 + 0.1],
    [-w / 2 + 0.1, d / 2 - 0.1],
    [w / 2 - 0.1, d / 2 - 0.1],
  ];
  for (const [cx, cz] of corners) {
    const post = new THREE.Mesh(postGeo, frameMat);
    post.position.set(cx, h / 2, cz);
    post.castShadow = true;
    group.add(post);
  }

  // Corrugated roof ribs
  const ribGeo = new THREE.BoxGeometry(w + 0.08, 0.1, 0.35);
  for (let rz = -d / 2 + 1.2; rz <= d / 2 - 1.2; rz += 1.5) {
    const rib = new THREE.Mesh(ribGeo, bodyMat);
    rib.position.set(0, h + 0.03, rz);
    group.add(rib);
  }

  return group;
}

// Composite 5-part concrete bunker
export function createBunkerMesh(): THREE.Group {
  const group = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.88,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x262d36,
    roughness: 0.55,
    metalness: 0.45,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(9.2, 2.7, 4.4), concreteMat);
  base.position.y = 1.35;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.45, 5.0), trimMat);
  roof.position.y = 2.85;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  const parapet = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.35, 0.35), concreteMat);
  parapet.position.set(0, 3.2, 2.25);
  const parapetBack = parapet.clone();
  parapetBack.position.z = -2.25;
  group.add(parapet, parapetBack);

  return group;
}

// Composite sandbag wall
export function createSandbagWall(): THREE.Group {
  const group = new THREE.Group();
  const bagMat = new THREE.MeshStandardMaterial({
    color: 0x8b7759,
    roughness: 0.92,
    metalness: 0.02,
  });
  const bagGeo = new THREE.BoxGeometry(1.45, 0.48, 0.95);
  for (let row = 0; row < 3; row++) {
    const count = row === 1 ? 4 : 5;
    for (let i = 0; i < count; i++) {
      const bag = new THREE.Mesh(bagGeo, bagMat);
      const offset = (i - (count - 1) / 2) * 1.48;
      bag.position.set(offset, 0.24 + row * 0.45, (row % 2) * 0.05);
      bag.castShadow = true;
      bag.receiveShadow = true;
      group.add(bag);
    }
  }
  return group;
}

// Composite watchtower (7 parts)
export function createWatchtowerMesh(): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.65 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.8, metalness: 0.2 });

  const legGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8);
  const offsets = [
    [-1.9, -1.9],
    [1.9, -1.9],
    [-1.9, 1.9],
    [1.9, 1.9],
  ];
  for (const [lx, lz] of offsets) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx, 3.1, lz);
    leg.castShadow = true;
    group.add(leg);
  }

  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.35, 4.6), deckMat);
  deck.position.y = 4.2;
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.4, 4), steelMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 6.9;
  roof.castShadow = true;
  group.add(roof);

  return group;
}

// Composite explosive fuel barrel
export function createBarrelMesh(): THREE.Group {
  const group = new THREE.Group();
  const drumMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.42,
    metalness: 0.55,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.38,
    metalness: 0.45,
  });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.55, 14), drumMat);
  body.position.y = 0.775;
  body.castShadow = true;
  body.receiveShadow = true;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.67, 0.67, 0.28, 14), stripeMat);
  band.position.y = 0.85;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.05, 8, 16), stripeMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.52;
  group.add(body, band, rim);
  return group;
}

// Composite tactical loot crate (or golden airdrop)
export function createCrateMesh(isAirdrop: boolean): { group: THREE.Group; beacon: THREE.Mesh } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: isAirdrop ? 0x92400e : 0x1e3a5f,
    roughness: 0.5,
    metalness: 0.4,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isAirdrop ? 0xf59e0b : 0x38bdf8,
    emissive: isAirdrop ? 0xd97706 : 0x0284c7,
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.75,
  });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.15, 1.7), bodyMat);
  box.position.y = 0.575;
  box.castShadow = true;
  box.receiveShadow = true;
  const strap1 = new THREE.Mesh(new THREE.BoxGeometry(1.76, 1.2, 0.24), trimMat);
  strap1.position.y = 0.58;
  const strap2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.2, 1.76), trimMat);
  strap2.position.y = 0.58;

  // Vertical signal beacon
  const beaconMat = new THREE.MeshBasicMaterial({
    color: isAirdrop ? 0xfbbf24 : 0x38bdf8,
    transparent: true,
    opacity: isAirdrop ? 0.35 : 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.65, isAirdrop ? 24 : 8, 12, 1, true), beaconMat);
  beacon.position.y = isAirdrop ? 12 : 4;

  group.add(box, strap1, strap2, beacon);
  return { group, beacon };
}

// Composite ground loot pickup mesh with distinct 3D weapon silhouettes & optical scopes
export function createLootMesh(kind: LootKind, weaponId?: WeaponId, scopeId?: ScopeId): THREE.Group {
  const group = new THREE.Group();
  let accentHex = 0x38bdf8;
  if (kind === 'weapon' && weaponId) {
    accentHex = new THREE.Color(WEAPONS[weaponId].color).getHex();
  } else if (kind === 'scope' && scopeId) {
    accentHex = new THREE.Color(SCOPES[scopeId].color).getHex();
  } else if (kind === 'medkit') {
    accentHex = 0x10b981;
  } else if (kind === 'grenade') {
    accentHex = 0xfb923c;
  } else if (kind === 'gloo_wall') {
    accentHex = 0x22d3ee;
  }

  const ringMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.74, 22), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  const gunMetal = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.32,
    metalness: 0.85,
  });
  const itemMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.42,
    roughness: 0.32,
    metalness: 0.58,
  });

  if (kind === 'weapon') {
    const gun = new THREE.Group();
    gun.position.y = 0.56;
    gun.rotation.z = 0.16;

    if (weaponId === 'ak47') {
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.58, metalness: 0.12 });
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.62), gunMetal);
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.34), woodMat);
      stock.position.set(0, -0.04, -0.42);
      stock.rotation.x = 0.15;
      const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.13, 0.3), woodMat);
      handguard.position.set(0, 0.01, 0.34);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.56, 8), gunMetal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.03, 0.54);
      const bananaMag = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.32, 0.11), itemMat);
      bananaMag.position.set(0, -0.2, 0.12);
      bananaMag.rotation.x = -0.35;
      gun.add(receiver, stock, handguard, barrel, bananaMag);
    } else if (weaponId === 'awm') {
      const oliveMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.45, metalness: 0.32 });
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.17, 0.92), oliveMat);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.9, 8), gunMetal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.04, 0.72);
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.14), itemMat);
      brake.position.set(0, 0.04, 1.15);
      const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.42, 10), gunMetal);
      scopeTube.rotation.x = Math.PI / 2;
      scopeTube.position.set(0, 0.16, 0.08);
      const scopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 10), itemMat);
      scopeLens.rotation.x = Math.PI / 2;
      scopeLens.position.set(0, 0.16, 0.28);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.12), gunMetal);
      mag.position.set(0, -0.14, 0.12);
      gun.add(chassis, barrel, brake, scopeTube, scopeLens, mag);
    } else if (weaponId === 'shotgun') {
      const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.62, metalness: 0.1 });
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.44), gunMetal);
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.34), woodMat);
      stock.position.set(0, -0.06, -0.34);
      stock.rotation.x = 0.24;
      const topBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 8), gunMetal);
      topBarrel.rotation.x = Math.PI / 2;
      topBarrel.position.set(0, 0.05, 0.46);
      const underTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.64, 8), itemMat);
      underTube.rotation.x = Math.PI / 2;
      underTube.position.set(0, -0.01, 0.42);
      gun.add(receiver, stock, topBarrel, underTube);
    } else if (weaponId === 'scar') {
      const tanMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.35 });
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.17, 0.72), tanMat);
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.28), tanMat);
      stock.position.set(0, -0.02, -0.45);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.46, 8), gunMetal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.02, 0.54);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.26, 0.11), gunMetal);
      mag.position.set(0, -0.18, 0.12);
      const holo = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.08, 0.14), itemMat);
      holo.position.set(0, 0.12, 0.02);
      gun.add(upper, stock, barrel, mag, holo);
    } else {
      // SMG / MP5-X
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.52), gunMetal);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8), gunMetal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.02, 0.36);
      const mag = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.28, 0.09), itemMat);
      mag.position.set(0, -0.18, 0.1);
      mag.rotation.x = -0.22;
      gun.add(body, barrel, mag);
    }
    group.add(gun);
  } else if (kind === 'scope') {
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.56, 12), gunMetal);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.y = 0.58;
    const frontLens = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12), itemMat);
    frontLens.rotation.x = Math.PI / 2;
    frontLens.position.set(0, 0.58, 0.28);
    const turret = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), itemMat);
    turret.position.set(0, 0.72, 0);
    group.add(scopeTube, frontLens, turret);
  } else if (kind === 'gloo_wall') {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.18, 6), itemMat);
    disc.position.y = 0.56;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), gunMetal);
    core.position.y = 0.72;
    group.add(disc, core);
  } else if (kind === 'armor') {
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.6, 0.28), itemMat);
    vest.position.y = 0.55;
    group.add(vest);
  } else if (kind === 'medkit') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.35, 0.45), itemMat);
    box.position.y = 0.52;
    const crossH = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.06, 0.09),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    crossH.position.y = 0.71;
    const crossV = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.06, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    crossV.position.y = 0.71;
    group.add(box, crossH, crossV);
  } else {
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), itemMat);
    sphere.position.y = 0.52;
    group.add(sphere);
  }

  return group;
}

// Deployable Free Fire-style 3D Gloo Wall cryo shield (3.8m wide x 2.45m tall)
export function createGlooWallMesh(): THREE.Group {
  const group = new THREE.Group();

  const iceMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x0891b2,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.25,
    transparent: true,
    opacity: 0.86,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.78,
  });
  const ribMat = new THREE.MeshBasicMaterial({
    color: 0xa5f3fc,
  });

  // Armored ground emitter base
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.32, 0.46), baseMat);
  base.position.y = 0.16;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  // Center cryo wall plate
  const centerWall = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.25, 0.28), iceMat);
  centerWall.position.y = 1.32;
  centerWall.castShadow = true;
  centerWall.receiveShadow = true;
  group.add(centerWall);

  // Angled left & right curved-style wings
  const leftWing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.1, 0.26), iceMat);
  leftWing.position.set(-1.52, 1.24, 0.14);
  leftWing.rotation.y = 0.32;
  leftWing.castShadow = true;

  const rightWing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.1, 0.26), iceMat);
  rightWing.position.set(1.52, 1.24, 0.14);
  rightWing.rotation.y = -0.32;
  rightWing.castShadow = true;
  group.add(leftWing, rightWing);

  // Glowing cyan energy ribs & top cap
  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.08, 0.32), ribMat);
  topTrim.position.y = 2.45;
  group.add(topTrim);

  for (const rx of [-0.75, 0, 0.75]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.15, 0.31), ribMat);
    rib.position.set(rx, 1.32, 0);
    group.add(rib);
  }

  return group;
}

// Detailed 3D Military Transport Airplane with 4 spinning turboprops & open cargo ramp
export function createTransportPlaneMesh(): { group: THREE.Group; propellers: THREE.Object3D[] } {
  const group = new THREE.Group();
  const propellers: THREE.Object3D[] = [];

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.48,
    metalness: 0.55,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.48,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.7,
    roughness: 0.15,
    metalness: 0.9,
  });

  // Main fuselage (oriented along +Z nose)
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 15.5, 14), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.castShadow = true;
  group.add(fuselage);

  // Nose cone + cockpit windshield
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.9, 4.2, 14), hullMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 9.8;
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 1.9), glassMat);
  cockpit.position.set(0, 1.05, 8.2);
  cockpit.rotation.x = 0.25;
  group.add(nose, cockpit);

  // Rear open cargo ramp & interior amber beacon glow
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 3.6), bellyMat);
  ramp.position.set(0, -1.65, -9.0);
  ramp.rotation.x = 0.38;
  const cabinGlow = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.4, 2.6),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
  );
  cabinGlow.position.set(0, -0.35, -7.2);
  group.add(ramp, cabinGlow);

  // High swept wings
  const wingGeo = new THREE.BoxGeometry(24.0, 0.42, 3.6);
  const wings = new THREE.Mesh(wingGeo, hullMat);
  wings.position.set(0, 1.65, 1.0);
  wings.castShadow = true;
  const wingStripeL = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.46, 3.7), stripeMat);
  wingStripeL.position.set(-9.4, 1.65, 1.0);
  const wingStripeR = wingStripeL.clone();
  wingStripeR.position.x = 9.4;
  group.add(wings, wingStripeL, wingStripeR);

  // Tail fin & horizontal stabilizers
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.6, 3.2), hullMat);
  tailFin.position.set(0, 3.2, -7.2);
  tailFin.rotation.x = -0.25;
  const tailWings = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.32, 2.1), bellyMat);
  tailWings.position.set(0, 1.35, -7.4);
  group.add(tailFin, tailWings);

  // 4 Wing-mounted turboprop engines with spinning propeller blades
  const engineXs = [-7.8, -4.3, 4.3, 7.8];
  for (const ex of engineXs) {
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 2.6, 10), bellyMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(ex, 1.25, 2.2);
    group.add(nacelle);

    const propGroup = new THREE.Group();
    propGroup.position.set(ex, 1.25, 3.6);
    const blade1 = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.18, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xcbd5e1 })
    );
    const blade2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 2.4, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xcbd5e1 })
    );
    propGroup.add(blade1, blade2);
    group.add(propGroup);
    propellers.push(propGroup);
  }

  return { group, propellers };
}
