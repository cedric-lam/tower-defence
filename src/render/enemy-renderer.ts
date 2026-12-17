import * as THREE from "three";
import { isSlowed, type Enemy } from "../game/game";
import { ENEMY_SPECS, type EnemyTypeId } from "../game/enemies";
import {
  COLORS,
  ENEMY_ELITE_SIZE_PER_DOUBLING,
  ENEMY_EMERGE_DISTANCE,
  ENEMY_EMERGE_FROM,
  ENEMY_FLASH_SECONDS,
  ENEMY_GHOST_SECONDS,
  ENEMY_STYLES,
  ENEMY_TURN_SPEED,
  FROST_TINT,
  HP_BAR_HEIGHT,
  HP_BAR_LOW_FRACTION,
  HP_BAR_WIDTH,
  PATH_HEIGHT,
} from "./config";
import type { Effects } from "./effects";
import { rigFor, type Rig } from "./enemy-rigs";

/** Instances per part. More enemies than this on screen at once are simply not drawn. */
const CAPACITY = 1024;
const TYPES: readonly EnemyTypeId[] = ["infantry", "fast", "heavy", "boss", "titan"];
const FLASH_LEVEL = 3.2;

interface Batch {
  readonly rig: Rig;
  readonly scale: number;
  readonly meshes: THREE.InstancedMesh[];
  count: number;
}

interface EnemyState {
  readonly type: EnemyTypeId;
  readonly offset: number;
  /** Size factor for enemies with extra HP. 1 for a normal one. */
  readonly elite: number;
  yaw: number;
  /** Last world position, to work out which way it is walking. */
  x: number;
  z: number;
  fresh: boolean;
  hp: number;
  distance: number;
  flash: number;
}

/** A body that has died, or walked into the base, and is on its way out. */
interface Ghost {
  readonly type: EnemyTypeId;
  readonly elite: number;
  readonly kind: "fall" | "enter";
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly phase: number;
  readonly roll: number;
  age: number;
}

interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Fall angle around the enemy's own side axis. */
  fall: number;
  roll: number;
  phase: number;
  /** How much of the walking swing is left (a falling body stops walking). */
  swing: number;
  size: number;
  /** Colour multiplier for lit parts. */
  r: number;
  g: number;
  b: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3(0, 0, 1);
const FORWARD = new THREE.Vector3(1, 0, 0);

const root = new THREE.Matrix4();
const body = new THREE.Matrix4();
const base = new THREE.Matrix4();
const local = new THREE.Matrix4();
const out = new THREE.Matrix4();
const qYaw = new THREE.Quaternion();
const qFall = new THREE.Quaternion();
const qRoll = new THREE.Quaternion();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();

/**
 * Draws every enemy. Each body part of each enemy type is one instanced mesh, so a wave of 60 costs
 * the same number of draw calls as a wave of 6. It also notices (by comparing with the last frame)
 * when an enemy takes a hit or dies, and plays the flash and the fall.
 */
