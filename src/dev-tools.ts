import type { AudioEngine, SoundMeasure } from "./audio/engine";
import { HUSH_SECONDS, SOUND_NAMES, type SoundName } from "./audio/config";
import { BASE_UPGRADED_MAX_HP, BASE_UPGRADE_AFTER_WAVE } from "./game/config";
import { ENEMY_SPECS, type EnemyTypeId } from "./game/enemies";
import type { Game } from "./game/game";
import type { TowerTypeId } from "./game/towers";

/** [type, column, row, level] */
type Tower = readonly [TowerTypeId, number, number, number];

/** The defence of the suggested plan before wave 11: the layout that beats waves 1 to 10. */
const LAYOUT_WAVE_10: readonly Tower[] = [
  ["arrow", 4, 2, 3], ["arrow", 3, 4, 3], ["ice", 3, 2, 2], ["arrow", 2, 2, 1], ["cannon", 5, 2, 3], ["cannon", 6, 2, 1],
  ["cannon", 3, 5, 1], ["cannon", 2, 4, 3], ["cannon", 7, 2, 2], ["cannon", 4, 4, 1], ["cannon", 6, 4, 3],
];

/** The defence of the suggested plan before wave 20: 30 towers, all at level 3. */
const LAYOUT_WAVE_20: readonly Tower[] = [
  ["arrow", 4, 2, 3], ["arrow", 3, 4, 3], ["ice", 3, 2, 3], ["arrow", 2, 2, 3], ["cannon", 5, 2, 3], ["cannon", 6, 2, 3],
  ["cannon", 3, 5, 3], ["cannon", 2, 4, 3], ["cannon", 7, 2, 3], ["cannon", 4, 4, 3], ["cannon", 6, 4, 3], ["ice", 5, 4, 3],
  ["cannon", 5, 5, 3], ["arrow", 7, 4, 3], ["ice", 4, 5, 3], ["cannon", 6, 5, 3], ["cannon", 2, 5, 3], ["arrow", 8, 4, 3],
  ["cannon", 7, 5, 3], ["arrow", 8, 5, 3], ["ice", 6, 7, 3], ["arrow", 5, 7, 3], ["cannon", 4, 7, 3], ["arrow", 1, 2, 3],
  ["cannon", 0, 3, 3], ["arrow", 8, 7, 3], ["ice", 7, 7, 3], ["cannon", 3, 7, 3], ["ice", 2, 7, 3], ["arrow", 9, 5, 3],
];

/**
 * Helpers for checking the game by hand from the browser console. Only the dev server has them
 * (`npm run dev`); they are not in the production build. They set the game's state directly, which the
 * game itself never does.
 */
export interface DevTools {
  /** Start over, then get ready to start wave `n` with the defence the suggested plan has at that point. */
  jump(wave: number): string;
  /**
   * Set the base HP, from 0 (destroys the base and ends the game) up to its maximum right now: 10 before
   * wave 10 is cleared, 20 after. Without a value it only reports.
   */
  hp(value?: number): string;
  /** Let an enemy through to the base on the next frame: the lightning, the alarm and the thunder. `"titan"` costs 5 HP and gets the big bolt. */
  leak(type?: EnemyTypeId): string;
  /** Put an enemy on the map with only 20% of its HP left. For the breathing and angry roars of a boss. */
  weak(type?: EnemyTypeId): string;
  /** Play one sound now. Without a name it lists them. Needs a click on the page first (browsers block audio before that). */
  sound(name?: SoundName, rate?: number): string;
  /** Every sound by name. */
  sounds(): readonly SoundName[];
  /** The boss or the Titan walks in. The Titan is announced by the hush first, as in wave 20. */
  entrance(type?: "boss" | "titan"): string;
  /** What the sound engine is doing: playing, dropped, muted, how many at once. */
  audioStats(): string;
  /** Render a sound offline and report its length, peak and loudness. Without a name it does all of them. */
  measureSound(name?: SoundName): Promise<SoundMeasure | SoundMeasure[] | string>;
  help(): string;
}

