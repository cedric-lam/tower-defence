import * as THREE from "three";
import type { Grid } from "../game/grid";
import { isSlowed, type Enemy, type Projectile, type Tower } from "../game/game";
import type { EnemyTypeId } from "../game/enemies";
import { towerStats, type TowerTypeId } from "../game/towers";
import { RangeOverlay } from "./range-overlay";
import { TileMarker } from "./tile-marker";
import {
  BARREL_ELEVATION,
  BARREL_LENGTH,
  BARREL_PIVOT_HEIGHT,
  BARREL_TURN_SPEED,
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
  ENEMY_STYLES,
  GROUND_HEIGHT,
  HP_BAR_HEIGHT,
  HP_BAR_LOW_FRACTION,
  HP_BAR_WIDTH,
  HP_BAR_Y,
  PATH_HEIGHT,
  PROJECTILE_HEIGHT,
  RANGE_ALL_HEIGHT,
  PROJECTILE_RADIUS,
  SCENE_MAX_HEIGHT,
  SELECTION_COLOR,
  SHADOW_MAP_SIZE,
  START_MARKER_HEIGHT,
  SUN_POSITION,
  TILE_SIZE,
  TOWER_LEVEL_SCALE_STEP,
  TOWER_PIP_COLOR,
  TOWER_PIP_HEIGHT,
  TOWER_PIP_RADIUS,
} from "./config";

/** The part of game state the renderer is allowed to read. */
export interface RenderState {
  readonly enemies: readonly Enemy[];
  readonly towers: readonly Tower[];
  readonly projectiles: readonly Projectile[];
}

/** The tile under the pointer while a tower type is selected. */
export interface HoverState {
  readonly col: number;
  readonly row: number;
  /** True when placing here would succeed. */
  readonly valid: boolean;
  /** Tower range in grid units, drawn as a ring around the tile. */
  readonly range: number;
}

/** The placed tower the player has selected. */
export interface SelectionState {
  readonly col: number;
  readonly row: number;
  readonly range: number;
}

export interface TileRef {
  readonly col: number;
  readonly row: number;
}

interface EnemyView {
  readonly type: EnemyTypeId;
  readonly group: THREE.Group;
  readonly body: THREE.Mesh;
  readonly barFill: THREE.Mesh;
}

interface TowerView {
  readonly group: THREE.Group;
  readonly pips: THREE.Group;
  /** Cannon only: the part that turns to face the target. */
  readonly barrel: THREE.Group | null;
  /** The tile this view is drawn on. It follows the tower when the tower is moved. */
  col: number;
  row: number;
  level: number;
  /** Where the barrel points now, in radians around the vertical axis. */
  yaw: number;
}

