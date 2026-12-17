import * as THREE from "three";
import type { Grid } from "../game/grid";
import type { Enemy, Projectile, Tower } from "../game/game";
import { towerStats } from "../game/towers";
import { Effects } from "./effects";
import { EnemyRenderer } from "./enemy-renderer";
import { Fortress } from "./fortress";
import { Lightning } from "./lightning";
import { ParticleSystem } from "./particles";
import { Portal } from "./portal";
import { ProjectileRenderer, type FireEvent } from "./projectile-renderer";
import { RangeOverlay } from "./range-overlay";
import { Terrain } from "./terrain";
import { TileMarker } from "./tile-marker";
import { createTowerVisual, type TowerVisual } from "./tower-visuals";
import {
  BARREL_TURN_SPEED,
  CAMERA_AZIMUTH_DEG,
  CAMERA_DISTANCE,
  CAMERA_ELEVATION_DEG,
  CAMERA_FIT_PADDING,
  COLORS,
  FILL_POSITION,
  GROUND_HEIGHT,
  PATH_HEIGHT,
  RANGE_ALL_HEIGHT,
  SCENE_MAX_HEIGHT,
  SELECTION_COLOR,
  SHADOW_MAP_SIZE,
  SUN_POSITION,
  TONE_EXPOSURE,
  TOWER_PIP_COLOR,
  TOWER_PIP_RADIUS,
} from "./config";

/** The part of game state the renderer is allowed to read. */
export interface RenderState {
  readonly enemies: readonly Enemy[];
  readonly towers: readonly Tower[];
  readonly projectiles: readonly Projectile[];
  /**
   * Counters the renderer compares from one frame to the next to tell what happened (a kill, a leak,
   * a reset) without the game having to announce anything. Effects pause with the game and speed up with it.
   */
  readonly kills: number;
  readonly baseHp: number;
  readonly baseMaxHp: number;
  /** Repairs bought so far. It goes up with a repair, down with its undo, and back to 0 on a reset. */
  readonly repairsMade: number;
  readonly wave: number;
  readonly paused: boolean;
  readonly speed: number;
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

interface TowerView {
  readonly visual: TowerVisual;
  /** The model's root, placed on the tile and tagged so clicks find the tower. */
  readonly group: THREE.Group;
  readonly pips: THREE.Group;
  /** The part that turns toward targets (crossbow or cannon). Null for the ice tower. */
  readonly barrel: THREE.Group | null;
  /** The tile this view is drawn on. It follows the tower when the tower is moved. */
  col: number;
  row: number;
  level: number;
  /** Where the turret points now, in radians around the vertical axis. */
  yaw: number;
  /** The tower's reload timer last frame. It jumps up when the tower fires. */
  cooldown: number;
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
  private readonly pipGeometry = new THREE.SphereGeometry(TOWER_PIP_RADIUS, 10, 8);
  private readonly pipMaterial = new THREE.MeshStandardMaterial({
    color: TOWER_PIP_COLOR,
    emissive: TOWER_PIP_COLOR,
    emissiveIntensity: 0.5,
  });

  private readonly particles: ParticleSystem;
  private readonly effects: Effects;
  private terrain!: Terrain;
  /** The tile under the pointer while a tower is being placed, "col,row", or null. */
  private hoverTile: string | null = null;
  private readonly fortress: Fortress;
  private readonly lightning: Lightning;
  private readonly portal: Portal;
  private readonly enemies: EnemyRenderer;
  private readonly projectiles: ProjectileRenderer;
  /** Towers that fired since the last frame, collected while syncing towers. */
  private fires: FireEvent[] = [];
  /** What the game's counters were last frame, to spot kills, leaks, repairs and resets. */
  private previous = { kills: 0, baseHp: 0, baseMaxHp: 0, wave: 0, repairs: 0 };
  /** The newest enemy seen so far. Enemy numbers only go up, so anything above it just appeared. */
  private newestEnemyId = 0;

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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = TONE_EXPOSURE;
    container.appendChild(this.renderer.domElement);

    this.scene.add(this.pickRoot);
    this.buildLights();

    const place = (col: number, row: number): { x: number; z: number } => ({
      x: this.worldX(col),
      z: this.worldZ(row),
    });
    this.particles = new ParticleSystem(this.scene);
    this.effects = new Effects(this.scene, this.particles);
    this.fortress = new Fortress(this.effects);
    this.lightning = new Lightning(this.scene);
    this.portal = new Portal(this.effects);
    this.buildMap();
    this.enemies = new EnemyRenderer(this.scene, this.effects, place);
    this.projectiles = new ProjectileRenderer(this.scene, this.effects, place);

    this.rangeOverlay = new RangeOverlay(this.scene);
    this.hoverMarker = new TileMarker(this.scene, 11);
    this.selectionMarker = new TileMarker(this.scene, 10);

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    // Compile every shader now, with one of each model shown briefly, so the first wave does not
    // stall while the graphics driver builds them for the first time.
    this.warmUp();
  }