export function createDevTools(game: Game, audio?: AudioEngine): DevTools {
  const noAudio = "No sound engine here.";
  return {
    jump(wave: number): string {
      const n = Math.max(1, Math.min(game.totalWaves, Math.round(wave)));
      game.reset();
      const layout = n <= 10 ? (n === 1 ? [] : LAYOUT_WAVE_10) : LAYOUT_WAVE_20;
      game.money = 100_000;
      for (const [type, col, row, level] of layout) {
        game.placeTower(type, col, row);
        for (let i = 1; i < level; i++) game.upgradeTower(col, row);
      }
      game.money = 300;
      game.wave = n - 1;
      // Having reached wave 11 or later means wave 10 was cleared, so the base has its upgrade.
      if (n > BASE_UPGRADE_AFTER_WAVE) {
        game.baseMaxHp = BASE_UPGRADED_MAX_HP;
        game.baseHp = BASE_UPGRADED_MAX_HP;
      }
      return `Ready for wave ${n} with ${layout.length} towers, base ${game.baseHp} / ${game.baseMaxHp}. Press Start wave ${n}.`;
    },
    hp(value?: number): string {
      if (value !== undefined) game.baseHp = Math.max(0, Math.min(game.baseMaxHp, Math.round(value)));
      return `Base HP is ${game.baseHp} / ${game.baseMaxHp}.`;
    },
    leak(type: EnemyTypeId = "infantry"): string {
      game.spawnEnemy(type);
      const enemy = game.enemies[game.enemies.length - 1];
      if (!enemy || enemy.type !== type) return "The game is over. Reset first.";
      enemy.distance = Math.max(0, game.path.length - 0.04);
      return `A ${type} is about to reach the base (costs ${ENEMY_SPECS[type].baseDamage} HP).`;
    },
    weak(type: EnemyTypeId = "boss"): string {
      game.spawnEnemy(type);
      const enemy = game.enemies[game.enemies.length - 1];
      if (!enemy || enemy.type !== type) return "The game is over. Reset first.";
      enemy.hp = Math.max(1, Math.round(enemy.maxHp * 0.2));
      return `A ${type} with ${enemy.hp} / ${enemy.maxHp} HP walks in.`;
    },
    sound(name?: SoundName, rate = 1): string {
      if (!audio) return noAudio;
      if (!name) return `Sounds: ${SOUND_NAMES.join(", ")}`;
      if (!SOUND_NAMES.includes(name)) return `Unknown sound "${name}". Try td.sounds().`;
      audio.unlock();
      if (!audio.ready) return "The audio context is not running yet. Click anywhere on the page, then try again.";
      audio.play(name, { force: true, rate });
      return audio.isMuted ? `Played ${name}, but the sound is muted. Turn Sound on (or press M).` : `Played ${name}.`;
    },
    sounds(): readonly SoundName[] {
      return SOUND_NAMES;
    },
    entrance(type: "boss" | "titan" = "boss"): string {
      if (type === "boss") {
        game.spawnEnemy("boss");
        return "The boss walks in.";
      }
      audio?.hushFor(HUSH_SECONDS);
      setTimeout(() => game.spawnEnemy("titan"), HUSH_SECONDS * 1000);
      return `Hush for ${HUSH_SECONDS} s, then the Titan walks in.`;
    },
    audioStats(): string {
      return audio ? JSON.stringify(audio.stats(), null, 2) : noAudio;
    },
    async measureSound(name?: SoundName): Promise<SoundMeasure | SoundMeasure[] | string> {
      if (!audio) return noAudio;
      if (name) return audio.measure(name);
      const all: SoundMeasure[] = [];
      for (const each of SOUND_NAMES) all.push(await audio.measure(each));
      return all;
    },
    help(): string {
      return [
        "td.jump(10)  get ready for wave 10 (the boss) with the wave 10 defence",
        "td.jump(20)  get ready for wave 20 (the Titan) with the full 30-tower defence",
        "td.hp(0)     destroy the base; td.hp(1) .. td.hp(10) show the damage states (up to 20 once wave 10 is cleared)",
        "td.hp()      report the base HP and its current maximum",
        "td.leak()        let an enemy through to the base (lightning, alarm, thunder); td.leak(\"titan\") for the big strike",
        "td.entrance(\"boss\") or td.entrance(\"titan\")  the roars (the Titan comes after a short hush)",
        "td.weak(\"boss\") or td.weak(\"titan\")  a boss with 20% HP: laboured breathing and angry roars",
        "td.sounds() lists every sound; td.sound(\"cannon\") plays one; td.measureSound() checks them offline; td.audioStats()",
        "td.game      the game state, td.renderer the view",
      ].join("\n");
    },
  };
}
