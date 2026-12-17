import {
  GROUP_VOICES,
  HUSH_LEVEL,
  MASTER_VOLUME,
  MAX_VOICES,
  MUTE_KEY,
  MUTE_STORAGE_KEY,
  SOUNDS,
  SOUND_NAMES,
  type SoundGroup,
  type SoundName,
} from "./config";
import { RECIPES } from "./recipes";

export interface PlayOptions {
  /** Volume multiplier. */
  gain?: number;
  /** Pitch multiplier. */
  rate?: number;
  /** Seconds from now to start. */
  delay?: number;
  /** Skip the throttle and the voice limits. For the dev console. */
  force?: boolean;
}

export interface AudioStats {
  readonly state: string;
  readonly muted: boolean;
  readonly worldSilenced: boolean;
  readonly hush: number;
  readonly masterVolume: number;
  readonly active: number;
  readonly activeByGroup: Readonly<Record<string, number>>;
  readonly played: Readonly<Record<string, number>>;
  readonly playedTotal: number;
  readonly throttled: number;
  readonly capped: number;
  readonly droppedWhileMuted: number;
  readonly droppedWhileLocked: number;
}

export interface SoundMeasure {
  readonly name: SoundName;
  readonly seconds: number;
  /** Highest sample, 0 to 1. Above 1 would clip. */
  readonly peak: number;
  readonly rms: number;
  /** Seconds of audio that is above the quiet floor, to tell a sound that plays from one that is silent. */
  readonly audibleSeconds: number;
}

