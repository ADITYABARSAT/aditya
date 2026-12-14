import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import {
  BOT_CALLSIGNS,
  CHUTE_AUTO_ALTITUDE,
  CRATE_INTERACT_RANGE,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED,
  defaultScopeForWeapon,
  GLOO_WALL_HP,
  GLOO_WALL_MAX,
  GLOO_WALL_START,
  GRAVITY,
  JUMP_VELOCITY,
  PLANE_ALTITUDE,
  PLANE_SPEED,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  PLAYABLE_HALF,
  SCOPE_ORDER,
  SCOPES,
  SPRINT_SPEED,
  STORM_PHASES,
  TOTAL_COMBATANTS,
  WALK_SPEED,
  WARMUP_DURATION,
  WEAPONS,
} from './constants';
import { generateArenaMap3D } from './mapGen';
import { getOutfitById, loadSelectedOutfit, OUTFITS, saveSelectedOutfit } from './outfits';
import { recordMatchResult } from './rank';
import {
  multiplayerClient,
  RemoteBotBatchItem,
  RemotePlayerStatePayload,
} from '../services/multiplayerClient';
import {
  Combatant3D,
  Crate3D,
  Difficulty,
  Grenade3D,
  HudSnapshot,
  KillFeedEntry,
  LootItem3D,
  MatchPhase,
  MatchSummary,
  OutfitId,
  OutfitSpec,
  Particle3D,
  Projectile3D,
  ScopeId,
  SquadMember,
  SquadState,
  StormZone3D,
  WeaponId,
  WeaponInstance,
  WorldBoxCollider,
} from './types';
import {
  createBarrelMesh,
  createBunkerMesh,
  createCrateMesh,
  createGlooWallMesh,
  createLootMesh,
  createOperatorRig,
  createSandbagWall,
  createShippingContainer,
  createTerrainMesh,
  createTransportPlaneMesh,
  createWatchtowerMesh,
  groundHeightAt,
} from './world3d';

// Pre-allocated scratch math helpers (Zero GC in render loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3Dir = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface GunPing {
  x: number;
  z: number;
  age: number;
}

export interface Engine3DCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onMatchEnd: (summary: MatchSummary) => void;
  onPauseToggle: () => void;
}

export class Vorax3DEngine {
  private mountEl: HTMLElement;
  private callbacks: Engine3DCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private muzzlePointLight: THREE.PointLight;
  private stormWallMesh!: THREE.Mesh;
  private stormTargetRing!: THREE.Mesh;
  private worldGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();

  private frameId: number = 0;
  private disposed = false;
  private clock = new THREE.Clock();

  // Mode: 'SHOWCASE' renders interactive 3D Lobby; 'PLAYING' runs live match
  private mode: 'SHOWCASE' | 'PLAYING' | 'PAUSED' | 'ENDED' = 'SHOWCASE';
  private difficulty: Difficulty = 'VETERAN';
  private selectedOutfit: OutfitSpec = getOutfitById(loadSelectedOutfit());
  private matchElapsed = 0;
  private showcaseTime = 0;
  private lobbyYaw = 0.35;
  private lobbyPitch = 0.12;
  private lobbyDragging = false;
  private showcaseRunner!: ReturnType<typeof createOperatorRig>;
  private lobbySquadRigs: Array<ReturnType<typeof createOperatorRig>> = [];
  private lobbyPedestal!: THREE.Group;
  private lobbyRimMesh!: THREE.Mesh;

  // Multiplayer & Squad state
  private isMultiplayerMatch = false;
  private isSquadLeader = true;
  private localUid = 'local_player';
  private netSyncTimer = 0;
  private botSyncTimer = 0;
  private localPlayerIndex = 0;

  // World entities
  private colliders: WorldBoxCollider[] = [];
  private crates: Crate3D[] = [];
  private loot: LootItem3D[] = [];
  private combatants: Combatant3D[] = [];
  private grenades: Grenade3D[] = [];
  private projectiles: Projectile3D[] = [];
  private particles: Particle3D[] = [];
  private killFeed: KillFeedEntry[] = [];
  private gunPings: GunPing[] = [];
  private storm!: StormZone3D;

  private nextLootId = 6000;
  private nextGrenadeId = 1;
  private nextKillFeedId = 1;

  // Third-person camera & feel
  private camYaw = 0;
  private camPitch = 0.16;
  private camPos = new THREE.Vector3(0, 6, 12);
  private camLookAt = new THREE.Vector3(0, 1.5, 0);
  private shakeMag = 0;
  private hitstopTimer = 0;
  private damageFlash = 0;
  private hitmarkerTimer = 0;
  private hitmarkerKill = false;
  private headshotTimer = 0;
  private aimLocked = false;
  private aimTargetDist: number | null = null;
  private announcementText: string | null = null;
  private announcementTimer = 0;
  private hudSyncTimer = 0;

  // Match phases: WARMUP -> PLANE -> PARACHUTE -> COMBAT
  private matchPhase: MatchPhase = 'WARMUP';
  private phaseTimer = WARMUP_DURATION;
  private planeGroup: THREE.Group | null = null;
  private planePropellers: THREE.Object3D[] = [];
  private planeStartX = -175;
  private planeStartZ = -135;
  private planeEndX = 175;
  private planeEndZ = 135;
  private planeProgress = 0;
  private planeYaw = 0;
  private planeX = 0;
  private planeZ = 0;
  private nextGlooId = 90000;

  // Input state
  private heldKeys = new Set<string>();
  private mouseLeftDown = false;
  private mouseLeftJustPressed = false;
  private mouseRightDown = false;
  private pointerLocked = false;
  private jumpBufferTimer = 0;
  private dashBufferTimer = 0;
  private interactQueued = false;
  private reloadQueued = false;
  private healQueued = false;
  private grenadeQueued = false;
  private glooQueued = false;
  private slotSwitchQueued: 0 | 1 | 2 | null = null;

  constructor(mountEl: HTMLElement, callbacks: Engine3DCallbacks) {
    this.mountEl = mountEl;
    this.callbacks = callbacks;

    // Software WebGL detection per Three.js skill specification
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(mountEl.clientWidth || window.innerWidth, mountEl.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mountEl.appendChild(this.renderer.domElement);

    // Scene, atmospheric twilight sky & fog
    this.scene = new THREE.Scene();
    const horizonHex = 0x101722;
    this.scene.background = new THREE.Color(horizonHex);
    this.scene.fog = new THREE.FogExp2(horizonHex, 0.0031);

    // Mandatory studio environment map via PMREMGenerator + RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Camera
    const aspect = (mountEl.clientWidth || window.innerWidth) / Math.max(1, mountEl.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(68, aspect, 0.25, 760);

    // 3-Point Warm/Cool Outdoor Lighting Rig
    const hemi = new THREE.HemisphereLight(0x9ec5ff, 0x3a2f24, 0.68);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffe6c2, 1.85);
    this.sunLight.position.set(60, 88, 45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 210;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.45);
    rimLight.position.set(-70, 35, -80);
    this.scene.add(rimLight);

    this.muzzlePointLight = new THREE.PointLight(0xfbbf24, 0, 14, 2);
    this.scene.add(this.muzzlePointLight);

    this.scene.add(this.worldGroup);
    this.scene.add(this.dynamicGroup);

    this.initPools();
    this.buildWorldGeometry(424242);
    this.initShowcaseRunner();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.clock.start();
    this.scheduleNextFrame();
  }

  private initPools(): void {
    const projGeo = new THREE.BoxGeometry(0.09, 0.09, 1.6);
    for (let i = 0; i < 260; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
      const mesh = new THREE.Mesh(projGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.projectiles.push({
        active: false,
        ownerId: 0,
        x: 0,
        y: 0,
        z: 0,
        prevX: 0,
        prevY: 0,
        prevZ: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        damage: 0,
        distTraveled: 0,
        maxRange: 0,
        mesh,
      });
    }

    const partGeo = new THREE.SphereGeometry(0.18, 6, 6);
    for (let i = 0; i < 340; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(partGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
        gravity: 0,
        baseScale: 1,
        isRing: false,
        mesh,
      });
    }
  }

  private initShowcaseRunner(): void {
    this.lobbyPedestal = new THREE.Group();
    const gy = groundHeightAt(0, 0);
    this.lobbyPedestal.position.set(0, gy, 0);

    const baseDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.45, 0.18, 8),
      new THREE.MeshStandardMaterial({ color: 0x161d26, roughness: 0.35, metalness: 0.78 })
    );
    baseDeck.position.y = 0.09;
    baseDeck.receiveShadow = true;
    this.lobbyPedestal.add(baseDeck);