  /**
   * Build every shader before the first wave. A shader is only built the first time something is
   * drawn with a given combination of material, lights and shadows, and that can freeze the picture
   * for a moment when a tower first appears or a cannon first fires. So draw one of everything, in
   * view and straight to the screen, then wipe the canvas before anyone sees it.
   */
  private warmUp(): void {
    const dummies: THREE.Object3D[] = [];
    const types = ["arrow", "ice", "cannon"] as const;
    types.forEach((type, row) => {
      [1, 3].forEach((level, column) => {
        const visual = createTowerVisual(type, this.effects);
        visual.setLevel(level);
        visual.root.position.set(this.worldX(2 + column * 2), GROUND_HEIGHT, this.worldZ(3 + row));
        this.scene.add(visual.root);
        this.scene.updateMatrixWorld(true);
        visual.fire(); // the muzzle flash, smoke and frost
        visual.update(0);
        dummies.push(visual.root);
      });
    });
    dummies.push(...this.projectiles.warmUp());
    this.enemies.warmUp();
    this.effects.explosion(0, 0.4, 0, 1);
    this.effects.frostBurst(0, 0.4, 0);
    this.particles.update(0);
    this.effects.update(0);

    this.fortress.update(0);
    this.portal.update(0);
    this.fortress.withEveryDamageShown(() =>
      this.lightning.withEverythingShown(() => this.renderer.render(this.scene, this.camera)),
    );

    for (const dummy of dummies) this.scene.remove(dummy);
    this.particles.clear();
    this.effects.clear();
    this.enemies.update([], 0, 0, true);
    this.renderer.clear();
  }

  /** Draw one frame from the current game state. */
  render(state: RenderState): void {
    const now = performance.now();
    const realDt = Math.min(0.1, (now - this.lastRender) / 1000);
    this.lastRender = now;
    // Animation and effects run on game time: they stop when paused and run twice as fast at x2.
    const dt = state.paused ? 0 : realDt * state.speed;

    // The base only gains HP in three ways: a repair (which also counts one more repair), the upgrade after
    // wave 10 (which raises the maximum) or a reset. It only loses HP to enemies getting through, or to
    // taking a repair back (which counts one fewer).
    const healed = state.baseHp > this.previous.baseHp;
    const repaired = healed && state.repairsMade > this.previous.repairs;
    const upgraded = healed && this.previous.baseMaxHp > 0 && state.baseMaxHp > this.previous.baseMaxHp;
    const reset =
      state.kills < this.previous.kills ||
      state.wave < this.previous.wave ||
      state.baseMaxHp < this.previous.baseMaxHp ||
      (healed && !repaired && !upgraded);
    const repairTaken = state.repairsMade < this.previous.repairs && state.baseHp < this.previous.baseHp;
    const lostHp = reset || repairTaken ? 0 : Math.max(0, this.previous.baseHp - state.baseHp);
    if (reset) {
      this.particles.clear();
      this.effects.clear();
      this.fortress.settle();
      this.portal.settle();
    }
    this.previous = {
      kills: state.kills,
      baseHp: state.baseHp,
      baseMaxHp: state.baseMaxHp,
      wave: state.wave,
      repairs: state.repairsMade,
    };

    // The base shows its damage, reacts to what just happened, and the portal flares for new arrivals.
    this.fortress.setHp(state.baseHp, state.baseMaxHp);
    if (lostHp > 0) {
      this.fortress.hit(lostHp);
      // A bolt from the sky onto the castle. The Titan (5 HP in one go) brings a bigger one.
      this.lightning.strike(this.fortress.strikePoint, lostHp >= 5 ? 2 : 1, this.effects);
    }
    if (repaired) this.fortress.repaired();
    if (upgraded && !reset) this.fortress.upgraded();
    let arrivals = 0;
    let newest = reset ? 0 : this.newestEnemyId;
    for (const enemy of state.enemies) {
      if (enemy.id > this.newestEnemyId) arrivals += 1;
      if (enemy.id > newest) newest = enemy.id;
    }
    this.newestEnemyId = newest;
    if (arrivals > 0 && !reset) this.portal.emerge(arrivals);

    this.fires = [];
    this.syncTowers(state.towers, realDt, dt);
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
    this.enemies.update(state.enemies, dt, lostHp, reset);
    this.projectiles.update(state.projectiles, dt, reset, this.fires);
    // Grass, flowers and trees give way to a tower, and to the placement highlight so it can be seen.
    const blocked = new Set(state.towers.map((t) => `${t.col},${t.row}`));
    if (this.hoverTile) blocked.add(this.hoverTile);
    this.terrain.setBlocked(blocked);
    this.fortress.update(dt);
    this.portal.update(dt);
    this.effects.update(dt);
    this.particles.update(dt);
    this.lightning.update(dt);
    // The flash of the lightning lights the whole picture for an instant.
    this.renderer.toneMappingExposure = TONE_EXPOSURE + this.lightning.flash * 0.9;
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
    this.hoverTile = hover ? `${hover.col},${hover.row}` : null;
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
    this.scene.add(new THREE.HemisphereLight(COLORS.hemisphereSky, COLORS.hemisphereGround, 0.8));

    // A warm sun that casts the shadows, and a cool fill from the other side without shadows.
    // Together they give every face of a model a different brightness, so small shapes read clearly.
    const sun = new THREE.DirectionalLight(COLORS.sun, 2.7);
    sun.position.set(SUN_POSITION.x, SUN_POSITION.y, SUN_POSITION.z);
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    // The shadow box only needs to cover the map, so the shadow map's pixels go to the models.
    const half = Math.hypot(this.grid.cols, this.grid.rows) * 0.55;
    const cam = sun.shadow.camera;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 1;
    cam.far = 40;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(COLORS.fill, 0.75);
    fill.position.set(FILL_POSITION.x, FILL_POSITION.y, FILL_POSITION.z);
    this.scene.add(fill);
  }