export class EnemyRenderer {
  private readonly batches = new Map<EnemyTypeId, Batch>();
  private readonly states = new Map<number, EnemyState>();
  private readonly ghosts: Ghost[] = [];
  private readonly barBack: THREE.InstancedMesh;
  private readonly barFill: THREE.InstancedMesh;
  private barCount = 0;
  private readonly litMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.8,
    metalness: 0.12,
  });
  private readonly glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

  constructor(
    scene: THREE.Scene,
    private readonly effects: Effects,
    /** Turns grid coordinates into world x and z. */
    private readonly place: (col: number, row: number) => { x: number; z: number },
  ) {
    for (const type of TYPES) {
      const rig = rigFor(type);
      const meshes = rig.parts.map((p) => {
        const mesh = new THREE.InstancedMesh(p.geometry, p.glow ? this.glowMaterial : this.litMaterial, CAPACITY);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = !p.glow;
        mesh.receiveShadow = false;
        scene.add(mesh);
        return mesh;
      });
      this.batches.set(type, { rig, scale: ENEMY_STYLES[type].scale, meshes, count: 0 });
    }

    const barGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.barBack = new THREE.InstancedMesh(
      barGeometry,
      new THREE.MeshBasicMaterial({ color: COLORS.hpBarBack, toneMapped: false }),
      CAPACITY,
    );
    this.barFill = new THREE.InstancedMesh(
      barGeometry,
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      CAPACITY,
    );
    this.barFill.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
    for (const bar of [this.barBack, this.barFill]) {
      bar.count = 0;
      bar.frustumCulled = false;
      bar.castShadow = false;
      bar.renderOrder = 4;
      scene.add(bar);
    }
  }

  /** Show one instance of everything for a moment, so the renderer builds all its shaders in advance. */
  warmUp(): void {
    for (const batch of this.batches.values()) {
      for (const mesh of batch.meshes) mesh.count = 1;
    }
    this.barBack.count = 1;
    this.barFill.count = 1;
  }

  /** How many enemies are being drawn right now, for checks. */
  get drawnCount(): number {
    let total = 0;
    for (const batch of this.batches.values()) total += batch.count;
    return total - this.ghosts.length;
  }

  /**
   * @param dt seconds of game time since the last frame (zero when paused, doubled at x2 speed)
   * @param leakedHp how much base HP was lost to enemies reaching it since the last frame
   * @param reset true when the game was reset, so nothing should play a death
   */
  update(enemies: readonly Enemy[], dt: number, leakedHp: number, reset: boolean): void {
    if (reset) {
      this.states.clear();
      this.ghosts.length = 0;
    }
    for (const batch of this.batches.values()) batch.count = 0;
    this.barCount = 0;

    const live = new Set<number>();
    for (const enemy of enemies) {
      live.add(enemy.id);
      this.drawEnemy(enemy, dt);
    }

    this.retire(live, leakedHp);
    this.drawGhosts(dt);
    this.finish();
  }

  // ---- Live enemies ----

  private stateFor(enemy: Enemy, wx: number, wz: number): EnemyState {
    let state = this.states.get(enemy.id);
    if (!state) {
      state = {
        type: enemy.type,
        offset: (enemy.id * 0.37) % 1, // so a clump does not march in perfect step
        elite: eliteSize(enemy),
        yaw: 0,
        x: wx,
        z: wz,
        fresh: true,
        hp: enemy.hp,
        distance: enemy.distance,
        flash: 0,
      };
      this.states.set(enemy.id, state);
    }
    return state;
  }

  private drawEnemy(enemy: Enemy, dt: number): void {
    const { x: wx, z: wz } = this.place(enemy.position.x, enemy.position.y);
    const state = this.stateFor(enemy, wx, wz);

    // Face the way it is walking, turning smoothly round the corners.
    const dx = wx - state.x;
    const dz = wz - state.z;
    if (dx * dx + dz * dz > 1e-8) {
      const wanted = Math.atan2(-dz, dx);
      state.yaw = state.fresh ? wanted : turnToward(state.yaw, wanted, ENEMY_TURN_SPEED * dt);
      state.x = wx;
      state.z = wz;
      state.fresh = false;
    }

    // A hit lights it up for a moment.
    if (enemy.hp < state.hp) state.flash = ENEMY_FLASH_SECONDS;
    else state.flash = Math.max(0, state.flash - dt);
    state.hp = enemy.hp;
    state.distance = enemy.distance;

    const batch = this.batches.get(enemy.type) as Batch;
    const flashing = state.flash > 0;
    const tint = flashing ? null : isSlowed(enemy) ? FROST_TINT : null;
    // Just out of the portal an enemy is small and half in the ground, and grows to full size as it walks away.
    const emerge = smoothstep(0, ENEMY_EMERGE_DISTANCE, enemy.distance);
    this.writeInstance(batch, {
      x: wx,
      y: PATH_HEIGHT - 0.12 * (1 - emerge),
      z: wz,
      yaw: state.yaw,
      fall: 0,
      roll: 0,
      phase: (enemy.distance * batch.rig.strideRate + state.offset) * Math.PI * 2,
      swing: 1,
      size: (ENEMY_EMERGE_FROM + (1 - ENEMY_EMERGE_FROM) * emerge) * state.elite,
      r: flashing ? FLASH_LEVEL : tint ? tint.r : 1,
      g: flashing ? FLASH_LEVEL : tint ? tint.g : 1,
      b: flashing ? FLASH_LEVEL : tint ? tint.b : 1,
    });

    this.writeBar(batch, wx, wz, enemy.hp / enemy.maxHp, state.elite);
  }

  // ---- Leaving the map ----

  /** Anything that was on the map last frame and is gone now has either died or reached the base. */
  private retire(live: Set<number>, leakedHp: number): void {
    const gone: [number, EnemyState][] = [];
    for (const entry of this.states) {
      if (!live.has(entry[0])) gone.push(entry);
    }
    if (gone.length === 0) return;

    // The furthest along are the ones that got through. Each took its own cost off the base (the Titan
    // takes five), so hand out the HP the base lost from the front until it runs out.
    gone.sort((a, b) => b[1].distance - a[1].distance);
    let remaining = leakedHp;
    gone.forEach(([id, state]) => {
      this.states.delete(id);
      const cost = ENEMY_SPECS[state.type].baseDamage;
      const entered = remaining >= cost;
      if (entered) remaining -= cost;
      if (this.ghosts.length > 60) this.ghosts.shift();
      this.ghosts.push({
        type: state.type,
        elite: state.elite,
        kind: entered ? "enter" : "fall",
        x: state.x,
        z: state.z,
        yaw: state.yaw,
        phase: (state.distance * rigFor(state.type).strideRate + state.offset) * Math.PI * 2,
        roll: (id % 2 === 0 ? 1 : -1) * (0.2 + (id % 3) * 0.1),
        age: 0,
      });
      if (!entered) {
        const style = ENEMY_STYLES[state.type];
        this.effects.dust(state.x, PATH_HEIGHT, state.z, style.body, style.scale * state.elite);
      }
    });
  }

  private drawGhosts(dt: number): void {
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const ghost = this.ghosts[i];
      ghost.age += dt;
      const life = ghost.kind === "fall" ? ENEMY_GHOST_SECONDS : 0.3;
      const t = ghost.age / life;
      if (t >= 1) {
        this.ghosts.splice(i, 1);
        continue;
      }
      const batch = this.batches.get(ghost.type) as Batch;
      let pose: Pose;
      if (ghost.kind === "fall") {
        const topple = easeOut(Math.min(1, t / 0.5));
        const fade = 1 - smoothstep(0.55, 1, t);
        pose = {
          x: ghost.x,
          y: PATH_HEIGHT - 0.03 * t,
          z: ghost.z,
          yaw: ghost.yaw,
          fall: (Math.PI / 2) * topple,
          roll: ghost.roll * topple,
          phase: ghost.phase,
          swing: 1 - Math.min(1, t * 2),
          size: fade * ghost.elite,
          r: 1 - 0.55 * t,
          g: 1 - 0.55 * t,
          b: 1 - 0.55 * t,
        };
      } else {
        pose = {
          x: ghost.x,
          y: PATH_HEIGHT - 0.25 * t,
          z: ghost.z,
          yaw: ghost.yaw,
          fall: 0,
          roll: 0,
          phase: ghost.phase,
          swing: 1,
          size: (1 - t) * ghost.elite,
          r: 1,
          g: 1,
          b: 1,
        };
      }
      this.writeInstance(batch, pose);
    }
  }

  // ---- Writing instances ----

  /** Compose every part's matrix for one enemy and store it in the next free slot of each mesh. */
  private writeInstance(batch: Batch, pose: Pose): void {
    const n = batch.count;
    if (n >= CAPACITY) return;
    const rig = batch.rig;
    const s = Math.sin(pose.phase) * pose.swing;

    qYaw.setFromAxisAngle(UP, pose.yaw);
    if (pose.fall !== 0) {
      qFall.setFromAxisAngle(SIDE, pose.fall);
      qYaw.multiply(qFall);
      qRoll.setFromAxisAngle(FORWARD, pose.roll);
      qYaw.multiply(qRoll);
    }
    const size = batch.scale * Math.max(0.0001, pose.size);
    position.set(pose.x, pose.y + rig.bob * Math.abs(s) * batch.scale, pose.z);
    scale.set(size, size, size);
    root.compose(position, qYaw, scale);

    // The whole body rolls a little with each step, and may be pitched forward.
    body.makeRotationX(rig.sway * s);
    if (rig.pitch !== 0) body.multiply(local.makeRotationZ(-rig.pitch));
    base.multiplyMatrices(root, body);

    for (let k = 0; k < rig.parts.length; k++) {
      const p = rig.parts[k];
      const mesh = batch.meshes[k];
      let angle = p.rest;
      if (p.role === "legA") angle += rig.legSwing * s;
      else if (p.role === "legB") angle -= rig.legSwing * s;
      else if (p.role === "armA") angle -= rig.armSwing * s;
      else if (p.role === "armB") angle += rig.armSwing * s;

      if (p.role === "body") {
        out.copy(base);
      } else {
        local.makeRotationZ(angle);
        local.setPosition(p.pivot[0], p.pivot[1], p.pivot[2]);
        out.multiplyMatrices(base, local);
      }
      out.toArray(mesh.instanceMatrix.array as Float32Array, n * 16);

      const colors = (mesh.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array;
      if (p.glow) {
        // Eyes and cores keep their glow whatever happens to the body.
        const flash = pose.r > 2 ? pose.r : 1;
        colors[n * 3] = flash;
        colors[n * 3 + 1] = flash;
        colors[n * 3 + 2] = flash;
      } else {
        colors[n * 3] = pose.r;
        colors[n * 3 + 1] = pose.g;
        colors[n * 3 + 2] = pose.b;
      }
    }
    batch.count = n + 1;
  }

  private writeBar(batch: Batch, wx: number, wz: number, fraction: number, elite: number): void {
    const n = this.barCount;
    if (n >= CAPACITY) return;
    const f = Math.min(1, Math.max(0, fraction));
    const width = HP_BAR_WIDTH * batch.scale * elite;
    const height = HP_BAR_HEIGHT;
    const top = PATH_HEIGHT + batch.rig.height * batch.scale * elite + 0.14;

    // The bar is turned 45 degrees so its long side runs across the screen.
    qYaw.setFromAxisAngle(UP, Math.PI / 4);
    position.set(wx, top, wz);
    scale.set(width, height, 0.02);
    out.compose(position, qYaw, scale);
    out.toArray(this.barBack.instanceMatrix.array as Float32Array, n * 16);

    const fillWidth = Math.max(width * f, 0.001);
    const shift = -(width - fillWidth) / 2;
    const c = Math.cos(Math.PI / 4);
    const sn = Math.sin(Math.PI / 4);
    position.set(wx + shift * c + 0.015 * sn, top, wz - shift * sn + 0.015 * c);
    scale.set(fillWidth, height * 0.7, 0.02);
    out.compose(position, qYaw, scale);
    out.toArray(this.barFill.instanceMatrix.array as Float32Array, n * 16);

    const low = f <= HP_BAR_LOW_FRACTION;
    const colors = (this.barFill.instanceColor as THREE.InstancedBufferAttribute).array as Float32Array;
    const color = low ? LOW_COLOR : OK_COLOR;
    colors[n * 3] = color.r;
    colors[n * 3 + 1] = color.g;
    colors[n * 3 + 2] = color.b;
    this.barCount = n + 1;
  }

  private finish(): void {
    for (const batch of this.batches.values()) {
      for (const mesh of batch.meshes) {
        mesh.count = batch.count;
        mesh.instanceMatrix.needsUpdate = true;
        (mesh.instanceColor as THREE.InstancedBufferAttribute).needsUpdate = true;
      }
    }
    for (const bar of [this.barBack, this.barFill]) {
      bar.count = this.barCount;
      bar.instanceMatrix.needsUpdate = true;
    }
    (this.barFill.instanceColor as THREE.InstancedBufferAttribute).needsUpdate = true;
  }
}

const OK_COLOR = new THREE.Color(COLORS.hpBarFill);
const LOW_COLOR = new THREE.Color(COLORS.hpBarLow);

/** How much bigger an enemy is drawn for having extra HP: a little more for each doubling. */
function eliteSize(enemy: Enemy): number {
  const ratio = enemy.maxHp / ENEMY_SPECS[enemy.type].maxHp;
  return 1 + ENEMY_ELITE_SIZE_PER_DOUBLING * Math.log2(Math.max(1, ratio));
}

function turnToward(current: number, wanted: number, maxTurn: number): number {
  const delta = Math.atan2(Math.sin(wanted - current), Math.cos(wanted - current));
  const turned = current + Math.max(-maxTurn, Math.min(maxTurn, delta));
  return Math.atan2(Math.sin(turned), Math.cos(turned));
}

function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