export class IsoRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private readonly resizeObserver: ResizeObserver;
  private readonly rangeOverlay: RangeOverlay;
  private showAllRanges = false;
  private lastRender = performance.now();

  /** Everything the pointer can hit: tiles, base, towers. Each carries `userData.tile`. */
  private readonly pickRoot = new THREE.Group();
  private readonly raycaster = new THREE.Raycaster();

  private readonly towerViews = new Map<number, TowerView>();
  private readonly enemyViews = new Map<number, EnemyView>();
  private readonly projectileViews = new Map<number, THREE.Mesh>();

  private readonly enemyBodyGeometry = new THREE.BoxGeometry(
    ENEMY_BODY_SIZE,
    ENEMY_BODY_SIZE,
    ENEMY_BODY_SIZE,
  );
  private readonly enemyHeadGeometry = new THREE.SphereGeometry(ENEMY_HEAD_RADIUS, 16, 12);
  private readonly enemyBodyMaterials = Object.fromEntries(
    (Object.keys(ENEMY_STYLES) as EnemyTypeId[]).map((type) => [
      type,
      new THREE.MeshStandardMaterial({ color: ENEMY_STYLES[type].body }),
    ]),
  ) as Record<EnemyTypeId, THREE.MeshStandardMaterial>;
  private readonly enemyHeadMaterials = Object.fromEntries(
    (Object.keys(ENEMY_STYLES) as EnemyTypeId[]).map((type) => [
      type,
      new THREE.MeshStandardMaterial({ color: ENEMY_STYLES[type].head }),
    ]),
  ) as Record<EnemyTypeId, THREE.MeshStandardMaterial>;
  private readonly enemySlowedMaterial = new THREE.MeshStandardMaterial({
    color: COLORS.enemySlowed,
  });
  private readonly pipGeometry = new THREE.SphereGeometry(TOWER_PIP_RADIUS, 10, 8);
  private readonly pipMaterial = new THREE.MeshStandardMaterial({
    color: TOWER_PIP_COLOR,
    emissive: TOWER_PIP_COLOR,
    emissiveIntensity: 0.5,
  });

  private readonly barBackGeometry = new THREE.BoxGeometry(HP_BAR_WIDTH, HP_BAR_HEIGHT, 0.02);
  private readonly barFillGeometry = new THREE.BoxGeometry(HP_BAR_WIDTH, HP_BAR_HEIGHT * 0.7, 0.02);
  private readonly barBackMaterial = new THREE.MeshBasicMaterial({ color: COLORS.hpBarBack });
  private readonly barFillMaterial = new THREE.MeshBasicMaterial({ color: COLORS.hpBarFill });
  private readonly barLowMaterial = new THREE.MeshBasicMaterial({ color: COLORS.hpBarLow });

  private readonly projectileGeometries: Record<TowerTypeId, THREE.SphereGeometry> = {
    arrow: new THREE.SphereGeometry(PROJECTILE_RADIUS.arrow, 10, 8),
    ice: new THREE.SphereGeometry(PROJECTILE_RADIUS.ice, 12, 10),
    cannon: new THREE.SphereGeometry(PROJECTILE_RADIUS.cannon, 14, 12),
  };
  private readonly projectileMaterials: Record<TowerTypeId, THREE.MeshStandardMaterial> = {
    arrow: new THREE.MeshStandardMaterial({
      color: COLORS.arrowProjectile,
      emissive: COLORS.arrowProjectile,
      emissiveIntensity: 0.4,
    }),
    ice: new THREE.MeshStandardMaterial({
      color: COLORS.iceProjectile,
      emissive: COLORS.iceProjectile,
      emissiveIntensity: 0.5,
    }),
    cannon: new THREE.MeshStandardMaterial({ color: COLORS.cannonProjectile }),
  };

  private readonly hoverMarker: TileMarker;
  private readonly selectionMarker: TileMarker;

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

    this.scene.add(this.pickRoot);
    this.buildLights();
    this.buildMap();

    this.rangeOverlay = new RangeOverlay(this.scene);
    this.hoverMarker = new TileMarker(this.scene, 11);
    this.selectionMarker = new TileMarker(this.scene, 10);

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  /** Draw one frame from the current game state. */
  render(state: RenderState): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastRender) / 1000);
    this.lastRender = now;

    this.syncTowers(state.towers, dt);
    this.rangeOverlay.update(
      this.showAllRanges,
      state.towers.map((t) => ({
        id: t.id,
        type: t.type,
        col: t.col,
        row: t.row,
        range: towerStats(t.type, t.level).range,
      })),
      (col, row) => ({ x: this.worldX(col), z: this.worldZ(row) }),
      RANGE_ALL_HEIGHT,
    );
    this.syncEnemies(state.enemies);
    this.syncProjectiles(state.projectiles);
    this.renderer.render(this.scene, this.camera);
  }

  /** The grid tile under a screen point (client coordinates), or null if over empty space. */
  pickTile(clientX: number, clientY: number): TileRef | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1),
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickRoot.children, true);
    for (const hit of hits) {
      let object: THREE.Object3D | null = hit.object;
      while (object) {
        const tile = object.userData.tile as TileRef | undefined;
        if (tile) return tile;
        object = object.parent;
      }
    }
    return null;
  }

  /**
   * Screen position (client coordinates) of the top-centre of a tile, optionally `lift` world units
   * higher. Used for input checks and for the floating tile label.
   */
  tileScreenPosition(col: number, row: number, lift = 0): { x: number; y: number } {
    const p = new THREE.Vector3(
      this.worldX(col),
      this.tileTop(col, row) + lift,
      this.worldZ(row),
    ).project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + ((p.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - p.y) / 2) * rect.height,
    };
  }

  /** Show or hide the placement preview for the tile under the pointer. */
  setHover(hover: HoverState | null): void {
    if (!hover) {
      this.hoverMarker.hide();
      return;
    }
    this.hoverMarker.show({
      x: this.worldX(hover.col),
      z: this.worldZ(hover.row),
      top: this.tileTop(hover.col, hover.row),
      rangeHeight: GROUND_HEIGHT + 0.03,
      range: hover.range,
      color: hover.valid ? COLORS.hoverValid : COLORS.hoverInvalid,
    });
  }

  /** Show or hide the range of the placed tower the player has selected. */
  setSelection(selection: SelectionState | null): void {
    if (!selection) {
      this.selectionMarker.hide();
      return;
    }
    this.selectionMarker.show({
      x: this.worldX(selection.col),
      z: this.worldZ(selection.row),
      top: this.tileTop(selection.col, selection.row),
      rangeHeight: GROUND_HEIGHT + 0.025,
      range: selection.range,
      color: SELECTION_COLOR,
    });
  }

  /** Show every tower's range at once, to plan around blind spots. */
  setShowAllRanges(show: boolean): void {
    this.showAllRanges = show;
  }

  private tileTop(col: number, row: number): number {
    return this.grid.tileAt(col, row) === "path" ? PATH_HEIGHT : GROUND_HEIGHT;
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

  private tagTile(object: THREE.Object3D, col: number, row: number): void {
    object.userData.tile = { col, row } satisfies TileRef;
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
        this.tagTile(mesh, col, row);
        this.pickRoot.add(mesh);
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
    this.tagTile(marker, col, row);
    this.pickRoot.add(marker);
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
    this.tagTile(pad, col, row);
    this.pickRoot.add(pad);

    const baseY = PATH_HEIGHT + START_MARKER_HEIGHT;
    const keep = new THREE.Mesh(
      new THREE.BoxGeometry(BASE_KEEP_SIZE, BASE_KEEP_HEIGHT, BASE_KEEP_SIZE),
      new THREE.MeshStandardMaterial({ color: COLORS.baseKeep }),
    );
    keep.position.set(x, baseY + BASE_KEEP_HEIGHT / 2, z);
    keep.castShadow = true;
    keep.receiveShadow = true;
    this.tagTile(keep, col, row);
    this.pickRoot.add(keep);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(BASE_ROOF_RADIUS, BASE_ROOF_HEIGHT, 4),
      new THREE.MeshStandardMaterial({ color: COLORS.baseRoof }),
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.set(x, baseY + BASE_KEEP_HEIGHT + BASE_ROOF_HEIGHT / 2, z);
    roof.castShadow = true;
    this.tagTile(roof, col, row);
    this.pickRoot.add(roof);
  }

  // ---- Towers ----

  private createTowerMesh(type: TowerTypeId): { group: THREE.Group; barrel: THREE.Group | null } {
    const group = new THREE.Group();
    let barrelPivot: THREE.Group | null = null;
    const add = (mesh: THREE.Mesh): void => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    if (type === "arrow") {
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.3, 0.6, 10),
        new THREE.MeshStandardMaterial({ color: COLORS.arrowTowerBase }),
      );
      shaft.position.y = 0.3;
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(0.34, 0.4, 10),
        new THREE.MeshStandardMaterial({ color: COLORS.arrowTowerTop }),
      );
      roof.position.y = 0.8;
      add(shaft);
      add(roof);
    } else if (type === "ice") {
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.32, 0.45, 6),
        new THREE.MeshStandardMaterial({ color: COLORS.iceTowerBase }),
      );
      pillar.position.y = 0.225;
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 16, 12),
        new THREE.MeshStandardMaterial({
          color: COLORS.iceTowerOrb,
          emissive: COLORS.iceTowerOrb,
          emissiveIntensity: 0.35,
        }),
      );
      orb.position.y = 0.62;
      add(pillar);
      add(orb);
    } else {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(0.66, 0.32, 0.66),
        new THREE.MeshStandardMaterial({ color: COLORS.cannonTowerBase }),
      );
      base.position.y = 0.16;
      // The barrel hangs off a pivot that turns around the vertical axis. Forward is the pivot's +x.
      const barrelGeometry = new THREE.CylinderGeometry(0.13, 0.17, BARREL_LENGTH, 12);
      barrelGeometry.translate(0, BARREL_LENGTH / 2, 0); // one end sits on the pivot
      const barrel = new THREE.Mesh(
        barrelGeometry,
        new THREE.MeshStandardMaterial({ color: COLORS.cannonTowerBarrel }),
      );
      barrel.rotation.z = BARREL_ELEVATION - Math.PI / 2; // lay it along +x, raised a little
      barrel.castShadow = true;
      barrel.receiveShadow = true;
      barrelPivot = new THREE.Group();
      barrelPivot.position.y = BARREL_PIVOT_HEIGHT;
      barrelPivot.add(barrel);
      add(base);
      group.add(barrelPivot);
    }
    return { group, barrel: barrelPivot };
  }

  private createTowerView(tower: Tower): TowerView {
    const { group, barrel } = this.createTowerMesh(tower.type);
    group.position.set(this.worldX(tower.col), GROUND_HEIGHT, this.worldZ(tower.row));
    this.tagTile(group, tower.col, tower.row);
    const pips = new THREE.Group();
    // The marker sits above the model, so it keeps its size however much the tower grows.
    pips.position.y = TOWER_PIP_HEIGHT;
    group.add(pips);
    return { group, pips, barrel, col: tower.col, row: tower.row, level: 0, yaw: 0 };
  }

  private applyTowerLevel(view: TowerView, level: number): void {
    view.level = level;
    const scale = 1 + TOWER_LEVEL_SCALE_STEP * (level - 1);
    for (const child of view.group.children) {
      if (child !== view.pips) child.scale.setScalar(scale);
    }
    view.pips.clear();
    const markers = level - 1;
    for (let i = 0; i < markers; i++) {
      const pip = new THREE.Mesh(this.pipGeometry, this.pipMaterial);
      pip.position.x = (i - (markers - 1) / 2) * TOWER_PIP_RADIUS * 3;
      pip.castShadow = true;
      view.pips.add(pip);
    }
  }

  /**
   * Turn a cannon barrel toward the tower's target. The grid's x and y become world x and z, and
   * a turn of `yaw` around the vertical axis points the pivot's +x at (cos yaw, -sin yaw) in (x, z).
   * It turns by the shortest way, at a limited speed, and holds its last direction when idle.
   */
  private aimBarrel(view: TowerView, tower: Tower, dt: number): void {
    if (!view.barrel || !tower.aim) return;
    const wanted = Math.atan2(-(tower.aim.y - tower.row), tower.aim.x - tower.col);
    let delta = wanted - view.yaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta)); // shortest way round, in [-pi, pi]
    const maxTurn = BARREL_TURN_SPEED * dt;
    const turned = view.yaw + Math.max(-maxTurn, Math.min(maxTurn, delta));
    view.yaw = Math.atan2(Math.sin(turned), Math.cos(turned)); // keep it in [-pi, pi]
    view.barrel.rotation.y = view.yaw;
  }

  private syncTowers(towers: readonly Tower[], dt: number): void {
    const live = new Set<number>();
    for (const tower of towers) {
      live.add(tower.id);
      let view = this.towerViews.get(tower.id);
      if (!view) {
        view = this.createTowerView(tower);
        this.towerViews.set(tower.id, view);
        this.pickRoot.add(view.group);
      }
      if (view.col !== tower.col || view.row !== tower.row) {
        // The tower was moved (or a move was undone): carry its model and its click target along.
        view.col = tower.col;
        view.row = tower.row;
        view.group.position.set(this.worldX(tower.col), GROUND_HEIGHT, this.worldZ(tower.row));
        this.tagTile(view.group, tower.col, tower.row);
      }
      if (view.level !== tower.level) this.applyTowerLevel(view, tower.level);
      this.aimBarrel(view, tower, dt);
    }
    for (const [id, view] of this.towerViews) {
      if (!live.has(id)) {
        this.pickRoot.remove(view.group);
        this.towerViews.delete(id);
      }
    }
  }

  // ---- Enemies ----

  private createEnemyView(type: EnemyTypeId): EnemyView {
    const style = ENEMY_STYLES[type];
    const group = new THREE.Group();
    const body = new THREE.Mesh(this.enemyBodyGeometry, this.enemyBodyMaterials[type]);
    body.position.y = ENEMY_BODY_SIZE / 2;
    body.castShadow = true;
    const head = new THREE.Mesh(this.enemyHeadGeometry, this.enemyHeadMaterials[type]);
    head.position.y = ENEMY_BODY_SIZE + ENEMY_HEAD_RADIUS * 0.7;
    head.castShadow = true;
    group.add(body, head);

    if (type === "boss") {
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 8), this.enemyHeadMaterials.boss);
        horn.position.set(side * 0.11, ENEMY_BODY_SIZE + ENEMY_HEAD_RADIUS * 1.5, 0);
        horn.rotation.z = -side * 0.35;
        horn.castShadow = true;
        group.add(horn);
      }
    }

    // The bar is turned 45 degrees so its long side runs across the screen.
    const bar = new THREE.Group();
    bar.rotation.y = Math.PI / 4;
    bar.position.y = HP_BAR_Y;
    const back = new THREE.Mesh(this.barBackGeometry, this.barBackMaterial);
    const barFill = new THREE.Mesh(this.barFillGeometry, this.barFillMaterial);
    barFill.position.z = 0.015;
    bar.add(back, barFill);
    group.add(bar);

    group.scale.setScalar(style.scale);
    return { type, group, body, barFill };
  }

  private syncEnemies(enemies: readonly Enemy[]): void {
    const live = new Set<number>();
    for (const enemy of enemies) {
      live.add(enemy.id);
      let view = this.enemyViews.get(enemy.id);
      if (!view) {
        view = this.createEnemyView(enemy.type);
        this.enemyViews.set(enemy.id, view);
        this.scene.add(view.group);
      }
      view.group.position.set(
        this.worldX(enemy.position.x),
        PATH_HEIGHT,
        this.worldZ(enemy.position.y),
      );
      view.body.material = isSlowed(enemy)
        ? this.enemySlowedMaterial
        : this.enemyBodyMaterials[view.type];

      const fraction = Math.min(1, Math.max(0, enemy.hp / enemy.maxHp));
      view.barFill.scale.x = Math.max(fraction, 0.001);
      view.barFill.position.x = -((1 - fraction) * HP_BAR_WIDTH) / 2;
      view.barFill.material =
        fraction <= HP_BAR_LOW_FRACTION ? this.barLowMaterial : this.barFillMaterial;
    }
    for (const [id, view] of this.enemyViews) {
      if (!live.has(id)) {
        this.scene.remove(view.group);
        this.enemyViews.delete(id);
      }
    }
  }

  // ---- Projectiles ----

  private syncProjectiles(projectiles: readonly Projectile[]): void {
    const live = new Set<number>();
    for (const projectile of projectiles) {
      live.add(projectile.id);
      let mesh = this.projectileViews.get(projectile.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          this.projectileGeometries[projectile.type],
          this.projectileMaterials[projectile.type],
        );
        mesh.castShadow = true;
        this.projectileViews.set(projectile.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(
        this.worldX(projectile.position.x),
        PROJECTILE_HEIGHT,
        this.worldZ(projectile.position.y),
      );
    }
    for (const [id, mesh] of this.projectileViews) {
      if (!live.has(id)) {
        this.scene.remove(mesh);
        this.projectileViews.delete(id);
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