  private tagTile(object: THREE.Object3D, col: number, row: number): void {
    object.userData.tile = { col, row } satisfies TileRef;
  }

  private buildMap(): void {
    // The ground and the road are a few merged meshes. The pointer hits one invisible box per tile.
    this.terrain = new Terrain(
      this.grid,
      (col) => this.worldX(col),
      (row) => this.worldZ(row),
    );
    this.scene.add(this.terrain.root);
    for (const proxy of this.terrain.pickProxies((object, col, row) => this.tagTile(object, col, row))) {
      this.pickRoot.add(proxy);
    }

    this.buildPortal();
    this.buildFortress();
  }

  /** The spawn portal stands on the start tile. Its click target carries the tile, so hovering it still works. */
  private buildPortal(): void {
    const { col, row } = this.grid.start;
    this.portal.root.position.set(this.worldX(col), PATH_HEIGHT, this.worldZ(row));
    this.tagTile(this.portal.root, col, row);
    this.pickRoot.add(this.portal.root);
  }

  /** The fortress stands on the base tile. */
  private buildFortress(): void {
    const { col, row } = this.grid.base;
    this.fortress.root.position.set(this.worldX(col), PATH_HEIGHT, this.worldZ(row));
    this.tagTile(this.fortress.root, col, row);
    this.pickRoot.add(this.fortress.root);
  }

  // ---- Towers ----

  private createTowerView(tower: Tower): TowerView {
    const visual = createTowerVisual(tower.type, this.effects);
    const group = visual.root;
    group.position.set(this.worldX(tower.col), GROUND_HEIGHT, this.worldZ(tower.row));
    this.tagTile(group, tower.col, tower.row);
    const pips = new THREE.Group();
    group.add(pips);
    return {
      visual,
      group,
      pips,
      barrel: visual.turret,
      col: tower.col,
      row: tower.row,
      level: 0,
      yaw: 0,
      cooldown: tower.cooldown,
    };
  }

  private applyTowerLevel(view: TowerView, level: number): void {
    view.level = level;
    view.visual.setLevel(level);
    // The gold markers float above the model, so they keep their size however much the tower grows.
    view.pips.position.y = view.visual.topHeight + 0.14;
    view.pips.clear();
    const markers = level - 1;
    for (let i = 0; i < markers; i++) {
      const pip = new THREE.Mesh(this.pipGeometry, this.pipMaterial);
      pip.position.x = (i - (markers - 1) / 2) * TOWER_PIP_RADIUS * 3;
      pip.raycast = () => undefined;
      view.pips.add(pip);
    }
  }

  /**
   * Turn the turret toward the tower's target. The grid's x and y become world x and z, and a turn of
   * `yaw` around the vertical axis points the turret's +x at (cos yaw, -sin yaw) in (x, z).
   * It turns by the shortest way, at a limited speed, and holds its last direction when idle.
   */
  private aimTurret(view: TowerView, tower: Tower, dt: number): void {
    if (!view.barrel || !tower.aim) return;
    const wanted = Math.atan2(-(tower.aim.y - tower.row), tower.aim.x - tower.col);
    let delta = wanted - view.yaw;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta)); // shortest way round, in [-pi, pi]
    const maxTurn = BARREL_TURN_SPEED * dt;
    const turned = view.yaw + Math.max(-maxTurn, Math.min(maxTurn, delta));
    view.yaw = Math.atan2(Math.sin(turned), Math.cos(turned)); // keep it in [-pi, pi]
    view.barrel.rotation.y = view.yaw;
  }

  private syncTowers(towers: readonly Tower[], realDt: number, dt: number): void {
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

      // The reload timer only ever jumps up when the tower fires.
      if (tower.cooldown > view.cooldown + 1e-6) {
        view.visual.fire();
        this.fires.push({
          type: tower.type,
          col: tower.col,
          row: tower.row,
          aim: tower.aim ? { x: tower.aim.x, y: tower.aim.y } : null,
          splash: towerStats(tower.type, tower.level).splashRadius ?? 0,
        });
      }
      view.cooldown = tower.cooldown;

      // Turning is quick enough to follow real time, so it is not slowed by pausing.
      this.aimTurret(view, tower, realDt);
      view.visual.update(dt);
    }
    for (const [id, view] of this.towerViews) {
      if (!live.has(id)) {
        this.pickRoot.remove(view.group);
        this.towerViews.delete(id);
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