/**
 * All the sound the game makes, built from oscillators and noise at run time (no audio files).
 *
 * The signal path is: sound -> world bus (silenced while paused) -> hush bus (ducks before the Titan)
 * -> master (volume and mute) -> compressor -> speakers. UI sounds skip the first two stages.
 *
 * Browsers only let audio start after the player has touched the page, so the audio context is created on
 * the first pointer or key press. Until then `play` does nothing.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private world: GainNode | null = null;
  private hushBus: GainNode | null = null;
  private ui: GainNode | null = null;
  private master: GainNode | null = null;

  private muted = false;
  private worldSilenced = false;
  private hushLevel = 1;
  private directorHush = 1;
  private manualHushUntil = 0;
  private voices: { group: SoundGroup; end: number }[] = [];
  private readonly lastPlayed = new Map<SoundName, number>();
  private readonly played = new Map<SoundName, number>();
  private playedTotal = 0;
  private throttled = 0;
  private capped = 0;
  private droppedWhileMuted = 0;
  private droppedWhileLocked = 0;

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
    } catch {
      // Storage can be blocked. The sound then starts on.
    }
    const unlock = (): void => {
      this.unlock();
      if (this.ctx?.state === "running") {
        for (const type of ["pointerdown", "keydown", "touchend"]) window.removeEventListener(type, unlock, true);
      }
    };
    for (const type of ["pointerdown", "keydown", "touchend"]) window.addEventListener(type, unlock, true);
    window.addEventListener("keydown", (event) => {
      if (event.code === MUTE_KEY && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) this.toggleMute();
    });
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** True once the audio context exists and is running. */
  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** Create the audio context if it does not exist yet and make sure it is running. Call it from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      const ctx = new Context();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 14;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.22;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      const hush = ctx.createGain();
      const world = ctx.createGain();
      const ui = ctx.createGain();
      world.connect(hush);
      hush.connect(master);
      ui.connect(master);
      master.connect(compressor);
      compressor.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.hushBus = hush;
      this.world = world;
      this.ui = ui;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  /** Flip the mute and remember it for the next visit. Returns the new state. */
  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? "1" : "0");
    } catch {
      // Not remembered, still muted for this visit.
    }
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  /** While the game is paused the battle goes quiet, tails included. */
  setWorldSilenced(silenced: boolean): void {
    if (silenced === this.worldSilenced) return;
    this.worldSilenced = silenced;
    if (this.ctx && this.world) this.world.gain.setTargetAtTime(silenced ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  /**
   * The director asks for this level (1 is normal, lower is quieter) while it knows the Titan is about to come in.
   * It is called every frame, so the level is re-applied each time.
   */
  setHush(level: number): void {
    this.directorHush = level;
    this.applyHush();
  }

  /** Hush the battle for `seconds` of audio clock regardless of the director. For the dev console. */
  hushFor(seconds: number): void {
    if (!this.ctx) return;
    this.manualHushUntil = this.ctx.currentTime + seconds;
    this.applyHush();
  }

  private applyHush(): void {
    const manual = this.ctx !== null && this.ctx.currentTime < this.manualHushUntil;
    const level = Math.min(this.directorHush, manual ? HUSH_LEVEL : 1);
    if (level === this.hushLevel) return;
    this.hushLevel = level;
    if (this.ctx && this.hushBus) this.hushBus.gain.setTargetAtTime(level, this.ctx.currentTime, level < 1 ? 0.25 : 0.04);
  }

  /** Start a sound. Returns false when it was dropped (locked, muted, too soon after the last one, or too many at once). */
  play(name: SoundName, options: PlayOptions = {}): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.world || !this.ui || ctx.state !== "running") {
      this.droppedWhileLocked++;
      return false;
    }
    if (this.muted && !options.force) {
      this.droppedWhileMuted++;
      return false;
    }
    const settings = SOUNDS[name];
    if (settings.bus === "world" && this.worldSilenced && !options.force) return false;
    const now = ctx.currentTime;
    const start = now + (options.delay ?? 0);
    this.voices = this.voices.filter((voice) => voice.end > now);
    if (!options.force) {
      const last = this.lastPlayed.get(name);
      if (last !== undefined && start - last < settings.minGap) {
        this.throttled++;
        return false;
      }
      const inGroup = this.voices.reduce((n, voice) => n + (voice.group === settings.group ? 1 : 0), 0);
      if (inGroup >= GROUP_VOICES[settings.group] || this.voices.length >= MAX_VOICES) {
        this.capped++;
        return false;
      }
    }
    const recipe = RECIPES[name];
    const out = ctx.createGain();
    out.gain.value = settings.level;
    out.connect(settings.bus === "world" ? this.world : this.ui);
    recipe.play({ ctx, out, t: start, rate: options.rate ?? 1, gain: options.gain ?? 1 });
    this.voices.push({ group: settings.group, end: start + recipe.length });
    this.lastPlayed.set(name, start);
    this.played.set(name, (this.played.get(name) ?? 0) + 1);
    this.playedTotal++;
    return true;
  }

  stats(): AudioStats {
    const activeByGroup: Record<string, number> = {};
    const now = this.ctx?.currentTime ?? 0;
    const live = this.voices.filter((voice) => voice.end > now);
    for (const voice of live) activeByGroup[voice.group] = (activeByGroup[voice.group] ?? 0) + 1;
    const played: Record<string, number> = {};
    for (const [name, count] of this.played) played[name] = count;
    return {
      state: this.ctx?.state ?? "not started (touch the page first)",
      muted: this.muted,
      worldSilenced: this.worldSilenced,
      hush: this.hushLevel,
      masterVolume: MASTER_VOLUME,
      active: live.length,
      activeByGroup,
      played,
      playedTotal: this.playedTotal,
      throttled: this.throttled,
      capped: this.capped,
      droppedWhileMuted: this.droppedWhileMuted,
      droppedWhileLocked: this.droppedWhileLocked,
    };
  }

  /**
   * Render one sound offline (no speakers needed) and measure it. This is how a sound can be checked
   * without hearing it: it must not be silent and must stay under 1.0 so it cannot clip by itself.
   */
  async measure(name: SoundName, rate = 1): Promise<SoundMeasure> {
    const sampleRate = 44100;
    const recipe = RECIPES[name];
    const frames = Math.ceil((recipe.length + 0.2) * sampleRate);
    const offline = new OfflineAudioContext(1, frames, sampleRate);
    const out = offline.createGain();
    out.gain.value = SOUNDS[name].level;
    out.connect(offline.destination);
    recipe.play({ ctx: offline, out, t: 0.02, rate, gain: 1 });
    const buffer = await offline.startRendering();
    const data = buffer.getChannelData(0);
    let peak = 0;
    let sum = 0;
    let audible = 0;
    for (let i = 0; i < data.length; i++) {
      const value = Math.abs(data[i]);
      if (value > peak) peak = value;
      sum += value * value;
      if (value > 0.01) audible++;
    }
    const round = (n: number): number => Math.round(n * 1000) / 1000;
    return {
      name,
      seconds: round(data.length / sampleRate),
      peak: round(peak),
      rms: round(Math.sqrt(sum / data.length)),
      audibleSeconds: round(audible / sampleRate),
    };
  }

  /** Every sound's name, for the dev console. */
  get names(): readonly SoundName[] {
    return SOUND_NAMES;
  }
}
