import * as THREE from "three";
import type { Grid } from "../game/grid";
import type { Enemy } from "../game/game";
import {
  BASE_KEEP_HEIGHT,
  BASE_KEEP_SIZE,
  BASE_ROOF_HEIGHT,
  BASE_ROOF_RADIUS,
  CAMERA_AZIMUTH_DEG,
  CAMERA_DISTANCE,
  CAMERA_ELEVATION_DEG,
  CAMERA_FIT_PADDING,
  COLORS,
  ENEMY_BODY_SIZE,
  ENEMY_HEAD_RADIUS,
  GROUND_HEIGHT,
  PATH_HEIGHT,
  SCENE_MAX_HEIGHT,
  SHADOW_MAP_SIZE,
  START_MARKER_HEIGHT,
  SUN_POSITION,
  TILE_SIZE,
} from "./config";

/** The part of game state the renderer is allowed to read. */
export interface RenderState {
  readonly enemies: readonly Enemy[];
}

export class IsoRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private readonly enemyMeshes = new Map<number, THREE.Group>();
  private readonly resizeObserver: ResizeObserver;

  private readonly enemyBodyGeometry = new THREE.BoxGeometry(
    ENEMY_BODY_SIZE,
    ENEMY_BODY_SIZE,
    ENEMY_BODY_SIZE,
  );
  private readonly enemyHeadGeometry = new THREE.SphereGeometry(ENEMY_HEAD_RADIUS, 16, 12);
  private readonly enemyBodyMaterial = new THREE.MeshStandardMaterial({ color: COLORS.enemyBody });
  private readonly enemyHeadMaterial = new THREE.MeshStandardMaterial({ color: COLORS.enemyHead });

  constructor(
    private readonly container: HTMLElement,
    private readonly grid: Grid,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(COLORS.background);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.buildLights();
    this.buildMap();

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  /** Draw one frame from the current game state. */
  render(state: RenderState): void {
    this.syncEnemies(state.enemies);
    this.renderer.render(this.scene, this.camera);
  }

  // ---- Coordinate mapping: the only place grid units become world units. ----

  private worldX(col: number): number {
    return col - (this.grid.cols - 1) / 2;
  }

  private worldZ(row: number): number {
    return row - (this.grid.rows - 1) / 2;
  }

  // ---- Scene construction ----

  private buildLights(): void {
    this.scene.add(
      new THREE.HemisphereLight(COLORS.hemisphereSky, COLORS.hemisphereGround, 0.9),
    );

    const sun = new THREE.DirectionalLight(COLORS.sun, 2.2);
    sun.position.set(SUN_POSITION.x, SUN_POSITION.y, SUN_POSITION.z);
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    const half = Math.max(this.grid.cols, this.grid.rows) * 0.9;
    const cam = sun.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 1;
    cam.far = 40;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);
  }

  private buildMap(): void {
    const groundGeometry = new THREE.BoxGeometry(TILE_SIZE, GROUND_HEIGHT, TILE_SIZE);
    const pathGeometry = new THREE.BoxGeometry(TILE_SIZE, PATH_HEIGHT, TILE_SIZE);
    const groundMaterials = [
      new THREE.MeshStandardMaterial({ color: COLORS.groundA }),
      new THREE.MeshStandardMaterial({ color: COLORS.groundB }),
    ];
    const pathMaterial = new THREE.MeshStandardMaterial({ color: COLORS.path });

    for (let row = 0; row < this.grid.rows; row++) {
      for (let col = 0; col < this.grid.cols; col++) {
        const isPath = this.grid.tileAt(col, row) === "path";
        const mesh = isPath
          ? new THREE.Mesh(pathGeometry, pathMaterial)
          : new THREE.Mesh(groundGeometry, groundMaterials[(col + row) % 2]);
        const height = isPath ? PATH_HEIGHT : GROUND_HEIGHT;
        mesh.position.set(this.worldX(col), height / 2, this.worldZ(row));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
      }
    }

    this.buildStartMarker();
    this.buildBase();
  }

  private buildStartMarker(): void {
    const { col, row } = this.grid.start;
    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(TILE_SIZE * 0.8, START_MARKER_HEIGHT, TILE_SIZE * 0.8),
      new THREE.MeshStandardMaterial({ color: COLORS.startMarker }),
    );
    marker.position.set(
      this.worldX(col),
      PATH_HEIGHT + START_MARKER_HEIGHT / 2,
      this.worldZ(row),
    );
    marker.receiveShadow = true;
    this.scene.add(marker);
  }

  private buildBase(): void {
    const { col, row } = this.grid.base;
    const x = this.worldX(col);
    const z = this.worldZ(row);

    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(TILE_SIZE * 0.9, START_MARKER_HEIGHT, TILE_SIZE * 0.9),
      new THREE.MeshStandardMaterial({ color: COLORS.basePad }),
    );
    pad.position.set(x, PATH_HEIGHT + START_MARKER_HEIGHT / 2, z);
    pad.receiveShadow = true;
    this.scene.add(pad);

    const baseY = PATH_HEIGHT + START_MARKER_HEIGHT;
    const keep = new THREE.Mesh(
      new THREE.BoxGeometry(BASE_KEEP_SIZE, BASE_KEEP_HEIGHT, BASE_KEEP_SIZE),
      new THREE.MeshStandardMaterial({ color: COLORS.baseKeep }),
    );
    keep.position.set(x, baseY + BASE_KEEP_HEIGHT / 2, z);
    keep.castShadow = true;
    keep.receiveShadow = true;
    this.scene.add(keep);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(BASE_ROOF_RADIUS, BASE_ROOF_HEIGHT, 4),
      new THREE.MeshStandardMaterial({ color: COLORS.baseRoof }),
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.set(x, baseY + BASE_KEEP_HEIGHT + BASE_ROOF_HEIGHT / 2, z);
    roof.castShadow = true;
    this.scene.add(roof);
  }

  // ---- Enemies ----

  private createEnemyMesh(): THREE.Group {
    const group = new THREE.Group();
    const body = new THREE.Mesh(this.enemyBodyGeometry, this.enemyBodyMaterial);
    body.position.y = ENEMY_BODY_SIZE / 2;
    body.castShadow = true;
    const head = new THREE.Mesh(this.enemyHeadGeometry, this.enemyHeadMaterial);
    head.position.y = ENEMY_BODY_SIZE + ENEMY_HEAD_RADIUS * 0.7;
    head.castShadow = true;
    group.add(body, head);
    return group;
  }

  private syncEnemies(enemies: readonly Enemy[]): void {
    const live = new Set<number>();
    for (const enemy of enemies) {
      live.add(enemy.id);
      let mesh = this.enemyMeshes.get(enemy.id);
      if (!mesh) {
        mesh = this.createEnemyMesh();
        this.enemyMeshes.set(enemy.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(
        this.worldX(enemy.position.x),
        PATH_HEIGHT,
        this.worldZ(enemy.position.y),
      );
    }
    for (const [id, mesh] of this.enemyMeshes) {
      if (!live.has(id)) {
        this.scene.remove(mesh);
        this.enemyMeshes.delete(id);
      }
    }
  }

  // ---- Camera ----

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height);
    this.fitCamera(width / height);
  }

  /** Place the isometric camera and size its frustum so the whole map is visible and centred. */
  private fitCamera(aspect: number): void {
    const az = THREE.MathUtils.degToRad(CAMERA_AZIMUTH_DEG);
    const el = THREE.MathUtils.degToRad(CAMERA_ELEVATION_DEG);
    const target = new THREE.Vector3(0, SCENE_MAX_HEIGHT / 3, 0);
    this.camera.position.set(
      target.x + CAMERA_DISTANCE * Math.cos(el) * Math.sin(az),
      target.y + CAMERA_DISTANCE * Math.sin(el),
      target.z + CAMERA_DISTANCE * Math.cos(el) * Math.cos(az),
    );
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld(true);

    // Project the map's bounding box into camera space to find its on-screen extent.
    const hx = this.grid.cols / 2;
    const hz = this.grid.rows / 2;
    const view = this.camera.matrixWorldInverse;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const sx of [-hx, hx]) {
      for (const sz of [-hz, hz]) {
        for (const y of [0, SCENE_MAX_HEIGHT]) {
          const p = new THREE.Vector3(sx, y, sz).applyMatrix4(view);
          minX = Math.min(minX, p.x);
          maxX = Math.max(maxX, p.x);
          minY = Math.min(minY, p.y);
          maxY = Math.max(maxY, p.y);
        }
      }
    }

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const needW = (maxX - minX) * CAMERA_FIT_PADDING;
    const needH = (maxY - minY) * CAMERA_FIT_PADDING;
    const viewH = Math.max(needH, needW / aspect);
    const viewW = viewH * aspect;

    this.camera.left = centerX - viewW / 2;
    this.camera.right = centerX + viewW / 2;
    this.camera.top = centerY + viewH / 2;
    this.camera.bottom = centerY - viewH / 2;
    this.camera.updateProjectionMatrix();
  }
}
