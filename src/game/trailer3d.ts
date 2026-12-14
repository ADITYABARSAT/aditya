import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { trailerSound } from './trailerAudio';
import {
  createArmoredBuggy,
  createParachuteRig,
  createStyledOperator,
  createTrailerLootPedestal,
  createTransportPlane,
  SQUAD_SKINS,
  TRAILER_LOOT_ITEMS,
  TrailerOperatorRig,
} from './trailerAssets';

export interface TrailerStateSnapshot {
  time: number;
  duration: number;
  playing: boolean;
  sceneNumber: 1 | 2 | 3 | 4 | 5 | 6;
  sceneTitle: string;
  startPressed: boolean;
  collectedLootCount: number;
  finished: boolean;
}

const _camTarget = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export const TRAILER_DURATION = 30.0;

export class VoraxTrailerEngine {
  private mountEl: HTMLElement;
  private onUpdate: (state: TrailerStateSnapshot) => void;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private fxLight: THREE.PointLight;

  // Scene groups toggled per timestamp for crisp 60fps
  private lobbyGroup = new THREE.Group();
  private islandGroup = new THREE.Group();
  private lootRoomGroup = new THREE.Group();
  private battleGroup = new THREE.Group();

  // Animated actors & props
  private lobbySquad: TrailerOperatorRig[] = [];
  private plane!: { group: THREE.Group; propellers: THREE.Mesh[] };
  private skyHero!: TrailerOperatorRig;
  private parachute!: THREE.Group;
  private windStreaks: THREE.Mesh[] = [];

  private lootHero!: TrailerOperatorRig;
  private lootMeshes: THREE.Group[] = [];

  private battleHero!: TrailerOperatorRig;
  private battleAlly!: TrailerOperatorRig;
  private battleEnemies: TrailerOperatorRig[] = [];
  private buggy!: { group: THREE.Group; wheels: THREE.Mesh[] };
  private tracers: Array<{ mesh: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3; phase: number }> = [];
  private smokePuffs: THREE.Mesh[] = [];
  private explosionDomes: Array<{ mesh: THREE.Mesh; triggerTime: number }> = [];

  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();

  private currentTime = 0;
  private playing = true;
  private camPos = new THREE.Vector3(0, 2.2, 6);
  private camLook = new THREE.Vector3(0, 1.3, 0);
  private hudTimer = 0;