    const innerPlate = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.65, 0.06, 24),
      new THREE.MeshStandardMaterial({ color: 0x202a36, roughness: 0.4, metalness: 0.7 })
    );
    innerPlate.position.y = 0.21;
    innerPlate.receiveShadow = true;
    this.lobbyPedestal.add(innerPlate);

    this.lobbyRimMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.035, 8, 48),
      new THREE.MeshBasicMaterial({ color: this.selectedOutfit.visor })
    );
    this.lobbyRimMesh.rotation.x = Math.PI / 2;
    this.lobbyRimMesh.position.y = 0.22;
    this.lobbyPedestal.add(this.lobbyRimMesh);

    this.scene.add(this.lobbyPedestal);

    this.showcaseRunner = createOperatorRig(true, this.selectedOutfit);
    this.scene.add(this.showcaseRunner.root);
    this.showcaseRunner.root.visible = true;
  }

  public setOutfit(outfitId: OutfitId): void {
    saveSelectedOutfit(outfitId);
    this.selectedOutfit = getOutfitById(outfitId);
    if (this.showcaseRunner) {
      this.scene.remove(this.showcaseRunner.root);
    }
    this.showcaseRunner = createOperatorRig(true, this.selectedOutfit);
    this.showcaseRunner.root.visible = this.mode === 'SHOWCASE';
    this.scene.add(this.showcaseRunner.root);
    if (this.lobbyRimMesh) {
      (this.lobbyRimMesh.material as THREE.MeshBasicMaterial).color.setHex(this.selectedOutfit.visor);
    }
  }

  public setLobbySquadMembers(members: SquadMember[], localUid: string): void {
    for (const r of this.lobbySquadRigs) {
      this.scene.remove(r.root);
    }
    this.lobbySquadRigs = [];

    const teammates = members.filter((m) => m.uid !== localUid).slice(0, 3);
    const offsets = [
      { x: -1.35, z: -0.9, rotY: 0.28 },
      { x: 1.35, z: -0.9, rotY: -0.15 },
      { x: 0.0, z: -1.55, rotY: 0.08 },
    ];
    const baseY = groundHeightAt(0, 0) + 0.16;
    teammates.forEach((m, idx) => {
      const rig = createOperatorRig(true, getOutfitById(m.outfitId));
      const pos = offsets[idx];
      rig.root.position.set(pos.x, baseY, pos.z);
      rig.root.rotation.y = pos.rotY;
      rig.root.visible = this.mode === 'SHOWCASE';
      this.scene.add(rig.root);
      this.lobbySquadRigs.push(rig);
    });
  }

  private buildWorldGeometry(seed: number): void {
    // Clear previous world children cleanly
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    while (this.dynamicGroup.children.length > 0) {
      this.dynamicGroup.remove(this.dynamicGroup.children[0]);
    }

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const terrain = createTerrainMesh(maxAniso);
    this.worldGroup.add(terrain);

    const map = generateArenaMap3D(seed);
    this.colliders = [];
    this.crates = [];
    this.loot = [];

    // Build static obstacle meshes & colliders
    let nextId = 1;
    for (const bp of map.colliders) {
      const baseY = groundHeightAt(bp.x, bp.z);
      let mesh: THREE.Object3D | undefined;
      if (bp.kind === 'container_red') mesh = createShippingContainer(0x8b1e1e);
      else if (bp.kind === 'container_olive') mesh = createShippingContainer(0x3f5e24);
      else if (bp.kind === 'container_slate') mesh = createShippingContainer(0x234166);
      else if (bp.kind === 'bunker') mesh = createBunkerMesh();
      else if (bp.kind === 'sandbag') mesh = createSandbagWall();
      else if (bp.kind === 'watchtower') mesh = createWatchtowerMesh();
      else if (bp.kind === 'barrel') mesh = createBarrelMesh();

      if (mesh) {
        mesh.position.set(bp.x, baseY, bp.z);
        mesh.rotation.y = bp.rotY;
        this.worldGroup.add(mesh);
      }

      this.colliders.push({
        id: nextId++,
        kind: bp.kind,
        x: bp.x,
        z: bp.z,
        baseY,
        halfW: bp.halfW,
        halfD: bp.halfD,
        height: bp.height,
        radius: bp.radius,
        hp: bp.hp,
        maxHp: bp.hp,
        destructible: bp.destructible,
        blocksBullets: true,
        blocksMovement: true,
        exploded: false,
        mesh,
      });
    }

    // InstancedMesh Pine Trees (trunks + lower cone + upper cone)
    if (map.trees.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.4, 7);
      trunkGeo.translate(0, 1.7, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.92, metalness: 0.02 });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, map.trees.length);
      trunks.castShadow = !this.isSoftwareGl;

      const foliageGeo = new THREE.ConeGeometry(2.5, 5.4, 8);
      foliageGeo.translate(0, 5.2, 0);
      const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.02 });
      const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, map.trees.length);
      foliage.castShadow = !this.isSoftwareGl;

      const foliageTopGeo = new THREE.ConeGeometry(1.75, 4.2, 8);
      foliageTopGeo.translate(0, 7.6, 0);
      const foliageTop = new THREE.InstancedMesh(foliageTopGeo, foliageMat, map.trees.length);
      foliageTop.castShadow = !this.isSoftwareGl;

      map.trees.forEach((tr, i) => {
        const y = groundHeightAt(tr.x, tr.z);
        _dummy.position.set(tr.x, y, tr.z);
        _dummy.rotation.set(0, tr.rotY, 0);
        _dummy.scale.setScalar(tr.scale);
        _dummy.updateMatrix();
        trunks.setMatrixAt(i, _dummy.matrix);
        foliage.setMatrixAt(i, _dummy.matrix);
        foliageTop.setMatrixAt(i, _dummy.matrix);

        const shade = 0.82 + ((i * 37) % 30) / 100;
        _color.setRGB(0.11 * shade, 0.25 * shade, 0.14 * shade);
        foliage.setColorAt(i, _color);
        foliageTop.setColorAt(i, _color.clone().multiplyScalar(1.12));

        // Add trunk collision if inside arena
        if (Math.abs(tr.x) < PLAYABLE_HALF && Math.abs(tr.z) < PLAYABLE_HALF) {
          this.colliders.push({
            id: nextId++,
            kind: 'rock',
            x: tr.x,
            z: tr.z,
            baseY: y,
            halfW: 0.5,
            halfD: 0.5,
            height: 4,
            radius: 0.55 * tr.scale,
            hp: 9999,
            maxHp: 9999,
            destructible: false,
            blocksBullets: true,
            blocksMovement: true,
          });
        }
      });

      trunks.instanceMatrix.needsUpdate = true;
      foliage.instanceMatrix.needsUpdate = true;
      foliageTop.instanceMatrix.needsUpdate = true;
      if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;
      if (foliageTop.instanceColor) foliageTop.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      foliage.computeBoundingSphere();
      foliageTop.computeBoundingSphere();
      this.worldGroup.add(trunks, foliage, foliageTop);
    }

    // InstancedMesh Boulders
    if (map.rocks.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(1.6, 0);
      rockGeo.translate(0, 0.9, 0);
      const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.06 });
      const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, map.rocks.length);
      rockInst.castShadow = !this.isSoftwareGl;
      rockInst.receiveShadow = true;

      map.rocks.forEach((rk, i) => {
        const y = groundHeightAt(rk.x, rk.z);
        _dummy.position.set(rk.x, y, rk.z);
        _dummy.rotation.set(0.2, rk.rotY, 0.1);
        _dummy.scale.set(rk.scale * 1.1, rk.scale * 0.85, rk.scale);
        _dummy.updateMatrix();
        rockInst.setMatrixAt(i, _dummy.matrix);
        const lum = 0.28 + ((i * 19) % 15) / 100;
        _color.setRGB(lum, lum * 1.02, lum * 1.06);
        rockInst.setColorAt(i, _color);
      });

      rockInst.instanceMatrix.needsUpdate = true;
      if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
      rockInst.computeBoundingSphere();
      this.worldGroup.add(rockInst);
    }

    // Crates
    let crateId = 1;
    for (const c of map.crates) {
      const y = groundHeightAt(c.x, c.z);
      const { group, beacon } = createCrateMesh(c.isAirdrop);
      group.position.set(c.x, y, c.z);
      this.dynamicGroup.add(group);
      this.crates.push({
        id: crateId++,
        x: c.x,
        y,
        z: c.z,
        opened: false,
        isAirdrop: c.isAirdrop,
        mesh: group,
        beaconMesh: beacon,
      });
    }

    // Ground Loot
    for (const l of map.loot) {
      this.spawnLootItem(l.x, l.z, l.kind, l.amount, l.weaponId, l.scopeId);
    }

    // 3D VORAX Energy Storm Cylinder Wall & Target Ring
    const stormGeo = new THREE.CylinderGeometry(1, 1, 70, 64, 1, true);
    const stormMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.stormWallMesh = new THREE.Mesh(stormGeo, stormMat);
    this.stormWallMesh.position.y = 22;
    this.worldGroup.add(this.stormWallMesh);

    const targetRingGeo = new THREE.RingGeometry(0.985, 1.0, 64);
    targetRingGeo.rotateX(-Math.PI / 2);
    const targetRingMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.stormTargetRing = new THREE.Mesh(targetRingGeo, targetRingMat);
    this.stormTargetRing.position.y = 0.35;
    this.worldGroup.add(this.stormTargetRing);

    this.stormWallMesh.scale.set(225, 1, 225);
    this.stormTargetRing.scale.set(140, 1, 140);
  }

  private spawnLootItem(
    x: number,
    z: number,
    kind: LootItem3D['kind'],
    amount: number,
    weaponId?: WeaponId,
    scopeId?: ScopeId
  ): void {
    const y = groundHeightAt(x, z);
    const mesh = createLootMesh(kind, weaponId, scopeId);
    mesh.position.set(x, y, z);
    this.dynamicGroup.add(mesh);
    this.loot.push({
      id: this.nextLootId++,
      x,
      y,
      z,
      kind,
      weaponId,
      scopeId,
      amount,
      bobPhase: Math.random() * Math.PI * 2,
      mesh,
    });
  }

  public startMatch(
    difficulty: Difficulty,
    options?: { seed?: number; localUid?: string; squad?: SquadState | null }
  ): void {
    this.difficulty = difficulty;
    this.mode = 'PLAYING';
    this.matchElapsed = 0;
    this.shakeMag = 0;
    this.hitstopTimer = 0;
    this.damageFlash = 0;
    this.hitmarkerTimer = 0;
    this.headshotTimer = 0;
    this.aimLocked = false;
    this.aimTargetDist = null;
    this.netSyncTimer = 0;
    this.botSyncTimer = 0;
    this.killFeed = [];
    this.gunPings = [];
    this.clearInputs();

    const squad = options?.squad || null;
    this.localUid = options?.localUid || 'local_player';
    const humanMembers = squad?.members && squad.members.length > 0
      ? squad.members
      : [{ uid: this.localUid, callsign: 'YOU', friendCode: 'VRX-LOCAL', outfitId: this.selectedOutfit.id, isLeader: true }];

    this.isMultiplayerMatch = humanMembers.length > 1;
    this.isSquadLeader = !squad || squad.leaderUid === this.localUid || humanMembers.length === 1;

    // Clean old grenades & combatant meshes
    for (const g of this.grenades) {
      this.scene.remove(g.mesh);
      this.scene.remove(g.ringMesh);
    }
    this.grenades = [];
    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const pt of this.particles) {
      pt.active = false;
      pt.mesh.visible = false;
    }
    for (const c of this.combatants) {
      this.scene.remove(c.rig.root);
    }
    this.combatants = [];
    if (this.planeGroup) {
      this.planeGroup.visible = false;
    }

    this.showcaseRunner.root.visible = false;
    for (const r of this.lobbySquadRigs) r.root.visible = false;
    if (this.lobbyPedestal) this.lobbyPedestal.visible = false;

    const seed = options?.seed ?? Math.floor(Math.random() * 900000) + 10000;
    this.buildWorldGeometry(seed);

    const shuffledNames = [...BOT_CALLSIGNS];

    const fillAiAllies = Boolean(squad?.fillAiAllies);
    const aiAllyCount = fillAiAllies ? Math.max(0, 4 - humanMembers.length) : 0;
    const totalSquadSize = Math.min(4, humanMembers.length + aiAllyCount);

    this.localPlayerIndex = 0;
    this.matchPhase = 'WARMUP';
    this.phaseTimer = WARMUP_DURATION;

    for (let i = 0; i < TOTAL_COMBATANTS; i++) {
      const isHumanMember = i < humanMembers.length;
      const isAiAlly = !isHumanMember && i < totalSquadSize;
      const isSquadTeam = isHumanMember || isAiAlly;

      // 16s Pre-Match Warmup Lobby: all 35 operators gather around Sector Zero Helipad
      const angle = (i / TOTAL_COMBATANTS) * Math.PI * 2;
      const ringRadius = isSquadTeam ? 4 + i * 1.4 : 11 + ((i * 7) % 13);
      const sx = Math.cos(angle) * ringRadius;
      const sz = Math.sin(angle) * ringRadius;

      const memberInfo = isHumanMember ? humanMembers[i] : null;
      const isLocalPlayer = isHumanMember
        ? memberInfo!.uid === this.localUid || (humanMembers.length === 1 && i === 0)
        : false;
      if (isLocalPlayer) this.localPlayerIndex = i;

      const outfit = isLocalPlayer
        ? this.selectedOutfit
        : memberInfo
          ? getOutfitById(memberInfo.outfitId)
          : OUTFITS[(i + 1) % OUTFITS.length];

      const rig = createOperatorRig(isSquadTeam, outfit);
      const gy = groundHeightAt(sx, sz);
      rig.root.position.set(sx, gy, sz);
      this.scene.add(rig.root);

      const yawToCenter = Math.atan2(-sx, -sz);
      const starter: WeaponInstance = {
        id: 'pistol',
        ammoInMag: WEAPONS.pistol.magSize,
        reserveAmmo: 48,
        scope: defaultScopeForWeapon('pistol'),
      };

      const name = isLocalPlayer
        ? memberInfo?.callsign || 'YOU'
        : memberInfo
          ? memberInfo.callsign
          : isAiAlly
            ? `Ally · ${shuffledNames[i] || `Squad-${i}`}`
            : shuffledNames[(i - totalSquadSize) % shuffledNames.length] || `Unit-${i}`;

      this.combatants.push({
        id: i + 1,
        teamId: isSquadTeam ? 1 : i + 2,
        name,
        isPlayer: isLocalPlayer,
        isHumanRemote: isHumanMember && !isLocalPlayer,
        remoteUid: memberInfo?.uid,
        x: sx,
        y: gy,
        z: sz,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: yawToCenter,
        pitch: 0,
        grounded: true,
        radius: PLAYER_RADIUS,
        hp: 100,
        maxHp: 100,
        armor: 25,
        maxArmor: 100,
        medkits: 1,
        grenades: 1,
        glooWalls: GLOO_WALL_START,
        inPlane: false,
        skydiving: false,
        parachuteOpen: false,
        jumpWaitTimer: 1.2 + Math.random() * 10.5,
        weapons: [starter, null, null],
        activeSlot: 0,
        fireCooldown: 0,
        reloadTimer: 0,
        reloadingSlot: null,
        dashTimer: 0,
        dashCooldown: 0,
        dashDirX: 0,
        dashDirZ: 0,
        healTimer: 0,
        hitFlashTimer: 0,
        muzzleFlashTimer: 0,
        recoilOffset: 0,
        runCycle: 0,
        isSprinting: false,
        kills: 0,
        damageDealt: 0,
        shotsFired: 0,
        shotsHit: 0,
        alive: true,
        rig,
        aiTargetId: null,
        aiStrafeDir: i % 2 === 0 ? 1 : -1,
        aiStateTimer: (i % 5) * 0.35,
        aiReactionTimer: 0.25,
        aiWaypointX: (Math.random() - 0.5) * 28,
        aiWaypointZ: (Math.random() - 0.5) * 28,
      });
    }

    const player = this.combatants[this.localPlayerIndex];
    this.camYaw = player.yaw;
    this.camPitch = 0.14;
    this.camPos.set(player.x - Math.sin(this.camYaw) * 6, player.y + 3.2, player.z - Math.cos(this.camYaw) * 6);

    const phase0 = STORM_PHASES[0];
    this.storm = {
      phase: 1,
      currentX: 0,
      currentZ: 0,
      currentRadius: 215,
      startX: 0,
      startZ: 0,
      startRadius: 215,
      targetX: 0,
      targetZ: 0,
      targetRadius: phase0.targetRadius,
      state: 'WAITING',
      timer: phase0.wait,
      duration: phase0.wait,
      damagePerSec: phase0.damage,
    };

    const squadLabel = totalSquadSize > 1
      ? `STAGING LOBBY · SQUAD (${totalSquadSize}) · DROP IN ${WARMUP_DURATION}s`
      : `STAGING LOBBY · 35 PLAYERS · FLIGHT IN ${WARMUP_DURATION}s`;
    this.setAnnouncement(squadLabel, 3.2);
    this.requestLock();
    this.syncHud();
  }

  public skipWarmup(): void {
    if (this.mode === 'PLAYING' && this.matchPhase === 'WARMUP') {
      this.launchPlanePhase();
    }
  }

  public jumpFromPlane(): void {
    if (this.mode !== 'PLAYING' || this.matchPhase !== 'PLANE') return;
    const player = this.combatants[this.localPlayerIndex] || this.combatants[0];
    if (!player || !player.inPlane) return;
    this.ejectCombatantFromPlane(player);
    this.matchPhase = 'PARACHUTE';
    this.setAnnouncement('SKYDIVING · SPACE TO DEPLOY PARACHUTE', 2.8);
    this.syncHud();
  }

  private launchPlanePhase(): void {
    this.matchPhase = 'PLANE';
    this.phaseTimer = 0;

    // Clear any practice Gloo Walls deployed during Warmup
    for (let i = this.colliders.length - 1; i >= 0; i--) {
      if (this.colliders[i].kind === 'gloo_wall') {
        if (this.colliders[i].mesh) this.worldGroup.remove(this.colliders[i].mesh!);
        this.colliders.splice(i, 1);
      }
    }

    const angle = Math.random() * Math.PI * 2;
    const span = 185;
    this.planeStartX = -Math.cos(angle) * span;
    this.planeStartZ = -Math.sin(angle) * span;
    this.planeEndX = Math.cos(angle) * span;
    this.planeEndZ = Math.sin(angle) * span;
    this.planeProgress = 0;
    this.planeX = this.planeStartX;
    this.planeZ = this.planeStartZ;
    this.planeYaw = Math.atan2(this.planeEndX - this.planeStartX, this.planeEndZ - this.planeStartZ);

    if (!this.planeGroup) {
      const built = createTransportPlaneMesh();
      this.planeGroup = built.group;
      this.planePropellers = built.propellers;
      this.scene.add(this.planeGroup);
    }
    this.planeGroup.visible = true;
    this.planeGroup.position.set(this.planeX, PLANE_ALTITUDE, this.planeZ);
    this.planeGroup.rotation.y = this.planeYaw;

    for (const c of this.combatants) {
      if (!c.alive) continue;
      c.hp = c.maxHp;
      c.armor = 25;
      c.inPlane = true;
      c.skydiving = false;
      c.parachuteOpen = false;
      c.jumpWaitTimer = 1.0 + Math.random() * 10.5;
      c.x = this.planeX;
      c.y = PLANE_ALTITUDE;
      c.z = this.planeZ;
      c.vx = 0;
      c.vy = 0;
      c.vz = 0;
      c.rig.root.visible = false;
      c.rig.parachuteGroup.visible = false;
    }

    this.camYaw = this.planeYaw;
    this.camPitch = 0.28;
    soundEngine.playParachuteOpen();
    this.setAnnouncement('AIRBORNE · PRESS SPACE TO JUMP', 3.4);
    this.syncHud();
  }

  private ejectCombatantFromPlane(c: Combatant3D): void {
    c.inPlane = false;
    c.skydiving = true;
    c.parachuteOpen = false;
    c.x = this.planeX - Math.sin(this.planeYaw) * 6 + (Math.random() - 0.5) * 3;
    c.z = this.planeZ - Math.cos(this.planeYaw) * 6 + (Math.random() - 0.5) * 3;
    c.y = PLANE_ALTITUDE - 3.2;
    c.vx = Math.sin(this.planeYaw) * 8;
    c.vz = Math.cos(this.planeYaw) * 8;
    c.vy = -12;
    c.grounded = false;
    c.rig.root.visible = true;
    c.rig.parachuteGroup.visible = false;
    if (c.isPlayer) {
      soundEngine.playDash();
    }
  }

  public deployGlooWall(c?: Combatant3D): void {
    const actor = c || this.combatants[this.localPlayerIndex] || this.combatants[0];
    if (!actor || !actor.alive || actor.inPlane || actor.skydiving || actor.parachuteOpen) return;
    if (actor.glooWalls <= 0) return;

    actor.glooWalls -= 1;
    const dist = 2.75;
    const wx = THREE.MathUtils.clamp(actor.x + Math.sin(actor.yaw) * dist, -PLAYABLE_HALF + 3, PLAYABLE_HALF - 3);
    const wz = THREE.MathUtils.clamp(actor.z + Math.cos(actor.yaw) * dist, -PLAYABLE_HALF + 3, PLAYABLE_HALF - 3);
    const baseY = groundHeightAt(wx, wz);

    const mesh = createGlooWallMesh();
    mesh.position.set(wx, baseY, wz);
    mesh.rotation.y = actor.yaw;
    this.worldGroup.add(mesh);

    this.colliders.push({
      id: this.nextGlooId++,
      kind: 'gloo_wall',
      x: wx,
      z: wz,
      baseY,
      halfW: 1.9,
      halfD: 0.24,
      height: 2.45,
      rotY: actor.yaw,
      hp: GLOO_WALL_HP,
      maxHp: GLOO_WALL_HP,
      destructible: true,
      blocksBullets: true,
      blocksMovement: true,
      mesh,
    });

    this.spawnParticles(wx, baseY + 1.2, wz, 14, 0x22d3ee, 7, 0.38);
    if (actor.isPlayer) {
      soundEngine.playGlooDeploy();
    }
  }

  public setScope(scopeId: ScopeId): void {
    const player = this.combatants[this.localPlayerIndex] || this.combatants[0];
    if (!player || !player.alive) return;
    const w = player.weapons[player.activeSlot];
    if (!w) return;
    w.scope = scopeId;
    soundEngine.playReload();
    this.setAnnouncement(`${WEAPONS[w.id].shortName} · ${SCOPES[scopeId].label} SCOPE`, 1.4);
    this.syncHud();
  }

  public cycleScope(): void {
    const player = this.combatants[this.localPlayerIndex] || this.combatants[0];
    if (!player || !player.alive) return;
    const w = player.weapons[player.activeSlot];
    if (!w) return;
    const idx = SCOPE_ORDER.indexOf(w.scope);
    const next = SCOPE_ORDER[(idx + 1) % SCOPE_ORDER.length];
    this.setScope(next);
  }

  public enterShowcase(): void {
    this.mode = 'SHOWCASE';
    this.releaseLock();
    for (const c of this.combatants) {
      this.scene.remove(c.rig.root);
    }
    this.combatants = [];
    if (this.planeGroup) {
      this.planeGroup.visible = false;
    }
    this.showcaseRunner.root.visible = true;
    for (const r of this.lobbySquadRigs) r.root.visible = true;
    if (this.lobbyPedestal) this.lobbyPedestal.visible = true;
  }

  public applyRemotePlayerState(state: RemotePlayerStatePayload): void {
    if (this.mode !== 'PLAYING') return;
    const remote = this.combatants.find((c) => c.remoteUid === state.uid);
    if (!remote) return;
    remote.x = state.x;
    remote.y = state.y;
    remote.z = state.z;
    remote.yaw = state.yaw;
    remote.pitch = state.pitch;
    remote.vx = state.vx;
    remote.vy = state.vy;
    remote.vz = state.vz;
    remote.hp = state.hp;
    remote.armor = state.armor;
    remote.isSprinting = state.isSprinting;
    if (state.muzzleFlash) remote.muzzleFlashTimer = 0.06;
    if (remote.alive && !state.alive) {
      remote.alive = false;
      remote.rig.root.visible = false;
    }
  }

  public applyRemoteBotSync(bots: RemoteBotBatchItem[]): void {
    if (this.mode !== 'PLAYING' || this.isSquadLeader) return;
    for (const b of bots) {
      const target = this.combatants.find((c) => c.id === b.id);
      if (!target || target.isPlayer || target.isHumanRemote) continue;
      target.x = b.x;
      target.y = b.y;
      target.z = b.z;
      target.yaw = b.yaw;
      target.hp = b.hp;
      target.armor = b.armor;
      target.isSprinting = b.isSprinting;
      if (target.alive && !b.alive) {
        target.alive = false;
        target.rig.root.visible = false;
      }
    }
  }

  public applyRemoteCrateOpen(crateId: number): void {
    const crate = this.crates.find((c) => c.id === crateId);
    if (!crate || crate.opened) return;
    crate.opened = true;
    crate.beaconMesh.visible = false;
    crate.mesh.scale.set(1, 0.55, 1);
  }

  public applyRemoteHit(payload: {
    targetId: number;
    damage: number;
    attackerUid: string;
    weaponName: string;
    isHeadshot: boolean;
  }): void {
    if (this.mode !== 'PLAYING') return;
    const victim = this.combatants.find((c) => c.id === payload.targetId);
    const attacker = this.combatants.find((c) => c.remoteUid === payload.attackerUid) || null;
    if (victim && victim.alive) {
      this.applyDamage(victim, payload.damage, attacker, payload.weaponName, false, payload.isHeadshot, true);
    }
  }

  public setPaused(paused: boolean): void {
    if (this.mode === 'ENDED' || this.mode === 'SHOWCASE') return;
    this.mode = paused ? 'PAUSED' : 'PLAYING';
    if (paused) {
      this.clearInputs();
      this.releaseLock();
    } else {
      this.requestLock();
    }
  }

  public requestLock(): void {
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Safe fallback in restricted iframes
    }
  }

  private releaseLock(): void {
    try {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.clearInputs);
    document.addEventListener('visibilitychange', this.handleVisibility);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.preventContext);
    this.renderer.domElement.addEventListener('wheel', this.handleWheel, { passive: true });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.clearInputs);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.preventContext);
    this.renderer.domElement.removeEventListener('wheel', this.handleWheel);
    this.releaseLock();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mountEl) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }

  private preventContext = (e: MouseEvent) => e.preventDefault();

  private handleResize = (): void => {
    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  };

  private clearInputs = (): void => {
    this.heldKeys.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
  };

  private handleVisibility = (): void => {
    if (document.hidden) this.clearInputs();
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.syncHud();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      if (this.mode === 'PLAYING' || this.mode === 'PAUSED') {
        this.callbacks.onPauseToggle();
      }
      return;
    }

    if (this.mode !== 'PLAYING') return;
    this.heldKeys.add(e.code);

    if (e.code === 'Space') {
      e.preventDefault();
      this.jumpBufferTimer = 0.14;
    } else if (e.code === 'Enter') {
      if (this.matchPhase === 'WARMUP') {
        e.preventDefault();
        this.skipWarmup();
      }
    } else if (e.code === 'KeyF' || e.code === 'KeyC') {
      this.dashBufferTimer = 0.14;
    } else if (e.code === 'KeyE') {
      this.interactQueued = true;
    } else if (e.code === 'KeyR') {
      this.reloadQueued = true;
    } else if (e.code === 'KeyQ' || e.code === 'KeyH') {
      this.healQueued = true;
    } else if (e.code === 'KeyG') {
      this.grenadeQueued = true;
    } else if (e.code === 'KeyV' || e.code === 'KeyX' || e.code === 'Digit4') {
      this.glooQueued = true;
    } else if (e.code === 'KeyB' || e.code === 'KeyZ') {
      this.cycleScope();
    } else if (e.code === 'Digit1') {
      this.slotSwitchQueued = 0;
    } else if (e.code === 'Digit2') {
      this.slotSwitchQueued = 1;
    } else if (e.code === 'Digit3') {
      this.slotSwitchQueued = 2;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.mode === 'SHOWCASE' && this.lobbyDragging) {
      this.lobbyYaw -= e.movementX * 0.0085;
      this.lobbyPitch = THREE.MathUtils.clamp(this.lobbyPitch + e.movementY * 0.005, -0.08, 0.52);
      return;
    }
    if (this.mode !== 'PLAYING') return;
    // Pointer locked OR dragging mouse turns third-person camera smoothly
    if (this.pointerLocked || this.mouseLeftDown || this.mouseRightDown) {
      const player = this.combatants[this.localPlayerIndex];
      const activeScope = player?.weapons[player.activeSlot]?.scope || '2x';
      const sens = this.mouseRightDown ? 0.0024 * SCOPES[activeScope].sensMult : 0.0024;
      this.camYaw -= e.movementX * sens;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * sens, -0.45, 0.78);
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.mode === 'SHOWCASE') {
      if (e.button === 0) this.lobbyDragging = true;
      return;
    }
    if (this.mode !== 'PLAYING') return;
    soundEngine.unlock();
    if (!this.pointerLocked) {
      this.requestLock();
    }
    if (e.button === 0) {
      this.mouseLeftDown = true;
      this.mouseLeftJustPressed = true;
    } else if (e.button === 2) {
      this.mouseRightDown = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseLeftDown = false;
      this.lobbyDragging = false;
    }
    if (e.button === 2) this.mouseRightDown = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.mode !== 'PLAYING' || this.combatants.length === 0) return;
    const player = this.combatants[0];
    const dir = e.deltaY > 0 ? 1 : -1;
    for (let step = 1; step <= 3; step++) {
      const next = ((player.activeSlot + dir * step + 3) % 3) as 0 | 1 | 2;
      if (player.weapons[next]) {
        this.slotSwitchQueued = next;
        break;
      }
    }
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const rawDt = this.clock.getDelta();
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    if (this.mode === 'SHOWCASE') {
      this.updateShowcase(dt);
    } else if (this.mode === 'PLAYING') {
      this.updateMatch(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  // Interactive 3D Character Lobby: Operator stands on armored helipad plinth with 360-degree orbit inspection
  private updateShowcase(dt: number): void {
    this.showcaseTime += dt;
    if (!this.lobbyDragging) {
      this.lobbyYaw += dt * 0.22;
    }

    const px = 0;
    const pz = 0;
    const py = groundHeightAt(px, pz) + 0.24;

    this.showcaseRunner.root.position.set(px, py, pz);
    this.showcaseRunner.root.rotation.y = 0.15;

    // Confident tactical idle stance + natural breathing
    const breath = Math.sin(this.showcaseTime * 2.1);
    this.showcaseRunner.leftLeg.rotation.x = 0.04;
    this.showcaseRunner.rightLeg.rotation.x = -0.05;
    this.showcaseRunner.torso.rotation.x = 0.02 + breath * 0.014;
    this.showcaseRunner.head.rotation.y = Math.sin(this.showcaseTime * 0.85) * 0.08;
    this.showcaseRunner.hips.position.y = 0.94 + breath * 0.012;

    for (let i = 0; i < this.lobbySquadRigs.length; i++) {
      const r = this.lobbySquadRigs[i];
      const b = Math.sin(this.showcaseTime * 2.0 + (i + 1) * 1.3);
      r.torso.rotation.x = 0.02 + b * 0.012;
      r.hips.position.y = 0.94 + b * 0.01;
    }

    if (this.lobbyPedestal) {
      this.lobbyPedestal.position.set(px, groundHeightAt(px, pz), pz);
      this.lobbyRimMesh.rotation.z = this.showcaseTime * 0.6;
    }

    // 360-degree inspect camera orbiting the dressed operator
    if (Math.abs(this.camera.fov - 46) > 0.1) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 10, dt);
      this.camera.updateProjectionMatrix();
    }

    const orbitDist = this.lobbySquadRigs.length > 0 ? 4.8 : 3.95;
    const cosP = Math.cos(this.lobbyPitch);
    const camX = px + Math.sin(this.lobbyYaw) * cosP * orbitDist;
    const camY = py + 1.15 + Math.sin(this.lobbyPitch) * orbitDist;
    const camZ = pz + Math.cos(this.lobbyYaw) * cosP * orbitDist;

    this.camPos.lerp(_vec3A.set(camX, camY, camZ), 1 - Math.exp(-12 * dt));
    this.camLookAt.lerp(_vec3B.set(px, py + 1.08, pz), 1 - Math.exp(-12 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookAt);

    this.sunLight.position.set(px + 25, py + 38, pz + 28);
    this.sunLight.target.position.set(px, py + 1, pz);
  }

  private updateMatch(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.shakeMag *= 0.88;
      return;
    }

    this.matchElapsed += dt;
    this.shakeMag *= Math.pow(0.015, dt);
    if (this.shakeMag < 0.005) this.shakeMag = 0;

    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.1);
    if (this.hitmarkerTimer > 0) this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    if (this.headshotTimer > 0) this.headshotTimer = Math.max(0, this.headshotTimer - dt);
    if (this.announcementTimer > 0) {
      this.announcementTimer -= dt;
      if (this.announcementTimer <= 0) this.announcementText = null;
    }
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.dashBufferTimer > 0) this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);

    if (this.muzzlePointLight.intensity > 0) {
      this.muzzlePointLight.intensity = Math.max(0, this.muzzlePointLight.intensity - dt * 55);
    }

    // Phase progression: WARMUP -> PLANE -> PARACHUTE -> COMBAT
    if (this.matchPhase === 'WARMUP') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.launchPlanePhase();
      }
    } else {
      if (this.planeGroup && this.planeGroup.visible) {
        const totalDist = Math.hypot(this.planeEndX - this.planeStartX, this.planeEndZ - this.planeStartZ);
        this.planeProgress += (PLANE_SPEED * dt) / Math.max(1, totalDist);
        this.planeX = THREE.MathUtils.lerp(this.planeStartX, this.planeEndX, this.planeProgress);
        this.planeZ = THREE.MathUtils.lerp(this.planeStartZ, this.planeEndZ, this.planeProgress);
        this.planeGroup.position.set(this.planeX, PLANE_ALTITUDE, this.planeZ);
        for (const prop of this.planePropellers) {
          prop.rotation.z += dt * 32;
        }
        for (const c of this.combatants) {
          if (!c.alive || !c.inPlane) continue;
          c.x = this.planeX;
          c.y = PLANE_ALTITUDE;
          c.z = this.planeZ;
          if (!c.isPlayer && this.isSquadLeader) {
            c.jumpWaitTimer = (c.jumpWaitTimer ?? 3) - dt;
            if (c.jumpWaitTimer <= 0 || this.planeProgress >= 0.9) {
              this.ejectCombatantFromPlane(c);
            }
          }
        }
        const localP = this.combatants[this.localPlayerIndex];
        if (localP?.inPlane && this.planeProgress >= 0.94) {
          this.jumpFromPlane();
        }
        if (this.planeProgress >= 1.25) {
          this.planeGroup.visible = false;
        }
      }
    }

    if (this.matchPhase === 'COMBAT' || this.matchPhase === 'PARACHUTE') {
      this.updateStorm(dt);
    }

    const player = this.combatants[this.localPlayerIndex] || this.combatants[0];
    if (player.alive) {
      if (!player.inPlane && !player.skydiving && !player.parachuteOpen) {
        this.updateFreeFireAimAssist(player, dt);
      } else {
        this.aimLocked = false;
        this.aimTargetDist = null;
      }
      this.updatePlayerControls(player, dt);
    } else {
      this.aimLocked = false;
      this.aimTargetDist = null;
    }

    for (const c of this.combatants) {
      if (!c.alive) continue;
      if (c.inPlane) continue;
      if (c.isHumanRemote) {
        this.animateOperatorRig(c, dt);
        continue;
      }
      if (!c.isPlayer && this.isSquadLeader) {
        this.updateBotAI(c, dt);
      }
      if (c.isPlayer || this.isSquadLeader) {
        this.updateCombatantPhysics(c, dt);
      }
      this.animateOperatorRig(c, dt);
    }

    this.animateCratesAndLoot(dt);
    this.updateGrenades(dt);
    this.updateProjectiles(dt);
    this.updateParticles(dt);

    for (let i = this.gunPings.length - 1; i >= 0; i--) {
      this.gunPings[i].age += dt;
      if (this.gunPings[i].age > 2.4) this.gunPings.splice(i, 1);
    }

    // Multiplayer network tick (20Hz local player state, 12Hz leader bot sync)
    if (this.isMultiplayerMatch && multiplayerClient.isConnected()) {
      this.netSyncTimer += dt;
      if (this.netSyncTimer >= 0.05) {
        this.netSyncTimer = 0;
        const activeW = player.weapons[player.activeSlot];
        multiplayerClient.sendPlayerState({
          uid: this.localUid,
          x: player.x,
          y: player.y,
          z: player.z,
          yaw: player.yaw,
          pitch: player.pitch,
          vx: player.vx,
          vy: player.vy,
          vz: player.vz,
          hp: Math.ceil(player.hp),
          armor: Math.ceil(player.armor),
          alive: player.alive,
          isSprinting: player.isSprinting,
          muzzleFlash: player.muzzleFlashTimer > 0,
          weaponId: activeW ? activeW.id : 'pistol',
        });
      }

      if (this.isSquadLeader) {
        this.botSyncTimer += dt;
        if (this.botSyncTimer >= 0.085) {
          this.botSyncTimer = 0;
          const bots: RemoteBotBatchItem[] = this.combatants
            .filter((c) => !c.isPlayer && !c.isHumanRemote)
            .map((c) => ({
              id: c.id,
              x: Number(c.x.toFixed(2)),
              y: Number(c.y.toFixed(2)),
              z: Number(c.z.toFixed(2)),
              yaw: Number(c.yaw.toFixed(2)),
              hp: Math.ceil(c.hp),
              armor: Math.ceil(c.armor),
              alive: c.alive,
              isSprinting: c.isSprinting,
            }));
          multiplayerClient.sendBotSync(bots);
        }
      }
    }

    // Check win / loss (team-based 35-player survival)
    const alive = this.combatants.filter((c) => c.alive);
    const enemiesAlive = alive.filter((c) => c.teamId !== player.teamId).length;
    if (!player.alive && this.mode === 'PLAYING') {
      this.finishMatch(false, alive.length + 1, null);
    } else if (player.alive && enemiesAlive === 0 && this.mode === 'PLAYING') {
      this.finishMatch(true, 1, null);
    }

    if (player.alive) {
      this.updateThirdPersonCamera(player, dt);
    }

    // Clear per-frame flags
    this.mouseLeftJustPressed = false;
    this.interactQueued = false;
    this.reloadQueued = false;
    this.healQueued = false;
    this.grenadeQueued = false;
    this.glooQueued = false;
    this.slotSwitchQueued = null;

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.055) {
      this.hudSyncTimer = 0;
      this.syncHud();
    }
  }

  private updateFreeFireAimAssist(player: Combatant3D, dt: number): void {
    this.camera.getWorldDirection(_vec3Dir);
    let bestTarget: Combatant3D | null = null;
    let bestDot = 0.966; // ~15-degree Free Fire lock cone
    let bestDist = 0;

    for (const c of this.combatants) {
      if (!c.alive || c.id === player.id || c.teamId === player.teamId) continue;
      const dist = Math.hypot(c.x - player.x, c.z - player.z);
      if (dist > 115) continue;

      _vec3A.set(c.x - this.camera.position.x, c.y + 1.18 - this.camera.position.y, c.z - this.camera.position.z);
      const len = _vec3A.length();
      if (len < 0.5) continue;
      _vec3A.divideScalar(len);
      const dot = _vec3Dir.dot(_vec3A);
      if (dot > bestDot && this.hasLineOfSight(player.x, player.y + 1.45, player.z, c.x, c.y + 1.25, c.z)) {
        bestDot = dot;
        bestTarget = c;
        bestDist = dist;
      }
    }

    if (!bestTarget) {
      this.aimLocked = false;
      this.aimTargetDist = null;
      return;
    }

    this.aimLocked = true;
    this.aimTargetDist = Math.round(bestDist);

    // Free Fire magnetic aim-assist toward enemy torso when aiming (Right-Click) or firing (Left-Click)
    const activeEngage = this.mouseRightDown || this.mouseLeftDown;
    const pullRate = activeEngage ? 8.5 : 2.2;
    const tx = bestTarget.x - this.camera.position.x;
    const ty = bestTarget.y + 1.18 - this.camera.position.y;
    const tz = bestTarget.z - this.camera.position.z;
    const idealYaw = Math.atan2(tx, tz);
    const idealPitch = THREE.MathUtils.clamp(Math.atan2(-ty, Math.hypot(tx, tz)), -0.45, 0.72);

    let yawDiff = idealYaw - this.camYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

    const alpha = 1 - Math.exp(-pullRate * dt);
    this.camYaw += yawDiff * alpha;

    // Preserve upward drag-to-headshot freedom: only nudge pitch if below chest or wildly off-target
    if (this.camPitch > idealPitch - 0.025 || this.camPitch < idealPitch - 0.14) {
      this.camPitch = THREE.MathUtils.lerp(this.camPitch, idealPitch, alpha * 0.65);
    }
  }

  private updatePlayerControls(player: Combatant3D, dt: number): void {
    // Arrow keys provide reliable yaw/pitch backup even without pointer lock
    const keyTurnSpeed = 2.1;
    if (this.heldKeys.has('ArrowLeft')) this.camYaw += keyTurnSpeed * dt;
    if (this.heldKeys.has('ArrowRight')) this.camYaw -= keyTurnSpeed * dt;
    if (this.heldKeys.has('ArrowUp')) this.camPitch = THREE.MathUtils.clamp(this.camPitch - 1.3 * dt, -0.45, 0.78);
    if (this.heldKeys.has('ArrowDown')) this.camPitch = THREE.MathUtils.clamp(this.camPitch + 1.3 * dt, -0.45, 0.78);

    player.yaw = this.camYaw;
    player.pitch = this.camPitch;

    // 1. Riding inside Military Transport Airplane
    if (player.inPlane) {
      if (this.jumpBufferTimer > 0) {
        this.jumpBufferTimer = 0;
        this.jumpFromPlane();
      }
      return;
    }

    // Camera-relative WASD movement (+Z forward in yaw frame: sin(yaw), cos(yaw))
    let forward = 0;
    let strafe = 0;
    if (this.heldKeys.has('KeyW')) forward += 1;
    if (this.heldKeys.has('KeyS')) forward -= 1;
    if (this.heldKeys.has('KeyD')) strafe -= 1;
    if (this.heldKeys.has('KeyA')) strafe += 1;

    const fwdX = Math.sin(this.camYaw);
    const fwdZ = Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let mx = fwdX * forward + rightX * strafe;
    let mz = fwdZ * forward + rightZ * strafe;
    const mLen = Math.hypot(mx, mz);
    if (mLen > 0) {
      mx /= mLen;
      mz /= mLen;
    }

    // 2. Skydiving & Parachute Glide controls
    if (player.skydiving || player.parachuteOpen) {
      if (!player.parachuteOpen && this.jumpBufferTimer > 0) {
        this.jumpBufferTimer = 0;
        player.parachuteOpen = true;
        player.rig.parachuteGroup.visible = true;
        soundEngine.playParachuteOpen();
        this.setAnnouncement('PARACHUTE DEPLOYED · STEER WITH WASD', 2.2);
      }
      const glideSpeed = player.parachuteOpen ? 18.5 : 26.5;
      const moveX = mLen > 0 ? mx : fwdX * 0.45;
      const moveZ = mLen > 0 ? mz : fwdZ * 0.45;
      player.vx = moveX * glideSpeed;
      player.vz = moveZ * glideSpeed;
      return;
    }

    const sprinting = (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight')) && forward > 0 && !this.mouseRightDown;
    player.isSprinting = sprinting && mLen > 0;

    // Jump
    if (this.jumpBufferTimer > 0 && player.grounded) {
      this.jumpBufferTimer = 0;
      player.vy = JUMP_VELOCITY;
      player.grounded = false;
      soundEngine.playDash();
    }

    // Tactical Dash (F or C)
    if (this.dashBufferTimer > 0 && player.dashCooldown <= 0 && player.dashTimer <= 0) {
      this.dashBufferTimer = 0;
      player.dashTimer = DASH_DURATION;
      player.dashCooldown = DASH_COOLDOWN;
      player.dashDirX = mLen > 0 ? mx : fwdX;
      player.dashDirZ = mLen > 0 ? mz : fwdZ;
      soundEngine.playDash();
      this.spawnParticles(player.x, player.y + 0.5, player.z, 8, 0x94a3b8, 6, 0.3);
    }

    if (player.dashTimer <= 0) {
      const activeW = player.weapons[player.activeSlot];
      const spec = activeW ? WEAPONS[activeW.id] : WEAPONS.pistol;
      const baseSpd = player.isSprinting ? SPRINT_SPEED : WALK_SPEED;
      const adsMult = this.mouseRightDown ? 0.68 : 1;
      const healMult = player.healTimer > 0 ? 0.5 : 1;
      const spd = baseSpd * spec.moveSpeedMult * adsMult * healMult;
      player.vx = mx * spd;
      player.vz = mz * spd;
    }

    if (this.slotSwitchQueued !== null && player.weapons[this.slotSwitchQueued]) {
      if (player.activeSlot !== this.slotSwitchQueued) {
        player.activeSlot = this.slotSwitchQueued;
        player.reloadTimer = 0;
        player.reloadingSlot = null;
        player.fireCooldown = Math.max(player.fireCooldown, 0.12);
      }
    }

    if (this.interactQueued) this.tryOpenNearestCrate(player);

    if (this.glooQueued) this.deployGlooWall(player);

    if (this.healQueued && player.medkits > 0 && player.hp < player.maxHp && player.healTimer <= 0) {
      player.healTimer = 1.25;
      player.reloadTimer = 0;
      player.reloadingSlot = null;
    }

    if (this.grenadeQueued && player.grenades > 0) {
      this.throwGrenade(player);
    }

    const w = player.weapons[player.activeSlot];
    if (this.reloadQueued && w) {
      this.startReload(player);
    }

    if (w && player.healTimer <= 0) {
      const spec = WEAPONS[w.id];
      const wantsFire = spec.automatic ? this.mouseLeftDown : this.mouseLeftJustPressed;
      if (wantsFire && player.fireCooldown <= 0 && player.reloadTimer <= 0) {
        if (w.ammoInMag > 0) {
          this.fireWeapon(player);
        } else if (w.reserveAmmo > 0) {
          this.startReload(player);
        }
      }
    }

    this.collectNearbyLoot(player);
  }

  private updateBotAI(bot: Combatant3D, dt: number): void {
    // Skydiving/parachuting AI bots glide smoothly toward island zones
    if (bot.skydiving || bot.parachuteOpen) {
      const targetAngle = ((bot.id * 137.5) % 360) * (Math.PI / 180);
      const targetDist = 45 + (bot.id % 5) * 24;
      const tx = Math.cos(targetAngle) * targetDist;
      const tz = Math.sin(targetAngle) * targetDist;
      const yaw = Math.atan2(tx - bot.x, tz - bot.z);
      const spd = bot.parachuteOpen ? 14 : 20;
      bot.yaw = yaw;
      bot.vx = Math.sin(yaw) * spd;
      bot.vz = Math.cos(yaw) * spd;
      return;
    }

    bot.aiStateTimer = (bot.aiStateTimer || 0) - dt;
    bot.aiReactionTimer = Math.max(0, (bot.aiReactionTimer || 0) - dt);

    const s = this.storm;
    const distFromSafe = Math.hypot(bot.x - s.currentX, bot.z - s.currentZ);
    const outsideSafe = distFromSafe > s.currentRadius * 0.88;

    const aimNoise = this.difficulty === 'LEGEND' ? 0.035 : this.difficulty === 'VETERAN' ? 0.075 : 0.14;
    const visionRange = this.difficulty === 'LEGEND' ? 115 : this.difficulty === 'VETERAN' ? 95 : 75;
    const reactionDelay = this.difficulty === 'LEGEND' ? 0.16 : this.difficulty === 'VETERAN' ? 0.28 : 0.45;

    let closestTarget: Combatant3D | null = null;
    let closestDist = visionRange;
    if (this.matchPhase !== 'WARMUP') {
      for (const other of this.combatants) {
        if (!other.alive || other.id === bot.id || other.teamId === bot.teamId) continue;
        if (other.inPlane || other.skydiving || other.parachuteOpen) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d < closestDist && this.hasLineOfSight(bot.x, bot.y + 1.4, bot.z, other.x, other.y + 1.4, other.z)) {
          closestDist = d;
          closestTarget = other;
        }
      }
    }

    if (bot.hp < 52 && bot.medkits > 0 && bot.healTimer <= 0 && (!closestTarget || closestDist > 45)) {
      bot.healTimer = 1.25;
    }

    if (closestTarget && bot.hp < 46 && bot.glooWalls > 0 && this.difficulty !== 'ROOKIE' && Math.random() < 0.025) {
      bot.yaw = Math.atan2(closestTarget.x - bot.x, closestTarget.z - bot.z);
      this.deployGlooWall(bot);
    }

    this.botSelectBestWeapon(bot, closestDist);

    let mx = 0;
    let mz = 0;

    if (outsideSafe && (!closestTarget || distFromSafe > s.currentRadius * 0.98)) {
      const yawSafe = Math.atan2(s.targetX - bot.x, s.targetZ - bot.z);
      mx = Math.sin(yawSafe);
      mz = Math.cos(yawSafe);
      bot.yaw = yawSafe;
      bot.isSprinting = true;
    } else if (closestTarget) {
      const dx = closestTarget.x - bot.x;
      const dz = closestTarget.z - bot.z;
      const horiz = Math.max(0.1, Math.hypot(dx, dz));
      const targetYaw = Math.atan2(dx, dz) + Math.sin(this.matchElapsed * 2.8 + bot.id) * aimNoise;
      const targetPitch = Math.atan2(-(closestTarget.y - bot.y), horiz);
      bot.yaw = targetYaw;
      bot.pitch = targetPitch;
      bot.isSprinting = false;

      if ((bot.aiStateTimer || 0) <= 0) {
        bot.aiStrafeDir = Math.random() < 0.5 ? 1 : -1;
        bot.aiStateTimer = 0.8 + Math.random() * 1.1;
      }

      const activeW = bot.weapons[bot.activeSlot];
      const desiredRange = activeW?.id === 'shotgun' ? 20 : activeW?.id === 'awm' ? 78 : 42;
      const push = closestDist > desiredRange + 8 ? 0.65 : closestDist < desiredRange - 8 ? -0.65 : 0;
      const strafeYaw = targetYaw + (Math.PI / 2) * (bot.aiStrafeDir || 1);
      mx = Math.sin(targetYaw) * push + Math.sin(strafeYaw) * 0.85;
      mz = Math.cos(targetYaw) * push + Math.cos(strafeYaw) * 0.85;

      if (bot.dashCooldown <= 0 && bot.dashTimer <= 0 && (bot.hp < 45 || closestDist < 16) && Math.random() < 0.03) {
        bot.dashTimer = DASH_DURATION;
        bot.dashCooldown = DASH_COOLDOWN * 1.3;
        bot.dashDirX = Math.sin(strafeYaw);
        bot.dashDirZ = Math.cos(strafeYaw);
      }

      if (bot.aiTargetId !== closestTarget.id) {
        bot.aiTargetId = closestTarget.id;
        bot.aiReactionTimer = reactionDelay;
      }

      if ((bot.aiReactionTimer || 0) <= 0 && bot.healTimer <= 0) {
        const w = bot.weapons[bot.activeSlot];
        if (w && bot.fireCooldown <= 0 && bot.reloadTimer <= 0) {
          if (w.ammoInMag > 0) this.fireWeapon(bot);
          else if (w.reserveAmmo > 0) this.startReload(bot);
        }
      }
    } else {
      bot.aiTargetId = null;
      let targetX = s.targetX;
      let targetZ = s.targetZ;
      let foundCrate = false;

      let bestDist = 55;
      if (this.matchPhase !== 'WARMUP') {
        for (const c of this.crates) {
          if (c.opened) continue;
          const d = Math.hypot(c.x - bot.x, c.z - bot.z);
          if (d < bestDist) {
            bestDist = d;
            targetX = c.x;
            targetZ = c.z;
            foundCrate = true;
            if (d < CRATE_INTERACT_RANGE) this.openCrate(c, bot);
          }
        }
      }

      if (!foundCrate) {
        if ((bot.aiStateTimer || 0) <= 0 || Math.hypot((bot.aiWaypointX || 0) - bot.x, (bot.aiWaypointZ || 0) - bot.z) < 8) {
          if (this.matchPhase === 'WARMUP') {
            const a = Math.random() * Math.PI * 2;
            const r = 6 + Math.random() * 18;
            bot.aiWaypointX = Math.cos(a) * r;
            bot.aiWaypointZ = Math.sin(a) * r;
            bot.aiStateTimer = 1.6 + Math.random() * 1.4;
          } else {
            const leader = this.combatants[this.localPlayerIndex];
            if (leader && leader.alive && bot.teamId === leader.teamId && !bot.isPlayer) {
              const a = Math.random() * Math.PI * 2;
              const r = 6 + Math.random() * 10;
              bot.aiWaypointX = leader.x + Math.cos(a) * r;
              bot.aiWaypointZ = leader.z + Math.sin(a) * r;
              bot.aiStateTimer = 1.6 + Math.random() * 1.4;
            } else {
              const a = Math.random() * Math.PI * 2;
              const r = Math.random() * Math.max(15, s.currentRadius * 0.65);
              bot.aiWaypointX = s.currentX + Math.cos(a) * r;
              bot.aiWaypointZ = s.currentZ + Math.sin(a) * r;
              bot.aiStateTimer = 3 + Math.random() * 3;
            }
          }
        }
        targetX = bot.aiWaypointX || s.targetX;
        targetZ = bot.aiWaypointZ || s.targetZ;
      }

      const yaw = Math.atan2(targetX - bot.x, targetZ - bot.z);
      mx = Math.sin(yaw);
      mz = Math.cos(yaw);
      bot.yaw = yaw;
      bot.pitch = 0;
      bot.isSprinting = this.matchPhase !== 'WARMUP';

      const w = bot.weapons[bot.activeSlot];
      if (w && w.ammoInMag < WEAPONS[w.id].magSize && w.reserveAmmo > 0) {
        this.startReload(bot);
      }
    }

    const mLen = Math.hypot(mx, mz);
    if (mLen > 0.01 && bot.dashTimer <= 0) {
      const w = bot.weapons[bot.activeSlot];
      const spec = w ? WEAPONS[w.id] : WEAPONS.pistol;
      const spd = (bot.isSprinting ? SPRINT_SPEED * 0.88 : WALK_SPEED * 0.9) * spec.moveSpeedMult;
      bot.vx = (mx / mLen) * spd;
      bot.vz = (mz / mLen) * spd;
    } else if (bot.dashTimer <= 0) {
      bot.vx = 0;
      bot.vz = 0;
    }

    if (this.matchPhase !== 'WARMUP') {
      this.collectNearbyLoot(bot);
    }
  }

  private botSelectBestWeapon(bot: Combatant3D, dist: number): void {
    let bestSlot: 0 | 1 | 2 = bot.activeSlot;
    let bestScore = -1;
    for (let i = 0; i < 3; i++) {
      const w = bot.weapons[i];
      if (!w || (w.ammoInMag === 0 && w.reserveAmmo === 0)) continue;
      let score = 10;
      if (w.id === 'ak47' || w.id === 'scar') score = 42;
      else if (w.id === 'smg') score = dist < 45 ? 38 : 25;
      else if (w.id === 'shotgun') score = dist < 24 ? 48 : 14;
      else if (w.id === 'awm') score = dist > 55 ? 50 : 22;
      if (score > bestScore) {
        bestScore = score;
        bestSlot = i as 0 | 1 | 2;
      }
    }
    if (bestSlot !== bot.activeSlot) {
      bot.activeSlot = bestSlot;
      bot.reloadTimer = 0;
      bot.reloadingSlot = null;
    }
  }

  private updateCombatantPhysics(c: Combatant3D, dt: number): void {
    if (c.fireCooldown > 0) c.fireCooldown = Math.max(0, c.fireCooldown - dt);
    if (c.dashCooldown > 0) c.dashCooldown = Math.max(0, c.dashCooldown - dt);
    if (c.hitFlashTimer > 0) c.hitFlashTimer = Math.max(0, c.hitFlashTimer - dt);
    if (c.muzzleFlashTimer > 0) c.muzzleFlashTimer = Math.max(0, c.muzzleFlashTimer - dt);
    if (c.recoilOffset > 0) c.recoilOffset = Math.max(0, c.recoilOffset - dt * 6);

    if (c.reloadTimer > 0) {
      c.reloadTimer -= dt;
      if (c.reloadTimer <= 0) {
        c.reloadTimer = 0;
        const slot = c.reloadingSlot;
        c.reloadingSlot = null;
        if (slot !== null) {
          const w = c.weapons[slot];
          if (w) {
            const spec = WEAPONS[w.id];
            const take = Math.min(spec.magSize - w.ammoInMag, w.reserveAmmo);
            w.ammoInMag += take;
            w.reserveAmmo -= take;
          }
        }
      }
    }

    if (c.healTimer > 0) {
      c.healTimer -= dt;
      if (c.healTimer <= 0) {
        c.healTimer = 0;
        if (c.medkits > 0) {
          c.medkits -= 1;
          c.hp = Math.min(c.maxHp, c.hp + 55);
          if (c.isPlayer) soundEngine.playPickup();
          this.spawnParticles(c.x, c.y + 1.0, c.z, 10, 0x10b981, 4.5, 0.4);
        }
      }
    }

    if (c.dashTimer > 0) {
      c.dashTimer -= dt;
      c.vx = c.dashDirX * DASH_SPEED;
      c.vz = c.dashDirZ * DASH_SPEED;
    }

    // Horizontal motion + vertical gravity (skydiving & parachute descent use controlled fall velocity)
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    if (c.skydiving || c.parachuteOpen) {
      const groundYAir = groundHeightAt(c.x, c.z);
      if (!c.parachuteOpen && c.y <= groundYAir + CHUTE_AUTO_ALTITUDE) {
        c.parachuteOpen = true;
        c.rig.parachuteGroup.visible = true;
        if (c.isPlayer) {
          soundEngine.playParachuteOpen();
          this.setAnnouncement('PARACHUTE DEPLOYED · STEER TO DROP ZONE', 2.2);
        }
      }
      const targetFall = c.parachuteOpen ? -10.5 : -21.0;
      c.vy = THREE.MathUtils.damp(c.vy, targetFall, 6, dt);
      c.y += c.vy * dt;
    } else {
      c.vy -= GRAVITY * dt;
      c.y += c.vy * dt;
    }

    // Playable perimeter clamp
    c.x = THREE.MathUtils.clamp(c.x, -PLAYABLE_HALF + 2, PLAYABLE_HALF - 2);
    c.z = THREE.MathUtils.clamp(c.z, -PLAYABLE_HALF + 2, PLAYABLE_HALF - 2);

    // Resolve horizontal obstacle collisions (skip while airborne above obstacles)
    if (!c.skydiving && !c.parachuteOpen) {
      for (const obs of this.colliders) {
        if (!obs.blocksMovement) continue;
        if (c.y > obs.baseY + obs.height - 0.15) continue;

        if (obs.radius) {
          const dx = c.x - obs.x;
          const dz = c.z - obs.z;
          const dist = Math.hypot(dx, dz);
          const minD = c.radius + obs.radius;
          if (dist < minD && dist > 0.001) {
            const push = minD - dist;
            c.x += (dx / dist) * push;
            c.z += (dz / dist) * push;
          }
        } else if (obs.rotY) {
          const cosR = Math.cos(obs.rotY);
          const sinR = Math.sin(obs.rotY);
          const relX = c.x - obs.x;
          const relZ = c.z - obs.z;
          const lx = relX * cosR - relZ * sinR;
          const lz = relX * sinR + relZ * cosR;
          const cx = Math.max(-obs.halfW, Math.min(lx, obs.halfW));
          const cz = Math.max(-obs.halfD, Math.min(lz, obs.halfD));
          const dx = lx - cx;
          const dz = lz - cz;
          const distSq = dx * dx + dz * dz;
          if (distSq < c.radius * c.radius) {
            const dist = Math.sqrt(distSq);
            let pushX = 0;
            let pushZ = 0;
            if (dist > 0.001) {
              const push = c.radius - dist;
              pushX = (dx / dist) * push;
              pushZ = (dz / dist) * push;
            } else {
              pushZ = (lz >= 0 ? 1 : -1) * (obs.halfD + c.radius - Math.abs(lz));
            }
            c.x += pushX * cosR + pushZ * sinR;
            c.z += -pushX * sinR + pushZ * cosR;
          }
        } else {
          const closestX = Math.max(obs.x - obs.halfW, Math.min(c.x, obs.x + obs.halfW));
          const closestZ = Math.max(obs.z - obs.halfD, Math.min(c.z, obs.z + obs.halfD));
          const dx = c.x - closestX;
          const dz = c.z - closestZ;
          const distSq = dx * dx + dz * dz;
          if (distSq < c.radius * c.radius) {
            const dist = Math.sqrt(distSq);
            if (dist > 0.001) {
              const push = c.radius - dist;
              c.x += (dx / dist) * push;
              c.z += (dz / dist) * push;
            } else {
              c.z = obs.z - obs.halfD - c.radius;
            }
          }
        }
      }
    }

    // Ground height resolution & parachute landing
    const groundY = groundHeightAt(c.x, c.z);
    if (c.y <= groundY) {
      c.y = groundY;
      c.vy = 0;
      c.grounded = true;
      if (c.skydiving || c.parachuteOpen) {
        c.skydiving = false;
        c.parachuteOpen = false;
        c.rig.parachuteGroup.visible = false;
        if (c.isPlayer && this.matchPhase === 'PARACHUTE') {
          this.matchPhase = 'COMBAT';
          soundEngine.playPickup();
          this.setAnnouncement('LANDED · LOOT GUNS & FIGHT', 2.8);
        }
      }
    } else {
      c.grounded = false;
    }
  }

  private animateOperatorRig(c: Combatant3D, dt: number): void {
    const rig = c.rig;
    rig.root.position.set(c.x, c.y, c.z);
    rig.root.rotation.y = c.yaw;
    rig.parachuteGroup.visible = c.parachuteOpen;

    if (c.skydiving && !c.parachuteOpen) {
      // Belly-down skydiving pose
      rig.hips.rotation.x = THREE.MathUtils.damp(rig.hips.rotation.x, 1.15, 10, dt);
      rig.leftLeg.rotation.x = 0.25;
      rig.rightLeg.rotation.x = 0.3;
      rig.torso.rotation.x = 0.15;
      rig.head.rotation.x = -0.55;
      rig.hips.position.y = 0.92;
    } else if (c.parachuteOpen) {
      // Hanging tactical parachute harness pose with gentle sway
      rig.hips.rotation.x = THREE.MathUtils.damp(rig.hips.rotation.x, 0.08, 10, dt);
      rig.leftLeg.rotation.x = Math.sin(this.matchElapsed * 2.4 + c.id) * 0.15;
      rig.rightLeg.rotation.x = -Math.sin(this.matchElapsed * 2.4 + c.id) * 0.15;
      rig.torso.rotation.x = 0.06;
      rig.head.rotation.x = -0.05;
      rig.hips.position.y = 0.92;
      rig.parachuteGroup.rotation.z = Math.sin(this.matchElapsed * 1.9 + c.id) * 0.04;
    } else {
      rig.hips.rotation.x = THREE.MathUtils.damp(rig.hips.rotation.x, 0, 14, dt);
      const speed = Math.hypot(c.vx, c.vz);
      if (speed > 0.6 && c.grounded) {
        c.runCycle += dt * speed * 1.1;
        const swing = Math.sin(c.runCycle) * (c.isSprinting ? 0.78 : 0.55);
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.hips.position.y = 0.92 + Math.abs(Math.cos(c.runCycle)) * 0.06;
      } else {
        rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 12, dt);
        rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 12, dt);
        rig.hips.position.y = THREE.MathUtils.damp(rig.hips.position.y, 0.92, 12, dt);
      }

      const forwardLean = c.dashTimer > 0 ? 0.35 : c.isSprinting ? 0.16 : 0.02;
      rig.torso.rotation.x = THREE.MathUtils.damp(rig.torso.rotation.x, forwardLean - c.pitch * 0.35, 14, dt);
      rig.head.rotation.x = THREE.MathUtils.damp(rig.head.rotation.x, -c.pitch * 0.45, 14, dt);
    }

    rig.weaponGroup.position.z = 0.32 - c.recoilOffset * 0.16;
    rig.muzzleFlash.visible = c.muzzleFlashTimer > 0;
    rig.armorPlate.visible = c.armor > 0;

    // Hit flash material highlight
    const flashEmissive = c.hitFlashTimer > 0 ? 0xffffff : 0x000000;
    for (const m of rig.hitMaterials) {
      m.emissive.setHex(flashEmissive);
      m.emissiveIntensity = c.hitFlashTimer > 0 ? 0.75 : 0;
    }
  }

  private animateCratesAndLoot(dt: number): void {
    const t = this.matchElapsed;
    for (const item of this.loot) {
      item.mesh.rotation.y += dt * 1.8;
      item.mesh.position.y = item.y + Math.sin(t * 3.2 + item.bobPhase) * 0.12;
    }
    for (const crate of this.crates) {
      if (!crate.opened) {
        crate.beaconMesh.rotation.y += dt * 1.2;
      }
    }
  }

  private updateThirdPersonCamera(player: Combatant3D, dt: number): void {
    // Cinematic Aerial Airplane Camera overlooking the 3D Island
    if (player.inPlane) {
      if (Math.abs(this.camera.fov - 72) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 72, 8, dt);
        this.camera.updateProjectionMatrix();
      }
      const pFwdX = Math.sin(this.planeYaw);
      const pFwdZ = Math.cos(this.planeYaw);
      const desiredX = this.planeX - pFwdX * 26 + Math.sin(this.camYaw - this.planeYaw) * 6;
      const desiredY = PLANE_ALTITUDE + 8.5;
      const desiredZ = this.planeZ - pFwdZ * 26;

      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredX, 8, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredY, 8, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredZ, 8, dt);
      this.camera.position.copy(this.camPos);

      const lookX = this.planeX + pFwdX * 18;
      const lookY = PLANE_ALTITUDE - 12;
      const lookZ = this.planeZ + pFwdZ * 18;
      this.camLookAt.x = THREE.MathUtils.damp(this.camLookAt.x, lookX, 10, dt);
      this.camLookAt.y = THREE.MathUtils.damp(this.camLookAt.y, lookY, 10, dt);
      this.camLookAt.z = THREE.MathUtils.damp(this.camLookAt.z, lookZ, 10, dt);
      this.camera.lookAt(this.camLookAt);
      this.sunLight.position.set(this.planeX + 55, 110, this.planeZ + 40);
      this.sunLight.target.position.set(this.planeX, 0, this.planeZ);
      return;
    }

    const activeScope = player.weapons[player.activeSlot]?.scope || '2x';
    const isAds = this.mouseRightDown && !player.skydiving && !player.parachuteOpen;
    const targetFov = isAds ? SCOPES[activeScope].fov : player.skydiving ? 78 : player.parachuteOpen ? 72 : player.isSprinting ? 75 : 68;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 12, dt);
      this.camera.updateProjectionMatrix();
    }

    const inAir = player.skydiving || player.parachuteOpen;
    const camDist = inAir ? 7.6 : isAds ? (activeScope === '8x' ? 2.2 : activeScope === '6x' ? 2.5 : 3.0) : 5.3;
    const rightShift = inAir ? 0.0 : isAds ? (activeScope === '8x' || activeScope === '6x' ? 0.65 : 0.88) : 0.85;
    const upShift = inAir ? 3.1 : isAds ? 1.88 : 2.15;

    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    const fwdX = Math.sin(this.camYaw) * cosP;
    const fwdY = -sinP;
    const fwdZ = Math.cos(this.camYaw) * cosP;

    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let desiredX = player.x - fwdX * camDist - rightX * rightShift;
    let desiredY = player.y + upShift - fwdY * camDist;
    let desiredZ = player.z - fwdZ * camDist - rightZ * rightShift;

    // Prevent camera from clipping below terrain surface
    const groundCam = groundHeightAt(desiredX, desiredZ);
    if (desiredY < groundCam + 0.75) {
      desiredY = groundCam + 0.75;
    }

    const shakeX = (Math.random() - 0.5) * this.shakeMag;
    const shakeY = (Math.random() - 0.5) * this.shakeMag;

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredX, 18, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredY, 18, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredZ, 18, dt);

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);

    // Look ahead along aim ray
    const lookDist = 32;
    const targetLookX = player.x + fwdX * lookDist - rightX * (rightShift * 0.65);
    const targetLookY = player.y + (inAir ? 0.8 : 1.55) + fwdY * lookDist;
    const targetLookZ = player.z + fwdZ * lookDist - rightZ * (rightShift * 0.65);

    this.camLookAt.x = THREE.MathUtils.damp(this.camLookAt.x, targetLookX, 22, dt);
    this.camLookAt.y = THREE.MathUtils.damp(this.camLookAt.y, targetLookY, 22, dt);
    this.camLookAt.z = THREE.MathUtils.damp(this.camLookAt.z, targetLookZ, 22, dt);
    this.camera.lookAt(this.camLookAt);

    // Keep directional shadow camera centered near player
    this.sunLight.position.set(player.x + 55, player.y + 85, player.z + 40);
    this.sunLight.target.position.set(player.x, player.y, player.z);
  }

  private startReload(c: Combatant3D): void {
    const w = c.weapons[c.activeSlot];
    if (!w) return;
    const spec = WEAPONS[w.id];
    if (w.ammoInMag >= spec.magSize || w.reserveAmmo <= 0 || c.reloadTimer > 0) return;
    c.reloadTimer = spec.reloadTime;
    c.reloadingSlot = c.activeSlot;
    c.healTimer = 0;
    if (c.isPlayer) soundEngine.playReload();
  }

  private fireWeapon(c: Combatant3D): void {
    const w = c.weapons[c.activeSlot];
    if (!w) return;
    const spec = WEAPONS[w.id];

    w.ammoInMag -= 1;
    c.fireCooldown = spec.fireInterval;
    c.muzzleFlashTimer = 0.055;
    c.recoilOffset = Math.min(1.0, spec.recoilKick * 12);
    c.shotsFired += spec.pellets;

    // Muzzle world position
    const fwdX = Math.sin(c.yaw);
    const fwdZ = Math.cos(c.yaw);
    const rightX = Math.cos(c.yaw);
    const rightZ = -Math.sin(c.yaw);
    const muzzleX = c.x + fwdX * 0.95 - rightX * 0.25;
    const muzzleY = c.y + 1.38;
    const muzzleZ = c.z + fwdZ * 0.95 - rightZ * 0.25;

    // Compute exact aim direction from camera center crosshair for player, or direct pitch/yaw for bots
    if (c.isPlayer) {
      this.camera.getWorldDirection(_vec3Dir);
      _vec3A.copy(this.camera.position).addScaledVector(_vec3Dir, 65);
      _vec3Dir.set(_vec3A.x - muzzleX, _vec3A.y - muzzleY, _vec3A.z - muzzleZ).normalize();
      this.camPitch = THREE.MathUtils.clamp(this.camPitch - spec.recoilKick * 0.55, -0.45, 0.72);
      this.muzzlePointLight.position.set(muzzleX, muzzleY + 0.1, muzzleZ);
      this.muzzlePointLight.intensity = 5.5;
    } else {
      const cosP = Math.cos(c.pitch);
      _vec3Dir.set(Math.sin(c.yaw) * cosP, -Math.sin(c.pitch), Math.cos(c.yaw) * cosP).normalize();
    }

    const spreadScale = c.isPlayer && this.mouseRightDown ? spec.spread * SCOPES[w.scope].spreadMult : spec.spread;

    for (let p = 0; p < spec.pellets; p++) {
      const sx = _vec3Dir.x + (Math.random() - 0.5) * 2 * spreadScale;
      const sy = _vec3Dir.y + (Math.random() - 0.5) * 2 * spreadScale;
      const sz = _vec3Dir.z + (Math.random() - 0.5) * 2 * spreadScale;
      const len = Math.hypot(sx, sy, sz) || 1;
      this.spawnProjectile(
        c.id,
        muzzleX,
        muzzleY,
        muzzleZ,
        (sx / len) * spec.bulletSpeed,
        (sy / len) * spec.bulletSpeed,
        (sz / len) * spec.bulletSpeed,
        spec.damage,
        spec.range,
        spec.color
      );
    }

    this.gunPings.push({ x: c.x, z: c.z, age: 0 });

    const player = this.combatants[0];
    if (c.isPlayer) {
      soundEngine.playGunshot(w.id, 1);
      this.shakeMag = Math.max(this.shakeMag, spec.recoilKick * 2.2);
    } else if (player && player.alive) {
      const dist = Math.hypot(c.x - player.x, c.z - player.z);
      const scale = Math.max(0, 1 - dist / 145);
      if (scale > 0.04) soundEngine.playGunshot(w.id, scale * 0.75);
    }

    if (w.ammoInMag === 0 && w.reserveAmmo > 0) {
      this.startReload(c);
    }
  }

  private spawnProjectile(
    ownerId: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    damage: number,
    maxRange: number,
    colorHexStr: string
  ): void {
    for (const p of this.projectiles) {
      if (!p.active) {
        p.active = true;
        p.ownerId = ownerId;
        p.x = x;
        p.y = y;
        p.z = z;
        p.prevX = x;
        p.prevY = y;
        p.prevZ = z;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.damage = damage;
        p.distTraveled = 0;
        p.maxRange = maxRange;
        (p.mesh.material as THREE.MeshBasicMaterial).color.set(colorHexStr);
        p.mesh.position.set(x, y, z);
        p.mesh.lookAt(x + vx, y + vy, z + vz);
        p.mesh.visible = true;
        return;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.prevX = p.x;
      p.prevY = p.y;
      p.prevZ = p.z;
      const dx = p.vx * dt;
      const dy = p.vy * dt;
      const dz = p.vz * dt;
      p.x += dx;
      p.y += dy;
      p.z += dz;
      p.distTraveled += Math.hypot(dx, dy, dz);
      p.mesh.position.set(p.x, p.y, p.z);

      if (
        p.distTraveled >= p.maxRange ||
        Math.abs(p.x) > PLAYABLE_HALF + 25 ||
        Math.abs(p.z) > PLAYABLE_HALF + 25 ||
        p.y < groundHeightAt(p.x, p.z)
      ) {
        if (p.y < groundHeightAt(p.x, p.z)) {
          this.spawnParticles(p.x, groundHeightAt(p.x, p.z) + 0.1, p.z, 3, 0x94a3b8, 4.5, 0.22);
        }
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      // Check obstacle hit (supports rotated Gloo Walls via local-space OBB check)
      let hitWall = false;
      for (const obs of this.colliders) {
        if (!obs.blocksBullets) continue;
        if (p.y < obs.baseY || p.y > obs.baseY + obs.height) continue;
        let inHit = false;
        if (obs.rotY) {
          const cosR = Math.cos(obs.rotY);
          const sinR = Math.sin(obs.rotY);
          const relX = p.x - obs.x;
          const relZ = p.z - obs.z;
          const lx = relX * cosR - relZ * sinR;
          const lz = relX * sinR + relZ * cosR;
          inHit = Math.abs(lx) <= obs.halfW && Math.abs(lz) <= obs.halfD;
        } else {
          inHit = Math.abs(p.x - obs.x) <= obs.halfW && Math.abs(p.z - obs.z) <= obs.halfD;
        }
        if (inHit) {
          hitWall = true;
          const sparkColor = obs.kind === 'gloo_wall' ? 0x22d3ee : obs.kind === 'barrel' ? 0xfb923c : 0xfde047;
          this.spawnParticles(p.x, p.y, p.z, 5, sparkColor, 6.5, 0.22);
          if (obs.destructible) {
            this.damageObstacle(obs, p.damage, p.ownerId);
          }
          break;
        }
      }
      if (hitWall) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      // Check combatant hit (capsule height [y, y + PLAYER_HEIGHT] with Free Fire headshot zone, no friendly fire)
      const attacker = this.combatants.find((a) => a.id === p.ownerId) || null;
      for (const c of this.combatants) {
        if (!c.alive || c.id === p.ownerId) continue;
        if (c.inPlane || c.skydiving || c.parachuteOpen) continue;
        if (attacker && c.teamId === attacker.teamId) continue;
        if (p.y < c.y || p.y > c.y + PLAYER_HEIGHT) continue;
        const horizDist = Math.hypot(p.x - c.x, p.z - c.z);
        if (horizDist <= c.radius + 0.34) {
          p.active = false;
          p.mesh.visible = false;
          const isHeadshot = p.y >= c.y + 1.44;
          const finalDamage = isHeadshot ? Math.round(p.damage * 1.75) : p.damage;
          if (attacker) attacker.shotsHit += 1;
          const activeW = attacker?.weapons[attacker.activeSlot];
          const wName = activeW ? WEAPONS[activeW.id].name : 'Weapon';
          this.applyDamage(c, finalDamage, attacker, wName, false, isHeadshot);
          break;
        }
      }
    }
  }

  private throwGrenade(c: Combatant3D): void {
    c.grenades -= 1;
    this.camera.getWorldDirection(_vec3Dir);
    const dirX = c.isPlayer ? _vec3Dir.x : Math.sin(c.yaw);
    const dirY = c.isPlayer ? _vec3Dir.y + 0.25 : 0.28;
    const dirZ = c.isPlayer ? _vec3Dir.z : Math.cos(c.yaw);

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xea580c, emissive: 0x9a3412, emissiveIntensity: 0.6 })
    );
    const ringGeo = new THREE.RingGeometry(0.2, 11.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
    );
    ringMesh.visible = false;

    const startX = c.x;
    const startY = c.y + 1.5;
    const startZ = c.z;
    mesh.position.set(startX, startY, startZ);
    this.scene.add(mesh, ringMesh);

    this.grenades.push({
      id: this.nextGrenadeId++,
      ownerId: c.id,
      x: startX,
      y: startY,
      z: startZ,
      vx: dirX * 22,
      vy: Math.max(4.5, dirY * 16),
      vz: dirZ * 22,
      elapsed: 0,
      fuseTime: 1.45,
      radius: 11.5,
      damage: 95,
      mesh,
      ringMesh,
    });
    if (c.isPlayer) soundEngine.playDash();
  }

  private updateGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.elapsed += dt;
      g.vy -= GRAVITY * 0.85 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;

      const gy = groundHeightAt(g.x, g.z);
      if (g.y <= gy + 0.18) {
        g.y = gy + 0.18;
        g.vy = Math.abs(g.vy) * 0.35;
        g.vx *= 0.65;
        g.vz *= 0.65;
        g.ringMesh.visible = true;
        g.ringMesh.position.set(g.x, gy + 0.12, g.z);
      }
      g.mesh.position.set(g.x, g.y, g.z);

      if (g.elapsed >= g.fuseTime) {
        this.detonateExplosion(g.x, g.y, g.z, g.radius, g.damage, g.ownerId, 'Frag Grenade');
        this.scene.remove(g.mesh, g.ringMesh);
        this.grenades.splice(i, 1);
      }
    }
  }

  private detonateExplosion(
    x: number,
    y: number,
    z: number,
    radius: number,
    maxDamage: number,
    ownerId: number | null,
    weaponName: string
  ): void {
    const player = this.combatants[0];
    const distP = player ? Math.hypot(x - player.x, z - player.z) : 999;
    const scale = Math.max(0, 1 - distP / 140);
    soundEngine.playExplosion(scale);

    if (distP < 90) this.shakeMag = Math.max(this.shakeMag, (1 - distP / 90) * 0.45);
    if (distP < 36) this.hitstopTimer = 0.045;

    this.spawnParticles(x, y + 0.6, z, 26, 0xfb923c, 16, 0.55);
    this.spawnParticles(x, y + 0.6, z, 14, 0x475569, 8, 0.8);
    this.spawnExplosionRing(x, y + 0.3, z, radius);

    const owner = ownerId ? this.combatants.find((c) => c.id === ownerId) || null : null;
    for (const c of this.combatants) {
      if (!c.alive) continue;
      if (owner && c.teamId === owner.teamId && c.id !== owner.id) continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d <= radius) {
        const falloff = 1 - (d / radius) * 0.65;
        this.applyDamage(c, Math.round(maxDamage * falloff), owner, weaponName, true);
      }
    }

    for (const obs of this.colliders) {
      if (!obs.destructible || obs.hp <= 0) continue;
      if (Math.hypot(obs.x - x, obs.z - z) <= radius) {
        this.damageObstacle(obs, maxDamage, ownerId);
      }
    }
  }

  private damageObstacle(obs: WorldBoxCollider, dmg: number, attackerId: number | null): void {
    obs.hp -= dmg;
    if (obs.hp <= 0) {
      obs.blocksBullets = false;
      obs.blocksMovement = false;
      obs.destructible = false;
      if (obs.mesh) obs.mesh.visible = false;
      if (obs.kind === 'barrel' && !obs.exploded) {
        obs.exploded = true;
        this.detonateExplosion(obs.x, obs.baseY + 0.8, obs.z, 13, 95, attackerId, 'Fuel Barrel');
      } else if (obs.kind === 'gloo_wall') {
        this.spawnParticles(obs.x, obs.baseY + 1.1, obs.z, 18, 0x22d3ee, 9, 0.48);
        soundEngine.playArmorCrack();
      } else {
        this.spawnParticles(obs.x, obs.baseY + 0.8, obs.z, 12, 0xc2b280, 7, 0.45);
      }
    }
  }

  private applyDamage(
    victim: Combatant3D,
    rawDamage: number,
    attacker: Combatant3D | null,
    weaponName: string,
    isExplosive: boolean,
    isHeadshot = false,
    fromNetwork = false
  ): void {
    if (!victim.alive) return;
    if (this.matchPhase === 'WARMUP' || victim.inPlane || victim.skydiving || victim.parachuteOpen) return;

    if (!fromNetwork && this.isMultiplayerMatch && attacker?.isPlayer && multiplayerClient.isConnected()) {
      multiplayerClient.sendCombatDamage({
        targetId: victim.id,
        damage: rawDamage,
        attackerUid: this.localUid,
        weaponName,
        isHeadshot,
      });
    }

    let armorAbsorb = 0;
    let hpDamage = rawDamage;
    let brokeArmor = false;

    if (victim.armor > 0) {
      armorAbsorb = Math.min(victim.armor, Math.round(rawDamage * 0.65));
      victim.armor -= armorAbsorb;
      hpDamage = Math.max(1, rawDamage - armorAbsorb);
      if (victim.armor === 0) brokeArmor = true;
    }

    victim.hp -= hpDamage;
    victim.hitFlashTimer = 0.1;

    if (attacker && attacker.id !== victim.id) {
      attacker.damageDealt += armorAbsorb + hpDamage;
    }

    this.spawnParticles(
      victim.x,
      victim.y + (isHeadshot ? 1.68 : 1.2),
      victim.z,
      isHeadshot ? 11 : 7,
      isHeadshot ? 0xfbbf24 : armorAbsorb > 0 ? 0x38bdf8 : 0xef4444,
      6.5,
      0.32
    );

    if (attacker?.isPlayer && victim.id !== attacker.id) {
      this.hitmarkerTimer = 0.18;
      this.hitmarkerKill = victim.hp <= 0;
      if (isHeadshot) {
        this.headshotTimer = 0.6;
        soundEngine.playHeadshot();
      } else if (brokeArmor) {
        soundEngine.playArmorCrack();
      } else {
        soundEngine.playHitmarker(armorAbsorb > 0);
      }
    }

    if (victim.isPlayer) {
      this.damageFlash = Math.min(0.85, this.damageFlash + 0.45);
      this.shakeMag = Math.max(this.shakeMag, isExplosive ? 0.35 : 0.16);
      if (brokeArmor) soundEngine.playArmorCrack();
    }

    if (victim.hp <= 0) {
      victim.hp = 0;
      this.handleElimination(victim, attacker, weaponName);
    }
  }

  private handleElimination(victim: Combatant3D, attacker: Combatant3D | null, weaponName: string): void {
    if (!victim.alive) return;
    victim.alive = false;
    victim.rig.root.visible = false;

    if (attacker && attacker.id !== victim.id) {
      attacker.kills += 1;
      if (attacker.isPlayer) {
        soundEngine.playElimination();
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.04);
        this.setAnnouncement(`ELIMINATED ${victim.name.toUpperCase()}`, 2.0);
      }
    }

    this.killFeed.unshift({
      id: this.nextKillFeedId++,
      killerName: attacker ? attacker.name : 'STORM',
      victimName: victim.name,
      weaponName,
      killerIsPlayer: Boolean(attacker?.isPlayer),
      victimIsPlayer: victim.isPlayer,
      timestamp: this.matchElapsed,
    });
    if (this.killFeed.length > 5) this.killFeed.pop();

    this.spawnParticles(victim.x, victim.y + 1.0, victim.z, 16, 0xef4444, 8, 0.45);

    // Drop weapon & armor
    const dropWeapon = victim.weapons.find((w) => w && w.id !== 'pistol');
    if (dropWeapon) {
      this.spawnLootItem(victim.x - 1.0, victim.z, 'weapon', 1, dropWeapon.id);
    }
    this.spawnLootItem(victim.x + 1.0, victim.z, 'armor', 45);
    if (victim.medkits > 0) {
      this.spawnLootItem(victim.x, victim.z + 1.0, 'medkit', 1);
    }

    if (victim.isPlayer && this.mode === 'PLAYING') {
      const aliveRemaining = this.combatants.filter((c) => c.alive).length;
      this.finishMatch(false, aliveRemaining + 1, attacker ? attacker.name : weaponName);
    }
  }

  private tryOpenNearestCrate(c: Combatant3D): void {
    let best: Crate3D | null = null;
    let bestDist = CRATE_INTERACT_RANGE;
    for (const crate of this.crates) {
      if (crate.opened) continue;
      const d = Math.hypot(crate.x - c.x, crate.z - c.z);
      if (d < bestDist) {
        bestDist = d;
        best = crate;
      }
    }
    if (best) this.openCrate(best, c);
  }

  private openCrate(crate: Crate3D, opener: Combatant3D): void {
    if (crate.opened) return;
    crate.opened = true;
    crate.beaconMesh.visible = false;
    crate.mesh.scale.set(1, 0.55, 1);

    if (opener.isPlayer) {
      soundEngine.playPickup();
      if (this.isMultiplayerMatch && multiplayerClient.isConnected()) {
        multiplayerClient.sendCrateOpen(crate.id);
      }
    }
    this.spawnParticles(crate.x, crate.y + 1.0, crate.z, 12, crate.isAirdrop ? 0xf59e0b : 0x38bdf8, 7, 0.4);

    const pool: WeaponId[] = crate.isAirdrop
      ? ['ak47', 'awm', 'shotgun', 'scar']
      : ['smg', 'ak47', 'scar', 'shotgun', 'awm'];
    const weaponPick = pool[Math.floor(Math.random() * pool.length)];

    this.spawnLootItem(crate.x - 1.4, crate.z + 1.2, 'weapon', 1, weaponPick);
    this.spawnLootItem(crate.x + 1.4, crate.z + 1.2, 'armor', crate.isAirdrop ? 75 : 50);
    this.spawnLootItem(crate.x, crate.z - 1.5, Math.random() < 0.4 ? 'gloo_wall' : Math.random() < 0.65 ? 'medkit' : 'grenade', 2);
    const scopeDrop: ScopeId = crate.isAirdrop ? (Math.random() < 0.55 ? '8x' : '6x') : (Math.random() < 0.5 ? '4x' : '2x');
    this.spawnLootItem(crate.x + 1.4, crate.z - 1.2, 'scope', 1, undefined, scopeDrop);
  }

  private collectNearbyLoot(c: Combatant3D): void {
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const item = this.loot[i];
      if (Math.hypot(item.x - c.x, item.z - c.z) > c.radius + 1.45) continue;

      let consumed = false;
      if (item.kind === 'armor' && c.armor < c.maxArmor) {
        c.armor = Math.min(c.maxArmor, c.armor + item.amount);
        consumed = true;
      } else if (item.kind === 'medkit' && c.medkits < 4) {
        c.medkits += 1;
        consumed = true;
      } else if (item.kind === 'grenade' && c.grenades < 4) {
        c.grenades += 1;
        consumed = true;
      } else if (item.kind === 'gloo_wall' && c.glooWalls < GLOO_WALL_MAX) {
        c.glooWalls = Math.min(GLOO_WALL_MAX, c.glooWalls + Math.max(1, item.amount));
        consumed = true;
      } else if (item.kind === 'scope' && item.scopeId) {
        const activeW = c.weapons[c.activeSlot];
        if (activeW && activeW.scope !== item.scopeId) {
          activeW.scope = item.scopeId;
          if (c.isPlayer) {
            this.setAnnouncement(`${WEAPONS[activeW.id].shortName} · ${SCOPES[item.scopeId].label} SCOPE EQUIPPED`, 1.8);
          }
          consumed = true;
        }
      } else if (item.kind === 'weapon' && item.weaponId) {
        const wId = item.weaponId;
        const spec = WEAPONS[wId];
        const existingIdx = c.weapons.findIndex((w) => w?.id === wId);
        if (existingIdx !== -1) {
          const ex = c.weapons[existingIdx]!;
          if (ex.reserveAmmo < spec.reserveMax) {
            ex.reserveAmmo = Math.min(spec.reserveMax, ex.reserveAmmo + spec.magSize * 2);
            consumed = true;
          }
        } else {
          let targetSlot = c.weapons.findIndex((w) => w === null);
          if (targetSlot === -1 && !c.isPlayer && c.weapons[0]?.id === 'pistol') {
            targetSlot = 0;
          }
          if (targetSlot !== -1) {
            c.weapons[targetSlot] = {
              id: wId,
              ammoInMag: spec.magSize,
              reserveAmmo: spec.magSize * 3,
              scope: defaultScopeForWeapon(wId),
            };
            if (c.weapons[c.activeSlot]?.id === 'pistol') {
              c.activeSlot = targetSlot as 0 | 1 | 2;
            }
            consumed = true;
          }
        }
      }

      if (consumed) {
        if (c.isPlayer) soundEngine.playPickup();
        this.dynamicGroup.remove(item.mesh);
        this.loot.splice(i, 1);
      }
    }
  }

  private updateStorm(dt: number): void {
    const s = this.storm;
    s.timer -= dt;

    if (s.state === 'WAITING') {
      if (s.timer <= 0) {
        s.state = 'SHRINKING';
        const idx = Math.min(STORM_PHASES.length - 1, s.phase - 1);
        const dur = STORM_PHASES[idx].shrink;
        s.duration = dur;
        s.timer = dur;
        s.startX = s.currentX;
        s.startZ = s.currentZ;
        s.startRadius = s.currentRadius;
        this.setAnnouncement(`PHASE ${s.phase} ZONE CLOSING`, 2.6);
      }
    } else {
      const progress = Math.min(1, 1 - s.timer / Math.max(0.1, s.duration));
      s.currentX = s.startX + (s.targetX - s.startX) * progress;
      s.currentZ = s.startZ + (s.targetZ - s.startZ) * progress;
      s.currentRadius = s.startRadius + (s.targetRadius - s.startRadius) * progress;

      if (s.timer <= 0) {
        if (s.phase < STORM_PHASES.length) {
          s.phase += 1;
          const next = STORM_PHASES[s.phase - 1];
          s.state = 'WAITING';
          s.timer = next.wait;
          s.duration = next.wait;
          s.damagePerSec = next.damage;

          const angle = Math.random() * Math.PI * 2;
          const maxShift = Math.max(0, (s.currentRadius - next.targetRadius) * 0.5);
          const shift = Math.random() * maxShift;
          s.targetX = THREE.MathUtils.clamp(s.currentX + Math.cos(angle) * shift, -110, 110);
          s.targetZ = THREE.MathUtils.clamp(s.currentZ + Math.sin(angle) * shift, -110, 110);
          s.targetRadius = next.targetRadius;
        } else {
          s.timer = 0;
          s.currentRadius = STORM_PHASES[STORM_PHASES.length - 1].targetRadius;
        }
      }
    }

    this.stormWallMesh.position.set(s.currentX, 24, s.currentZ);
    this.stormWallMesh.scale.set(s.currentRadius, 1, s.currentRadius);
    this.stormTargetRing.position.set(s.targetX, groundHeightAt(s.targetX, s.targetZ) + 0.35, s.targetZ);
    this.stormTargetRing.scale.set(s.targetRadius, 1, s.targetRadius);

    for (const c of this.combatants) {
      if (!c.alive || c.inPlane || c.skydiving || c.parachuteOpen) continue;
      if (Math.hypot(c.x - s.currentX, c.z - s.currentZ) > s.currentRadius) {
        c.hp -= s.damagePerSec * dt;
        if (c.isPlayer) this.damageFlash = Math.max(this.damageFlash, 0.35);
        if (c.hp <= 0) {
          c.hp = 0;
          this.handleElimination(c, null, 'VORAX Storm');
        }
      }
    }
  }

  private hasLineOfSight(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): boolean {
    const steps = 12;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = x1 + (x2 - x1) * t;
      const sy = y1 + (y2 - y1) * t;
      const sz = z1 + (z2 - z1) * t;
      if (sy < groundHeightAt(sx, sz)) return false;
      for (const obs of this.colliders) {
        if (!obs.blocksBullets) continue;
        if (sy > obs.baseY + obs.height) continue;
        if (obs.rotY) {
          const cosR = Math.cos(obs.rotY);
          const sinR = Math.sin(obs.rotY);
          const relX = sx - obs.x;
          const relZ = sz - obs.z;
          const lx = relX * cosR - relZ * sinR;
          const lz = relX * sinR + relZ * cosR;
          if (Math.abs(lx) < obs.halfW && Math.abs(lz) < obs.halfD) return false;
        } else if (Math.abs(sx - obs.x) < obs.halfW && Math.abs(sz - obs.z) < obs.halfD) {
          return false;
        }
      }
    }
    return true;
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed: number,
    maxLife: number
  ): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (!p.active) {
        p.active = true;
        p.isRing = false;
        p.x = x;
        p.y = y;
        p.z = z;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.7;
        const spd = speed * (0.4 + Math.random() * 0.8);
        p.vx = Math.cos(theta) * Math.sin(phi) * spd;
        p.vy = Math.cos(phi) * spd + 1.5;
        p.vz = Math.sin(theta) * Math.sin(phi) * spd;
        p.life = 0;
        p.maxLife = maxLife * (0.75 + Math.random() * 0.5);
        p.gravity = 12;
        p.baseScale = 0.7 + Math.random() * 0.8;
        (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
        p.mesh.position.set(x, y, z);
        p.mesh.scale.setScalar(p.baseScale);
        p.mesh.visible = true;
        spawned++;
        if (spawned >= count) return;
      }
    }
  }

  private spawnExplosionRing(x: number, y: number, z: number, radius: number): void {
    for (const p of this.particles) {
      if (!p.active) {
        p.active = true;
        p.isRing = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = 0;
        p.vy = 0;
        p.vz = 0;
        p.life = 0;
        p.maxLife = 0.35;
        p.gravity = 0;
        p.baseScale = radius * 3.5;
        (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xfb923c);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.75;
        p.mesh.position.set(x, y, z);
        p.mesh.scale.setScalar(1);
        p.mesh.visible = true;
        return;
      }
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.life / p.maxLife;
      if (p.isRing) {
        p.mesh.scale.setScalar(1 + t * p.baseScale);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.65;
      } else {
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.scale.setScalar(p.baseScale * (1 - t * 0.5));
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      }
    }
  }

  private finishMatch(won: boolean, placement: number, eliminatedBy: string | null): void {
    this.mode = 'ENDED';
    this.releaseLock();
    const player = this.combatants[this.localPlayerIndex] || this.combatants[0];
    const accuracy = player.shotsFired > 0 ? Math.round((player.shotsHit / player.shotsFired) * 100) : 0;

    if (won) {
      soundEngine.playVictory();
      this.setAnnouncement('BOOYAH · CHAMPION SQUAD', 4);
    } else {
      soundEngine.playDefeat();
    }

    const { previousVr, newVr, vrDelta } = recordMatchResult(
      placement,
      TOTAL_COMBATANTS,
      player.kills,
      player.damageDealt,
      this.difficulty
    );

    this.syncHud();

    setTimeout(() => {
      this.callbacks.onMatchEnd({
        won,
        placement,
        totalCombatants: TOTAL_COMBATANTS,
        kills: player.kills,
        damageDealt: Math.round(player.damageDealt),
        accuracy,
        survivalSeconds: Math.round(this.matchElapsed),
        eliminatedBy,
        vrDelta,
        previousVr,
        newVr,
        difficulty: this.difficulty,
      });
    }, 650);
  }

  private setAnnouncement(text: string, duration = 2.5): void {
    this.announcementText = text;
    this.announcementTimer = duration;
  }

  private syncHud(): void {
    const player = this.combatants[this.localPlayerIndex] || this.combatants[0];
    if (!player) return;

    const aliveCount = this.combatants.filter((c) => c.alive).length;
    const inStorm = Math.hypot(player.x - this.storm.currentX, player.z - this.storm.currentZ) > this.storm.currentRadius;

    let interactPrompt: string | null = null;
    for (const crate of this.crates) {
      if (!crate.opened && Math.hypot(crate.x - player.x, crate.z - player.z) < CRATE_INTERACT_RANGE) {
        interactPrompt = crate.isAirdrop ? 'Press E · Open Supply Drop' : 'Press E · Open Crate';
        break;
      }
    }

    const activeSpec = player.weapons[player.activeSlot]
      ? WEAPONS[player.weapons[player.activeSlot]!.id]
      : WEAPONS.pistol;

    const squadMembers = this.combatants
      .filter((c) => c.teamId === player.teamId)
      .slice(0, 4)
      .map((c) => ({
        id: c.id,
        name: c.name,
        hp: Math.ceil(c.hp),
        maxHp: c.maxHp,
        armor: Math.ceil(c.armor),
        alive: c.alive,
        isLocal: c.isPlayer,
        isHuman: Boolean(c.isPlayer || c.isHumanRemote),
      }));

    const allies = this.combatants
      .filter((c) => c.teamId === player.teamId && !c.isPlayer)
      .map((c) => ({ x: c.x, z: c.z, name: c.name, alive: c.alive }));

    const playersInPlane = this.combatants.filter((c) => c.alive && c.inPlane).length;
    const altitudeMeters = Math.max(0, Math.round(player.y - groundHeightAt(player.x, player.z)));

    const activeScope: ScopeId = player.weapons[player.activeSlot]?.scope || '2x';

    this.callbacks.onHudUpdate({
      hp: Math.ceil(player.hp),
      maxHp: player.maxHp,
      armor: Math.ceil(player.armor),
      maxArmor: player.maxArmor,
      aliveCount,
      totalCombatants: TOTAL_COMBATANTS,
      kills: player.kills,
      damageDealt: Math.round(player.damageDealt),
      medkits: player.medkits,
      grenades: player.grenades,
      glooWalls: player.glooWalls,
      matchPhase: this.matchPhase,
      phaseTimer: Math.max(0, Math.ceil(this.phaseTimer)),
      altitudeMeters,
      parachuteDeployed: player.parachuteOpen,
      canOpenParachute: player.skydiving && !player.parachuteOpen && altitudeMeters > 8,
      playersInPlane,
      activeScope,
      weapons: ([0, 1, 2] as const).map((slot) => {
        const w = player.weapons[slot];
        if (!w) {
          return {
            slot,
            id: null,
            name: 'Empty',
            shortName: '—',
            ammoInMag: 0,
            magSize: 0,
            reserveAmmo: 0,
            color: '#475569',
            scope: '2x' as ScopeId,
          };
        }
        const spec = WEAPONS[w.id];
        return {
          slot,
          id: w.id,
          name: spec.name,
          shortName: spec.shortName,
          ammoInMag: w.ammoInMag,
          magSize: spec.magSize,
          reserveAmmo: w.reserveAmmo,
          color: spec.color,
          scope: w.scope,
        };
      }),
      activeSlot: player.activeSlot,
      isReloading: player.reloadTimer > 0,
      reloadProgress: player.reloadTimer > 0 ? 1 - player.reloadTimer / activeSpec.reloadTime : 0,
      isHealing: player.healTimer > 0,
      healProgress: player.healTimer > 0 ? 1 - player.healTimer / 1.25 : 0,
      dashReadyRatio: player.dashCooldown <= 0 ? 1 : 1 - player.dashCooldown / DASH_COOLDOWN,
      isSprinting: player.isSprinting,
      isAds: this.mouseRightDown,
      pointerLocked: this.pointerLocked,
      inStorm,
      stormPhase: this.storm.phase,
      stormState: this.storm.state,
      stormTimer: Math.max(0, Math.ceil(this.storm.timer)),
      interactPrompt,
      killFeed: [...this.killFeed],
      announcement: this.announcementText,
      hitmarkerActive: this.hitmarkerTimer > 0,
      hitmarkerKill: this.hitmarkerKill,
      hitmarkerHeadshot: this.headshotTimer > 0,
      aimLocked: this.aimLocked,
      aimTargetDist: this.aimTargetDist,
      damageFlash: this.damageFlash,
      squadMembers,
      minimap: {
        playableHalf: PLAYABLE_HALF,
        playerX: player.x,
        playerZ: player.z,
        playerYaw: player.yaw,
        stormX: this.storm.currentX,
        stormZ: this.storm.currentZ,
        stormRadius: this.storm.currentRadius,
        nextStormX: this.storm.targetX,
        nextStormZ: this.storm.targetZ,
        nextStormRadius: this.storm.targetRadius,
        crates: this.crates.filter((c) => !c.opened).map((c) => ({ x: c.x, z: c.z, isAirdrop: c.isAirdrop })),
        pingEnemies: this.gunPings.map((p) => ({ x: p.x, z: p.z, age: p.age })),
        allies,
      },
    });
  }
}
