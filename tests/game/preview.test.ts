import { describe, expect, it } from "vitest";
import { Game } from "../../src/game/game";
import type { EnemyTypeId } from "../../src/game/enemies";
import { WAVES, summarizeWave, type WaveDef } from "../../src/game/waves";
import { DT } from "./helpers";

/** What a wave really spawns, counted by watching the map while it plays. */
function spawnedByType(game: Game): Map<EnemyTypeId, number> {
  const seen = new Set<number>();
  const counts = new Map<EnemyTypeId, number>();
  game.startWave();
  let guard = 0;
  while (game.waveActive && guard++ < 60 * 200) {
    game.update(DT);
    for (const enemy of game.enemies) {
      if (!seen.has(enemy.id)) {
        seen.add(enemy.id);
        counts.set(enemy.type, (counts.get(enemy.type) ?? 0) + 1);
      }
    }
  }
  return counts;
}

describe("summarizeWave", () => {
  it("counts each type in the order it first appears", () => {
    const wave: WaveDef = {
      groups: [
        { type: "fast", count: 3, delay: 0, gap: 0.5 },
        { type: "infantry", count: 4, delay: 5, gap: 0.25 },
        { type: "fast", count: 2, delay: 9, gap: 0.5 },
      ],
    };
    expect(summarizeWave(wave)).toEqual({
      total: 9,
      counts: [
        { type: "fast", count: 5, hpScale: 1 },
        { type: "infantry", count: 4, hpScale: 1 },
      ],
    });
  });

  it("orders by first arrival, not by group order in the data", () => {
    const wave: WaveDef = {
      groups: [
        { type: "heavy", count: 2, delay: 10, gap: 0.3 },
        { type: "infantry", count: 3, delay: 0, gap: 0.25 },
      ],
    };
    expect(summarizeWave(wave).counts.map((c) => c.type)).toEqual(["infantry", "heavy"]);
  });

  it("handles a single boss", () => {
    const wave: WaveDef = { groups: [{ type: "boss", count: 1, delay: 0, gap: 0 }] };
    expect(summarizeWave(wave)).toEqual({ total: 1, counts: [{ type: "boss", count: 1, hpScale: 1 }] });
  });

  it("keeps groups of the same type apart when their HP multipliers differ", () => {
    const wave: WaveDef = {
      groups: [
        { type: "heavy", count: 4, delay: 0, gap: 0.3 },
        { type: "heavy", count: 3, delay: 5, gap: 0.3, hpScale: 2 },
        { type: "heavy", count: 2, delay: 9, gap: 0.3, hpScale: 2 },
      ],
    };
    expect(summarizeWave(wave)).toEqual({
      total: 9,
      counts: [
        { type: "heavy", count: 4, hpScale: 1 },
        { type: "heavy", count: 5, hpScale: 2 },
      ],
    });
  });
});

describe("the next-wave preview", () => {
  it("starts at wave 1 and matches the wave data for every wave", () => {
    const game = new Game();
    for (let i = 0; i < WAVES.length; i++) {
      const preview = game.nextWavePreview;
      expect(preview?.wave).toBe(i + 1);
      const expected = summarizeWave(WAVES[i]);
      expect(preview?.total).toBe(expected.total);
      expect(preview?.counts).toEqual(expected.counts);
      game.wave = i + 1; // step along the wave counter without playing, to compare every wave
    }
  });

  it("is exactly what each wave really spawns, checked by playing all 20 waves", () => {
    const game = new Game();
    game.baseHp = 1_000_000; // no defence at all, so everything walks through; we only count spawns
    for (let i = 0; i < WAVES.length; i++) {
      const preview = game.nextWavePreview;
      expect(preview?.wave, `before wave ${i + 1}`).toBe(i + 1);

      const spawned = spawnedByType(game);
      game.baseMaxHp = 1_000_000; // the wave 10 upgrade must not shrink the immortal base
      game.baseHp = 1_000_000;
      const promised = new Map<EnemyTypeId, number>();
      for (const c of preview!.counts) promised.set(c.type, (promised.get(c.type) ?? 0) + c.count);
      expect([...spawned].sort(), `wave ${i + 1}`).toEqual([...promised].sort());
      expect([...spawned.values()].reduce((a, b) => a + b, 0), `wave ${i + 1} total`).toBe(preview!.total);
    }
  });

  it("moves on to the next wave as soon as a wave starts, and is null after the last one starts", () => {
    const game = new Game();
    game.baseHp = 1_000_000;
    game.startWave();
    expect(game.nextWavePreview?.wave).toBe(2); // wave 1 is running, so the next to launch is wave 2

    game.wave = WAVES.length; // pretend the last wave is the one running
    expect(game.nextWavePreview).toBeNull();
  });

  it("is null once the game is over", () => {
    const lost = new Game();
    lost.baseHp = 0;
    expect(lost.nextWavePreview).toBeNull();
  });

  it("comes back to wave 1 after reset", () => {
    const game = new Game();
    game.wave = 5;
    game.reset();
    expect(game.nextWavePreview?.wave).toBe(1);
  });

  it("follows the wave data itself: change the data and the preview changes with it", () => {
    const waves = WAVES as WaveDef[];
    const original = waves[0];
    try {
      waves[0] = { groups: [{ type: "heavy", count: 7, delay: 0, gap: 0.3 }, { type: "fast", count: 2, delay: 3, gap: 0.5 }] };
      const preview = new Game().nextWavePreview;
      expect(preview?.total).toBe(9);
      expect(preview?.counts).toEqual([
        { type: "heavy", count: 7, hpScale: 1 },
        { type: "fast", count: 2, hpScale: 1 },
      ]);
    } finally {
      waves[0] = original;
    }
    expect(new Game().nextWavePreview?.counts).toEqual([{ type: "infantry", count: 5, hpScale: 1 }]);
  });

  it("gives the numbers quoted in design.md, such as wave 5 = 25 fast and 11 infantry", () => {
    const game = new Game();
    game.wave = 4;
    const preview = game.nextWavePreview;
    expect(preview?.wave).toBe(5);
    expect(preview?.counts).toEqual([
      { type: "fast", count: 25, hpScale: 1 },
      { type: "infantry", count: 11, hpScale: 1 },
    ]);
    expect(preview?.total).toBe(36);
  });

  it("marks only wave 20 as the final wave, and shows the Titan in it", () => {
    const game = new Game();
    for (let i = 0; i < WAVES.length; i++) {
      game.wave = i;
      expect(game.nextWavePreview?.isFinal, `wave ${i + 1}`).toBe(i === WAVES.length - 1);
    }
    game.wave = 19;
    const preview = game.nextWavePreview;
    expect(preview?.wave).toBe(20);
    expect(preview?.counts).toContainEqual({ type: "titan", count: 1, hpScale: 1 });
  });

  it("shows the HP multiplier of the late waves", () => {
    const game = new Game();
    game.wave = 10;
    const preview = game.nextWavePreview;
    expect(preview?.wave).toBe(11);
    expect(preview?.counts.every((c) => c.hpScale > 1)).toBe(true);
    game.wave = 9;
    expect(game.nextWavePreview?.counts.every((c) => c.hpScale === 1)).toBe(true);
  });
});