  constructor(mountEl: HTMLElement, onUpdate: (state: TrailerStateSnapshot) => void) {
    this.mountEl = mountEl;
    this.onUpdate = onUpdate;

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
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(mountEl.clientWidth || window.innerWidth, mountEl.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mountEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1018);
    this.scene.fog = new THREE.FogExp2(0x0b1018, 0.0032);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = (mountEl.clientWidth || window.innerWidth) / Math.max(1, mountEl.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.2, 1200);

    // Three-point outdoor/cinematic lighting
    const hemi = new THREE.HemisphereLight(0xa5c8ff, 0x2b241d, 0.72);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffdfb8, 2.0);
    this.sunLight.position.set(45, 75, 40);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const d = 65;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight, this.sunLight.target);

    const rim = new THREE.DirectionalLight(0x60a5fa, 0.55);
    rim.position.set(-50, 30, -60);
    this.scene.add(rim);

    this.fxLight = new THREE.PointLight(0xfb923c, 0, 40, 2);
    this.scene.add(this.fxLight);

    this.buildLobbyScene();
    this.buildIslandAndSkyScene();
    this.buildLootBuildingScene();
    this.buildBattleScene();

    this.scene.add(this.lobbyGroup, this.islandGroup, this.lootRoomGroup, this.battleGroup);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.clock.start();
    this.emitHud();
    this.scheduleNextFrame();
  }

  private buildLobbyScene(): void {
    // Futuristic holographic deck
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x131924, roughness: 0.32, metalness: 0.78 });
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(11, 12, 0.6, 8), deckMat);
    deck.position.y = -0.3;
    deck.receiveShadow = true;
    this.lobbyGroup.add(deck);

    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.42, 64), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.lobbyGroup.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 1.62, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.02;
    this.lobbyGroup.add(innerRing);

    // Hangar energy pillars
    const pillarGeo = new THREE.BoxGeometry(0.45, 7, 0.45);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x0284c7,
      emissiveIntensity: 0.4,
      roughness: 0.3,
      metalness: 0.7,
    });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(Math.cos(a) * 9.8, 3.5, Math.sin(a) * 9.8);
      p.lookAt(0, 3.5, 0);
      this.lobbyGroup.add(p);
    }

    // 4 Squad Operators with distinct skins
    const positions = [
      [0, 0, 0],
      [-2.2, 0, -1.6],
      [2.2, 0, -1.6],
      [0, 0, -3.1],
    ];
    SQUAD_SKINS.forEach((skin, idx) => {
      const op = createStyledOperator(skin);
      op.root.position.set(positions[idx][0], positions[idx][1], positions[idx][2]);
      op.root.rotation.y = idx === 0 ? 0 : idx === 1 ? 0.25 : idx === 2 ? -0.25 : 0;
      this.lobbyGroup.add(op.root);
      this.lobbySquad.push(op);
    });
  }

  private buildIslandAndSkyScene(): void {
    // Huge 900x900 3D Island with Mountains, Winding River, Forests, Towns, Roads & Factories
    const islandSize = 900;
    const geo = new THREE.PlaneGeometry(islandSize, islandSize, 96, 96);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const cGrass = new THREE.Color(0x2d4728);
    const cMountain = new THREE.Color(0x4b5563);
    const cSnow = new THREE.Color(0xdbeafe);
    const cSand = new THREE.Color(0x9a845e);
    const cRoad = new THREE.Color(0x272e38);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dist = Math.hypot(x, z);
      const islandMask = THREE.MathUtils.smoothstep(dist, 420, 210);

      // Mountain ridge on north-west
      const mtn = Math.max(0, Math.sin(x * 0.012 - 0.8) * Math.cos(z * 0.012 + 0.5)) * 46 * islandMask;
      const rolling = (Math.sin(x * 0.025) * Math.cos(z * 0.025) * 6 + 6) * islandMask;
      // River channel carving diagonally
      const riverCenter = Math.sin(z * 0.014) * 55 + 25;
      const riverDist = Math.abs(x - riverCenter);
      const riverCut = riverDist < 18 ? (1 - riverDist / 18) * 9 : 0;

      const y = Math.max(-2.5, rolling + mtn - riverCut);
      pos.setY(i, y);

      const onRoad = Math.abs(x + 70) < 4.5 || Math.abs(z - 40) < 4.5;
      if (y < 0.8) tmp.copy(cSand);
      else if (onRoad && dist < 300) tmp.copy(cRoad);
      else if (y > 32) tmp.copy(cSnow);
      else if (y > 18) tmp.copy(cMountain);
      else tmp.copy(cGrass);

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrain = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.04 })
    );
    terrain.receiveShadow = true;
    this.islandGroup.add(terrain);

    // Ocean + River water plane at y=0
    const water = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 1400),
      new THREE.MeshStandardMaterial({ color: 0x0f3b5c, roughness: 0.16, metalness: 0.65 })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.0;
    this.islandGroup.add(water);

    // City Town Clusters & Industrial Factory Smokestacks
    const bldgMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72, metalness: 0.22 });
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.25,
      roughness: 0.3,
    });
    for (let i = 0; i < 42; i++) {
      const cx = -110 + ((i * 53) % 140) - 70;
      const cz = -90 + ((i * 79) % 180);
      const h = 7 + (i % 5) * 4.5;
      const b = new THREE.Mesh(new THREE.BoxGeometry(8 + (i % 3) * 3, h, 8 + ((i + 1) % 3) * 3), i % 3 === 0 ? winMat : bldgMat);
      b.position.set(cx, h / 2 + 2, cz);
      b.castShadow = true;
      b.receiveShadow = true;
      this.islandGroup.add(b);
    }

    // Factory Complex with Smokestacks
    const factory = new THREE.Mesh(new THREE.BoxGeometry(36, 12, 22), bldgMat);
    factory.position.set(85, 8, -45);
    this.islandGroup.add(factory);
    for (let s = 0; s < 3; s++) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 24, 10), bldgMat);
      stack.position.set(74 + s * 11, 18, -45);
      this.islandGroup.add(stack);
    }

    // Instanced Island Forest Trees (220 trees)
    const treeCount = 220;
    const coneGeo = new THREE.ConeGeometry(2.8, 8.5, 7);
    coneGeo.translate(0, 4.2, 0);
    const treeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const trees = new THREE.InstancedMesh(coneGeo, treeMat, treeCount);
    for (let i = 0; i < treeCount; i++) {
      const a = i * 2.39996;
      const r = 45 + ((i * 37) % 240);
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r;
      _dummy.position.set(tx, 3.5, tz);
      _dummy.scale.setScalar(0.85 + (i % 5) * 0.12);
      _dummy.updateMatrix();
      trees.setMatrixAt(i, _dummy.matrix);
      _color.setRGB(0.09, 0.24 + (i % 4) * 0.03, 0.12);
      trees.setColorAt(i, _color);
    }
    trees.instanceMatrix.needsUpdate = true;
    if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
    trees.computeBoundingSphere();
    this.islandGroup.add(trees);

    // Transport Plane
    this.plane = createTransportPlane();
    this.plane.group.position.set(0, 118, -160);
    this.islandGroup.add(this.plane.group);

    // Skydiving / Parachute Hero
    this.skyHero = createStyledOperator(SQUAD_SKINS[0]);
    this.parachute = createParachuteRig();
    this.skyHero.root.add(this.parachute);
    this.islandGroup.add(this.skyHero.root);

    // Wind streaks around skydiver
    const streakGeo = new THREE.BoxGeometry(0.05, 3.2, 0.05);
    const streakMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.45 });
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(streakGeo, streakMat);
      this.skyHero.root.add(m);
      this.windStreaks.push(m);
    }
  }

  private buildLootBuildingScene(): void {
    // Detailed Concrete Compound Interior for Scene 4 (14-20s)
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.85, metalness: 0.08 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.78, metalness: 0.14 });
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x1a2029, roughness: 0.5, metalness: 0.55 });

    const floor = new THREE.Mesh(new THREE.BoxGeometry(36, 0.4, 24), floorMat);
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    this.lootRoomGroup.add(floor);

    // Walls & open skylight beams
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(36, 7, 0.6), wallMat);
    backWall.position.set(0, 3.5, -12);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 24), wallMat);
    leftWall.position.set(-18, 3.5, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7, 24), wallMat);
    rightWall.position.set(18, 3.5, 0);
    this.lootRoomGroup.add(backWall, leftWall, rightWall);

    // Overhead skylight rafters
    for (let rx = -14; rx <= 14; rx += 7) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 24), tableMat);
      beam.position.set(rx, 6.8, 0);
      this.lootRoomGroup.add(beam);
    }

    // Two long armory racks / shelves & 15 Loot Pedestals along sweeping S-path
    this.lootHero = createStyledOperator(SQUAD_SKINS[0]);
    this.lootRoomGroup.add(this.lootHero.root);

    TRAILER_LOOT_ITEMS.forEach((spec, idx) => {
      const col = idx % 8;
      const row = Math.floor(idx / 8);
      const lx = -12 + col * 3.4;
      const lz = row === 0 ? -4.5 : 3.2;

      const pedestal = createTrailerLootPedestal(spec);
      pedestal.position.set(lx, 0, lz);
      this.lootRoomGroup.add(pedestal);
      this.lootMeshes.push(pedestal);
    });
  }

  private buildBattleScene(): void {
    // Urban Battleground Street & Buildings (Scene 5: 20-28s & Scene 6: 28-30s)
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x202630, roughness: 0.88, metalness: 0.08 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78, metalness: 0.15 });
    const containerMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.55, metalness: 0.4 });
    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, metalness: 0.1 });

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), roadMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.battleGroup.add(ground);

    // Street buildings flanking left & right
    const leftBuildings = [
      [-18, 8, -28, 12, 16, 16],
      [-19, 6, -4, 14, 12, 18],
      [-18, 9, 22, 12, 18, 16],
    ];
    const rightBuildings = [
      [18, 7, -26, 12, 14, 16],
      [19, 10, 0, 14, 20, 18],
      [18, 6, 26, 12, 12, 16],
    ];
    for (const [x, y, z, w, h, d] of [...leftBuildings, ...rightBuildings]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concreteMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.battleGroup.add(m);
    }

    // Street cover barriers & shipping containers
    const coverSpecs = [
      [-4, 0.75, -4, 4.5, 1.5, 1.0],
      [4.5, 0.75, -12, 4.5, 1.5, 1.0],
      [-5.5, 1.6, -18, 3.2, 3.2, 7.5],
      [5.5, 1.6, -26, 3.2, 3.2, 7.5],
    ];
    coverSpecs.forEach(([x, y, z, w, h, d], i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), i >= 2 ? containerMat : barrierMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.battleGroup.add(m);
    });

    // Hero + Squadmate (Teamwork!)
    this.battleHero = createStyledOperator(SQUAD_SKINS[0]);
    this.battleAlly = createStyledOperator(SQUAD_SKINS[2]);
    this.battleGroup.add(this.battleHero.root, this.battleAlly.root);

    // 4 Enemy Combatants down the street
    const enemyPositions = [
      [3.5, 0, -24],
      [-4.2, 0, -32],
      [6.0, 0, -36],
      [0, 0, -42],
    ];
    enemyPositions.forEach(([ex, ey, ez], idx) => {
      const enemy = createStyledOperator(SQUAD_SKINS[idx % 2 === 0 ? 1 : 3]);
      enemy.root.position.set(ex, ey, ez);
      enemy.root.rotation.y = 0;
      this.battleGroup.add(enemy.root);
      this.battleEnemies.push(enemy);
    });

    // Armored Tactical Buggy
    this.buggy = createArmoredBuggy();
    this.buggy.group.position.set(6, 0, -45);
    this.battleGroup.add(this.buggy.group);

    // Tracer bolts for intense gunfight
    const tracerGeo = new THREE.BoxGeometry(0.08, 0.08, 2.2);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xfbbf24 : 0xef4444 });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      this.battleGroup.add(mesh);
      this.tracers.push({
        mesh,
        start: new THREE.Vector3((i % 2 === 0 ? -2 : 3), 1.4, -2),
        end: new THREE.Vector3((i % 2 === 0 ? 3 : -2), 1.3, -34),
        phase: i * 0.21,
      });
    }

    // Smoke grenade clouds
    const smokeGeo = new THREE.SphereGeometry(2.2, 10, 10);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.42,
      roughness: 1,
      depthWrite: false,
    });
    for (let i = 0; i < 10; i++) {
      const puff = new THREE.Mesh(smokeGeo, smokeMat);
      puff.position.set(-2 + (i - 5) * 1.1, 1.5 + (i % 3) * 0.6, -15 + Math.sin(i) * 2.5);
      this.battleGroup.add(puff);
      this.smokePuffs.push(puff);
    }

    // Dramatic 3D Explosions at 22.2s, 25.0s, 27.0s
    const expTriggers = [
      { t: 22.2, x: 4.5, z: -20 },
      { t: 25.0, x: -5.5, z: -28 },
      { t: 27.0, x: 1.5, z: -34 },
    ];
    for (const ex of expTriggers) {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85 })
      );
      dome.position.set(ex.x, 1.0, ex.z);
      dome.visible = false;
      this.battleGroup.add(dome);
      this.explosionDomes.push({ mesh: dome, triggerTime: ex.t });
    }
  }

  public setPlaying(playing: boolean): void {
    this.playing = playing;
    if (playing && this.currentTime >= TRAILER_DURATION) {
      this.seekTo(0);
    }
    if (playing) trailerSound.unlock();
    this.emitHud();
  }

  public seekTo(seconds: number): void {
    this.currentTime = THREE.MathUtils.clamp(seconds, 0, TRAILER_DURATION);
    trailerSound.resetTimeline();
    this.applySceneAtTime(this.currentTime, 0.016);
    this.emitHud();
  }

  public replay(): void {
    this.currentTime = 0;
    this.playing = true;
    trailerSound.unlock();
    trailerSound.resetTimeline();
    this.emitHud();
  }

  private handleResize = (): void => {
    const w = this.mountEl.clientWidth || window.innerWidth;
    const h = Math.max(1, this.mountEl.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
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

    if (this.playing) {
      this.currentTime = Math.min(TRAILER_DURATION, this.currentTime + dt);
      trailerSound.updateTimelineAudio(this.currentTime, this.playing);
      if (this.currentTime >= TRAILER_DURATION) {
        this.playing = false;
        this.emitHud();
      }
    }

    this.applySceneAtTime(this.currentTime, dt);
    this.renderer.render(this.scene, this.camera);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  };

  private applySceneAtTime(t: number, dt: number): void {
    this.lobbyGroup.visible = t < 5.0;
    this.islandGroup.visible = t >= 5.0 && t < 14.0;
    this.lootRoomGroup.visible = t >= 14.0 && t < 20.0;
    this.battleGroup.visible = t >= 20.0;

    this.fxLight.intensity = 0;

    if (t < 5.0) {
      // SCENE 1 (0-5s): Futuristic Lobby + 360 camera orbit + START button beat
      const orbitAngle = t * 0.85;
      _camGoal.set(Math.sin(orbitAngle) * 5.8, 2.05 + Math.sin(t * 0.7) * 0.25, Math.cos(orbitAngle) * 5.8);
      _camTarget.set(0, 1.35, -0.5);
      this.snapOrDampCamera(dt, t < 0.05);

      this.lobbySquad.forEach((op, idx) => {
        op.hips.position.y = 0.94 + Math.sin(t * 2.4 + idx) * 0.015;
        op.torso.rotation.x = idx === 0 && t > 4.0 ? -0.08 : 0.02;
      });
      this.sunLight.position.set(12, 22, 16);
      this.sunLight.target.position.set(0, 1, 0);
    } else if (t < 10.0) {
      // SCENE 2 (5-10s): Military Transport Airplane flying over massive 3D island
      const localT = t - 5.0;
      const planeZ = -130 + localT * 36;
      const planeY = 104 + Math.sin(localT * 0.8) * 1.5;
      this.plane.group.position.set(0, planeY, planeZ);
      this.plane.group.rotation.z = Math.sin(localT * 0.9) * 0.09;
      for (const prop of this.plane.propellers) {
        prop.rotation.z += dt * 38;
      }
      this.skyHero.root.visible = false;

      // Sweeping cinematic angle from front wing around to rear ramp
      const camAng = 0.6 + localT * 0.35;
      _camGoal.set(Math.sin(camAng) * 34, planeY + 9 - localT * 0.8, planeZ + Math.cos(camAng) * 34);
      _camTarget.set(0, planeY - 3, planeZ);
      this.snapOrDampCamera(dt, Math.abs(t - 5.0) < 0.12);

      this.sunLight.position.set(60, 160, planeZ + 50);
      this.sunLight.target.position.set(0, 20, planeZ);
    } else if (t < 14.0) {
      // SCENE 3 (10-14s): Jump & Parachute Descent toward city
      const localT = t - 10.0;
      this.plane.group.position.set(0, 105, 50 + localT * 38);
      for (const prop of this.plane.propellers) prop.rotation.z += dt * 38;

      this.skyHero.root.visible = true;
      const heroY = 92 - localT * 17.5;
      const heroZ = 18 - localT * 14;
      const heroX = Math.sin(localT * 1.4) * 5;
      this.skyHero.root.position.set(heroX, heroY, heroZ);
      this.skyHero.root.rotation.y = Math.PI + Math.sin(localT * 1.4) * 0.18;

      // Open parachute smoothly at 10.55s
      const chuteScale = THREE.MathUtils.clamp((localT - 0.45) * 2.2, 0.01, 1);
      this.parachute.visible = localT > 0.4;
      this.parachute.scale.setScalar(chuteScale);

      // Animate wind streaks rushing upward
      this.windStreaks.forEach((ws, idx) => {
        ws.position.set(
          Math.sin(idx * 2.1) * 5.5,
          ((localT * 18 + idx * 1.7) % 10) - 3,
          Math.cos(idx * 1.7) * 5.5
        );
      });

      // Camera follows right behind player descending toward city
      _camGoal.set(heroX + 1.4, heroY + 3.2, heroZ + 7.2);
      _camTarget.set(heroX, heroY - 3.5, heroZ - 14);
      this.snapOrDampCamera(dt, Math.abs(t - 10.0) < 0.12);

      this.sunLight.position.set(heroX + 45, heroY + 60, heroZ + 40);
      this.sunLight.target.position.set(heroX, 10, heroZ - 20);
    } else if (t < 20.0) {
      // SCENE 4 (14-20s): Interior Building Rapid Looting (all 15 items)
      const localT = t - 14.0;
      const progress = THREE.MathUtils.clamp(localT / 5.7, 0, 1);
      // Sweep row 1 (-12 -> +12 at z=-4.5) then row 2 (+12 -> -10 at z=+3.2)
      let hx = 0;
      let hz = 0;
      let heading = Math.PI / 2;
      if (progress < 0.53) {
        const p = progress / 0.53;
        hx = -13 + p * 25.5;
        hz = -2.8;
        heading = Math.PI / 2;
      } else {
        const p = (progress - 0.53) / 0.47;
        hx = 12.5 - p * 23;
        hz = 2.0;
        heading = -Math.PI / 2;
      }

      this.lootHero.root.position.set(hx, 0, hz);
      this.lootHero.root.rotation.y = heading;
      const stride = localT * 13;
      this.lootHero.leftLeg.rotation.x = Math.sin(stride) * 0.7;
      this.lootHero.rightLeg.rotation.x = -Math.sin(stride) * 0.7;
      this.lootHero.torso.rotation.x = 0.16;

      // Hide each loot item as player sweeps past it
      const collectedIdx = Math.floor(progress * TRAILER_LOOT_ITEMS.length);
      this.lootMeshes.forEach((mesh, idx) => {
        mesh.visible = idx >= collectedIdx;
        mesh.rotation.y = localT * 2.5 + idx;
      });

      _camGoal.set(hx - Math.sin(heading) * 4.5, 2.55, hz + (progress < 0.53 ? 2.4 : 4.2));
      _camTarget.set(hx + Math.sin(heading) * 3, 1.25, hz);
      this.snapOrDampCamera(dt, Math.abs(t - 14.0) < 0.12);

      this.sunLight.position.set(0, 28, 14);
      this.sunLight.target.position.set(hx, 1, hz);
    } else if (t < 28.0) {
      // SCENE 5 (20-28s): Intense 3rd-Person Combat, Teamwork, Vehicles & Explosions
      const localT = t - 20.0;
      const heroZ = 6 - localT * 2.6;
      const heroX = Math.sin(localT * 1.3) * 2.4;
      this.battleHero.root.position.set(heroX, 0, heroZ);
      this.battleHero.root.rotation.y = Math.PI;
      this.battleHero.torso.rotation.x = 0.14;
      this.battleHero.muzzleFlash.visible = Math.sin(localT * 36) > 0.35;
      const stride = localT * 12;
      this.battleHero.leftLeg.rotation.x = Math.sin(stride) * 0.65;
      this.battleHero.rightLeg.rotation.x = -Math.sin(stride) * 0.65;

      // Flanking squadmate (Teamwork!)
      this.battleAlly.root.position.set(-4.2 + Math.cos(localT) * 0.8, 0, heroZ - 3.5);
      this.battleAlly.root.rotation.y = Math.PI - 0.15;
      this.battleAlly.muzzleFlash.visible = Math.cos(localT * 28) > 0.45;
      this.battleAlly.leftLeg.rotation.x = Math.sin(stride + 1) * 0.55;
      this.battleAlly.rightLeg.rotation.x = -Math.sin(stride + 1) * 0.55;

      // Enemies returning fire & dropping as battle escalates
      this.battleEnemies.forEach((en, idx) => {
        const elimTime = 2.0 + idx * 1.75;
        en.root.visible = localT < elimTime;
        en.muzzleFlash.visible = Math.sin(localT * 24 + idx) > 0.55;
        en.root.position.x += Math.sin(localT * 2 + idx) * 0.015;
      });

      // Armored Tactical Buggy driving through combat zone
      const buggyZ = -46 + localT * 6.5;
      this.buggy.group.position.set(4.5, 0, buggyZ);
      for (const w of this.buggy.wheels) w.rotation.x += dt * 12;

      // Bullet tracers
      for (const tr of this.tracers) {
        const p = (localT * 2.6 + tr.phase) % 1;
        tr.mesh.position.lerpVectors(tr.start, tr.end, p);
        tr.mesh.lookAt(tr.end);
      }

      // Smoke grenade billowing
      this.smokePuffs.forEach((puff, i) => {
        const s = 0.8 + Math.sin(localT * 1.5 + i) * 0.25;
        puff.scale.setScalar(s);
      });

      // Explosion fireballs + camera shake + dynamic orange flash light
      let shake = 0.03;
      for (const exp of this.explosionDomes) {
        const age = t - exp.triggerTime;
        if (age >= 0 && age < 0.9) {
          exp.mesh.visible = true;
          const sc = 1 + age * 9.5;
          exp.mesh.scale.setScalar(sc);
          (exp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 * (1 - age / 0.9));
          this.fxLight.position.set(exp.mesh.position.x, 4, exp.mesh.position.z);
          this.fxLight.intensity = (1 - age / 0.9) * 18;
          shake = 0.28 * (1 - age / 0.9);
        } else {
          exp.mesh.visible = false;
        }
      }

      _camGoal.set(
        heroX + 1.1 + (Math.random() - 0.5) * shake,
        2.2 + (Math.random() - 0.5) * shake,
        heroZ + 4.4
      );
      _camTarget.set(heroX, 1.35, heroZ - 18);
      this.snapOrDampCamera(dt, Math.abs(t - 20.0) < 0.12);

      this.sunLight.position.set(25, 42, heroZ + 18);
      this.sunLight.target.position.set(0, 1, heroZ - 12);
    } else {
      // SCENE 6 (28-30s): Quiet Battlefield & Circular Orbit around Victorious Operator
      const localT = t - 28.0;
      const hx = 0;
      const hz = -12;
      this.battleHero.root.position.set(hx, 0, hz);
      this.battleHero.root.rotation.y = 0;
      this.battleHero.leftLeg.rotation.x = 0;
      this.battleHero.rightLeg.rotation.x = 0;
      this.battleHero.torso.rotation.x = -0.04;
      this.battleHero.muzzleFlash.visible = false;
      this.battleAlly.root.visible = false;
      this.battleEnemies.forEach((e) => (e.root.visible = false));
      this.tracers.forEach((tr) => (tr.mesh.visible = false));
      this.explosionDomes.forEach((ex) => (ex.mesh.visible = false));

      const orbit = localT * 0.95;
      _camGoal.set(hx + Math.sin(orbit) * 4.8, 1.85, hz + Math.cos(orbit) * 4.8);
      _camTarget.set(hx, 1.35, hz);
      this.snapOrDampCamera(dt, Math.abs(t - 28.0) < 0.12);

      this.sunLight.position.set(-22, 14, -26); // Golden victory rim sun
      this.sunLight.target.position.set(hx, 1, hz);
    }
  }

  private snapOrDampCamera(dt: number, snap: boolean): void {
    if (snap) {
      this.camPos.copy(_camGoal);
      this.camLook.copy(_camTarget);
    } else {
      const k = 1 - Math.exp(-8 * dt);
      this.camPos.lerp(_camGoal, k);
      this.camLook.lerp(_camTarget, k);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private emitHud(): void {
    const t = this.currentTime;
    let sceneNumber: 1 | 2 | 3 | 4 | 5 | 6 = 1;
    let sceneTitle = 'Futuristic Lobby';
    if (t >= 28) {
      sceneNumber = 6;
      sceneTitle = 'Victory · Last One Standing';
    } else if (t >= 20) {
      sceneNumber = 5;
      sceneTitle = 'Third-Person Street Combat';
    } else if (t >= 14) {
      sceneNumber = 4;
      sceneTitle = 'Armory Loot Sweep';
    } else if (t >= 10) {
      sceneNumber = 3;
      sceneTitle = 'Parachute Drop';
    } else if (t >= 5) {
      sceneNumber = 2;
      sceneTitle = 'Transport Aircraft';
    }

    const lootProgress = t < 14 ? 0 : t >= 20 ? TRAILER_LOOT_ITEMS.length : Math.min(TRAILER_LOOT_ITEMS.length, Math.floor(((t - 14) / 5.7) * TRAILER_LOOT_ITEMS.length));

    this.onUpdate({
      time: t,
      duration: TRAILER_DURATION,
      playing: this.playing,
      sceneNumber,
      sceneTitle,
      startPressed: t >= 3.9 && t < 5.0,
      collectedLootCount: lootProgress,
      finished: t >= TRAILER_DURATION - 0.05,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mountEl) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }
}
