import type { SoundName } from "./config";

/** What a recipe is given: where to play, when, and how much to bend the pitch and volume. */
export interface Voice {
  readonly ctx: BaseAudioContext;
  readonly out: AudioNode;
  /** Start time on the audio clock. */
  readonly t: number;
  /** Pitch multiplier. 1 is the recipe as written. */
  readonly rate: number;
  /** Volume multiplier. */
  readonly gain: number;
}

export interface Recipe {
  /** Seconds the sound is audible for, with a little extra for the tail. */
  readonly length: number;
  readonly play: (voice: Voice) => void;
}

const FLOOR = 0.0001;

// ---- Noise ----

type NoiseKind = "white" | "brown";
const noiseBuffers = new WeakMap<BaseAudioContext, Record<NoiseKind, AudioBuffer>>();
const NOISE_SECONDS = 3.5;

/** A few seconds of noise, made once per audio context and shared. A fixed seed makes it the same every time. */
function noiseBuffer(ctx: BaseAudioContext, kind: NoiseKind): AudioBuffer {
  let buffers = noiseBuffers.get(ctx);
  if (!buffers) {
    const make = (brown: boolean): AudioBuffer => {
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * NOISE_SECONDS), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = brown ? 7919 : 104729;
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const white = seed / 2147483648 - 1;
        if (brown) {
          last = (last + 0.02 * white) / 1.02;
          data[i] = last * 3.5;
        } else {
          data[i] = white;
        }
      }
      return buffer;
    };
    buffers = { white: make(false), brown: make(true) };
    noiseBuffers.set(ctx, buffers);
  }
  return buffers[kind];
}

// ---- Building blocks ----

interface ToneOptions {
  readonly type: OscillatorType;
  readonly f0: number;
  /** Frequency at the end. The pitch glides there. */
  readonly f1?: number;
  readonly at?: number;
  readonly dur: number;
  readonly peak: number;
  readonly attack?: number;
  /** Low-pass filter that moves from the first to the second cutoff over the tone. */
  readonly cutoff?: readonly [number, number];
  /** Band-pass instead of low-pass, to give a vowel-like cry. */
  readonly band?: readonly [number, number, number];
  /** Slow volume wobble: [Hz, depth 0..1]. */
  readonly wobble?: readonly [number, number];
  readonly detune?: number;
}

function envelope(param: AudioParam, t: number, attack: number, dur: number, peak: number): void {
  param.setValueAtTime(FLOOR, t);
  param.linearRampToValueAtTime(Math.max(peak, FLOOR * 2), t + attack);
  param.exponentialRampToValueAtTime(FLOOR, t + dur);
}

function tone(v: Voice, o: ToneOptions): void {
  const t = v.t + (o.at ?? 0);
  const end = t + o.dur;
  const osc = v.ctx.createOscillator();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.f0 * v.rate, t);
  if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1 * v.rate), end);
  if (o.detune) osc.detune.value = o.detune;
  let node: AudioNode = osc;
  if (o.cutoff) {
    const filter = v.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(o.cutoff[0], t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.cutoff[1]), end);
    node.connect(filter);
    node = filter;
  }
  if (o.band) {
    const filter = v.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(o.band[0] * v.rate, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.band[1] * v.rate), end);
    filter.Q.value = o.band[2];
    node.connect(filter);
    node = filter;
  }
  const shape = v.ctx.createGain();
  envelope(shape.gain, t, o.attack ?? 0.005, o.dur, o.peak * v.gain);
  node.connect(shape);
  let tail: AudioNode = shape;
  if (o.wobble) {
    const wobble = v.ctx.createGain();
    wobble.gain.value = 1 - o.wobble[1];
    const lfo = v.ctx.createOscillator();
    lfo.frequency.value = o.wobble[0];
    const depth = v.ctx.createGain();
    depth.gain.value = o.wobble[1];
    lfo.connect(depth);
    depth.connect(wobble.gain);
    lfo.start(t);
    lfo.stop(end + 0.05);
    shape.connect(wobble);
    tail = wobble;
  }
  tail.connect(v.out);
  osc.start(t);
  osc.stop(end + 0.05);
}

interface NoiseOptions {
  readonly kind: NoiseKind;
  readonly filter: BiquadFilterType;
  readonly f0: number;
  readonly f1?: number;
  readonly q?: number;
  readonly at?: number;
  readonly dur: number;
  readonly peak: number;
  readonly attack?: number;
}

function noise(v: Voice, o: NoiseOptions): void {
  const t = v.t + (o.at ?? 0);
  const end = t + o.dur;
  const source = v.ctx.createBufferSource();
  source.buffer = noiseBuffer(v.ctx, o.kind);
  const filter = v.ctx.createBiquadFilter();
  filter.type = o.filter;
  filter.Q.value = o.q ?? 0.8;
  filter.frequency.setValueAtTime(o.f0, t);
  if (o.f1 !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), end);
  const shape = v.ctx.createGain();
  envelope(shape.gain, t, o.attack ?? 0.005, o.dur, o.peak * v.gain);
  source.connect(filter);
  filter.connect(shape);
  shape.connect(v.out);
  const offset = Math.min(NOISE_SECONDS - o.dur - 0.05, (t * 7.31) % (NOISE_SECONDS - o.dur - 0.05));
  source.start(t, Math.max(0, offset));
  source.stop(end + 0.05);
}

/** Note frequencies in Hz. */
const NOTE = {
  A2: 110, D3: 146.83, F3: 174.61, A3: 220, C4: 261.63, E4: 329.63, G4: 392, A4: 440, C5: 523.25, E5: 659.25,
  G5: 783.99, C6: 1046.5, E6: 1318.5, A6: 1760, B6: 1975.5, G6: 1568, D6: 1174.7,
} as const;

// ---- The sounds ----

const arrow: Recipe = {
  length: 0.35,
  play: (v) => {
    noise(v, { kind: "white", filter: "bandpass", f0: 800, f1: 3600, q: 1.1, dur: 0.22, peak: 0.3, attack: 0.04 });
    tone(v, { type: "triangle", f0: 640, f1: 200, dur: 0.1, peak: 0.14 });
  },
};

const cannon: Recipe = {
  length: 1,
  play: (v) => {
    tone(v, { type: "sine", f0: 130, f1: 38, dur: 0.6, peak: 0.55 });
    noise(v, { kind: "brown", filter: "lowpass", f0: 1000, f1: 110, dur: 0.45, peak: 0.55 });
    noise(v, { kind: "white", filter: "highpass", f0: 2500, dur: 0.05, peak: 0.25 });
  },
};

const explosion: Recipe = {
  length: 1.3,
  play: (v) => {
    tone(v, { type: "sine", f0: 80, f1: 28, dur: 0.8, peak: 0.5 });
    noise(v, { kind: "brown", filter: "lowpass", f0: 1600, f1: 80, dur: 1.1, peak: 0.6 });
    noise(v, { kind: "white", filter: "bandpass", f0: 3000, f1: 700, q: 0.7, dur: 0.35, peak: 0.28 });
    for (let i = 0; i < 4; i++) {
      noise(v, { kind: "white", filter: "bandpass", f0: 1800 + i * 600, q: 3, at: 0.08 + i * 0.07, dur: 0.05, peak: 0.1 });
    }
  },
};

const ice: Recipe = {
  length: 0.6,
  play: (v) => {
    const pings = [3200, 4600, 2700, 5400, 3900];
    pings.forEach((f, i) => tone(v, { type: "sine", f0: f, f1: f * 0.9, at: i * 0.035, dur: 0.12, peak: 0.1 }));
    noise(v, { kind: "white", filter: "highpass", f0: 6500, dur: 0.22, peak: 0.16, attack: 0.01 });
    tone(v, { type: "triangle", f0: 900, f1: 380, dur: 0.12, peak: 0.1 });
  },
};

const march: Recipe = {
  length: 0.6,
  play: (v) => {
    for (let i = 0; i < 3; i++) {
      tone(v, { type: "sine", f0: 78, f1: 46, at: i * 0.13, dur: 0.12, peak: 0.28 });
      noise(v, { kind: "brown", filter: "lowpass", f0: 420, f1: 160, at: i * 0.13, dur: 0.14, peak: 0.3 });
    }
  },
};

const steps: Recipe = {
  length: 0.45,
  play: (v) => {
    for (let i = 0; i < 4; i++) {
      noise(v, { kind: "white", filter: "bandpass", f0: 1300 + (i % 2) * 400, q: 2, at: i * 0.07, dur: 0.045, peak: 0.6 });
    }
  },
};

const stomp: Recipe = {
  length: 0.7,
  play: (v) => {
    tone(v, { type: "sine", f0: 64, f1: 28, dur: 0.4, peak: 0.6 });
    noise(v, { kind: "brown", filter: "lowpass", f0: 260, f1: 90, dur: 0.4, peak: 0.55 });
    noise(v, { kind: "white", filter: "bandpass", f0: 700, q: 1.5, at: 0.02, dur: 0.1, peak: 0.1 });
  },
};

const hurt: Recipe = {
  length: 0.35,
  play: (v) => {
    tone(v, { type: "sawtooth", f0: 460, f1: 230, dur: 0.2, peak: 0.28, attack: 0.02, band: [1100, 700, 3] });
    tone(v, { type: "square", f0: 232, f1: 120, dur: 0.18, peak: 0.08, attack: 0.02, cutoff: [900, 400] });
  },
};

const death: Recipe = {
  length: 0.8,
  play: (v) => {
    noise(v, { kind: "white", filter: "bandpass", f0: 3400, f1: 380, q: 1.4, dur: 0.6, peak: 0.28, attack: 0.03 });
    tone(v, { type: "sine", f0: 720, f1: 140, dur: 0.5, peak: 0.16, attack: 0.02, wobble: [22, 0.5] });
    tone(v, { type: "triangle", f0: 1080, f1: 210, dur: 0.45, peak: 0.07, attack: 0.02, wobble: [31, 0.5] });
  },
};

const bossRoar: Recipe = {
  length: 2.2,
  play: (v) => {
    tone(v, { type: "sawtooth", f0: 98, f1: 52, dur: 1.9, peak: 0.55, attack: 0.25, cutoff: [650, 160], wobble: [14, 0.35] });
    tone(v, { type: "square", f0: 49, f1: 31, dur: 1.7, peak: 0.35, attack: 0.2, cutoff: [300, 120] });
    noise(v, { kind: "brown", filter: "lowpass", f0: 600, f1: 140, dur: 1.8, peak: 0.45, attack: 0.2 });
  },
};

const titanRoar: Recipe = {
  length: 3.2,
  play: (v) => {
    tone(v, { type: "sawtooth", f0: 66, f1: 33, dur: 2.9, peak: 0.55, attack: 0.4, cutoff: [480, 110], wobble: [9, 0.4] });
    tone(v, { type: "sawtooth", f0: 69, f1: 34.5, dur: 2.8, peak: 0.4, attack: 0.4, cutoff: [420, 100], wobble: [7, 0.4] });
    tone(v, { type: "sine", f0: 36, f1: 24, dur: 2.7, peak: 0.45, attack: 0.3 });
    noise(v, { kind: "brown", filter: "lowpass", f0: 420, f1: 90, dur: 2.8, peak: 0.55, attack: 0.35 });
  },
};

const titanHorn: Recipe = {
  length: 2.8,
  play: (v) => {
    tone(v, { type: "sawtooth", f0: 110, f1: 104, dur: 2.5, peak: 0.28, attack: 0.5, cutoff: [500, 1100], detune: -6 });
    tone(v, { type: "sawtooth", f0: 165, f1: 156, dur: 2.5, peak: 0.2, attack: 0.55, cutoff: [500, 1000], detune: 5 });
    tone(v, { type: "square", f0: 55, f1: 52, dur: 2.4, peak: 0.16, attack: 0.5, cutoff: [300, 400] });
  },
};

const breath: Recipe = {
  length: 1.6,
  play: (v) => {
    noise(v, { kind: "white", filter: "bandpass", f0: 380, f1: 760, q: 1.3, dur: 0.55, peak: 0.2, attack: 0.3 });
    noise(v, { kind: "white", filter: "bandpass", f0: 800, f1: 260, q: 1.1, at: 0.5, dur: 0.75, peak: 0.22, attack: 0.15 });
    tone(v, { type: "sine", f0: 70, f1: 50, at: 0.5, dur: 0.7, peak: 0.2, attack: 0.15 });
  },
};

const angryRoar: Recipe = {
  length: 1.4,
  play: (v) => {
    tone(v, { type: "sawtooth", f0: 190, f1: 78, dur: 1.1, peak: 0.45, attack: 0.08, band: [900, 450, 2], wobble: [24, 0.35] });
    tone(v, { type: "square", f0: 95, f1: 40, dur: 1, peak: 0.28, attack: 0.08, cutoff: [700, 200] });
    noise(v, { kind: "brown", filter: "lowpass", f0: 800, f1: 160, dur: 1, peak: 0.3, attack: 0.08 });
  },
};

const alarm: Recipe = {
  length: 0.95,
  play: (v) => {
    for (let i = 0; i < 4; i++) {
      tone(v, { type: "square", f0: i % 2 ? 660 : 880, at: i * 0.16, dur: 0.14, peak: 0.2, attack: 0.01, cutoff: [2200, 1800] });
    }
  },
};

const thunder: Recipe = {
  length: 2,
  play: (v) => {
    noise(v, { kind: "white", filter: "highpass", f0: 1800, dur: 0.12, peak: 0.55, attack: 0.002 });
    noise(v, { kind: "white", filter: "bandpass", f0: 1200, f1: 200, q: 0.6, dur: 0.5, peak: 0.45, attack: 0.005 });
    noise(v, { kind: "brown", filter: "lowpass", f0: 1000, f1: 70, at: 0.04, dur: 1.7, peak: 0.7, attack: 0.1 });
    tone(v, { type: "sine", f0: 60, f1: 30, at: 0.05, dur: 1.2, peak: 0.35, attack: 0.05 });
  },
};

const thunderBig: Recipe = {
  length: 3.2,
  play: (v) => {
    noise(v, { kind: "white", filter: "highpass", f0: 1500, dur: 0.18, peak: 0.6, attack: 0.002 });
    noise(v, { kind: "white", filter: "bandpass", f0: 1000, f1: 150, q: 0.6, dur: 0.8, peak: 0.5, attack: 0.005 });
    noise(v, { kind: "brown", filter: "lowpass", f0: 900, f1: 55, at: 0.04, dur: 2.9, peak: 0.85, attack: 0.15 });
    noise(v, { kind: "brown", filter: "lowpass", f0: 600, f1: 50, at: 0.6, dur: 2.2, peak: 0.45, attack: 0.2 });
    tone(v, { type: "sine", f0: 52, f1: 24, at: 0.05, dur: 2, peak: 0.45, attack: 0.05 });
  },
};

/** One bell-like ping: a sine and a quieter bright partial. */
function ping(v: Voice, f: number, at: number, dur: number, peak: number): void {
  tone(v, { type: "sine", f0: f, at, dur, peak, attack: 0.004 });
  tone(v, { type: "sine", f0: f * 2.76, at, dur: dur * 0.5, peak: peak * 0.3, attack: 0.004 });
}

const coin: Recipe = {
  length: 0.5,
  play: (v) => {
    ping(v, NOTE.E6, 0, 0.18, 0.2);
    ping(v, NOTE.A6, 0.07, 0.3, 0.2);
  },
};

const coinUp: Recipe = {
  length: 0.7,
  play: (v) => {
    ping(v, NOTE.A6 / 2, 0, 0.16, 0.18);
    ping(v, NOTE.D6, 0.07, 0.16, 0.18);
    ping(v, NOTE.A6, 0.14, 0.4, 0.2);
  },
};

const sell: Recipe = {
  length: 0.6,
  play: (v) => {
    ping(v, NOTE.G6, 0, 0.12, 0.17);
    ping(v, NOTE.E6, 0.05, 0.12, 0.17);
    ping(v, NOTE.B6, 0.1, 0.12, 0.17);
    noise(v, { kind: "white", filter: "highpass", f0: 5500, at: 0.04, dur: 0.2, peak: 0.07 });
  },
};

const repair: Recipe = {
  length: 1.4,
  play: (v) => {
    ping(v, 784, 0, 0.9, 0.22);
    ping(v, 1175, 0.12, 1, 0.2);
    ping(v, 1568, 0.24, 1, 0.14);
  },
};

const jingle: Recipe = {
  length: 1.6,
  play: (v) => {
    [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f, i) => {
      tone(v, { type: "triangle", f0: f, at: i * 0.11, dur: i === 3 ? 0.9 : 0.25, peak: 0.24, attack: 0.01 });
      tone(v, { type: "sine", f0: f * 2, at: i * 0.11, dur: i === 3 ? 0.7 : 0.18, peak: 0.07, attack: 0.01 });
    });
  },
};

/** A brass-like note: two slightly detuned sawtooths under a low-pass that opens as the note starts. */
function brass(v: Voice, f: number, at: number, dur: number, peak: number): void {
  tone(v, { type: "sawtooth", f0: f, at, dur, peak, attack: 0.03, cutoff: [700, 2600], detune: -7 });
  tone(v, { type: "sawtooth", f0: f, at, dur, peak: peak * 0.8, attack: 0.03, cutoff: [700, 2600], detune: 7 });
}

const victory: Recipe = {
  length: 4,
  play: (v) => {
    brass(v, NOTE.C4, 0, 0.3, 0.12);
    brass(v, NOTE.E4, 0.28, 0.3, 0.12);
    brass(v, NOTE.G4, 0.56, 0.3, 0.12);
    brass(v, NOTE.C5, 0.84, 0.5, 0.14);
    [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.C5].forEach((f) => brass(v, f, 1.4, 2.4, 0.11));
    [NOTE.G5, NOTE.C6, NOTE.E6].forEach((f, i) => ping(v, f, 1.6 + i * 0.16, 1.4, 0.12));
  },
};

const defeat: Recipe = {
  length: 4.2,
  play: (v) => {
    [NOTE.A3, NOTE.F3, NOTE.D3, NOTE.A2].forEach((f, i) => {
      tone(v, { type: "sawtooth", f0: f, at: i * 0.55, dur: i === 3 ? 2.4 : 0.7, peak: 0.2, attack: 0.05, cutoff: [800, 300], detune: -5 });
      tone(v, { type: "sawtooth", f0: f, at: i * 0.55, dur: i === 3 ? 2.4 : 0.7, peak: 0.16, attack: 0.05, cutoff: [800, 300], detune: 6 });
    });
    tone(v, { type: "sine", f0: 70, f1: 28, at: 1.65, dur: 2, peak: 0.4, attack: 0.03 });
    noise(v, { kind: "brown", filter: "lowpass", f0: 500, f1: 80, at: 1.65, dur: 2.2, peak: 0.35, attack: 0.05 });
  },
};

const fanfare: Recipe = {
  length: 3.6,
  play: (v) => {
    brass(v, NOTE.G4, 0, 0.22, 0.12);
    brass(v, NOTE.C5, 0.2, 0.22, 0.12);
    brass(v, NOTE.E5, 0.4, 0.22, 0.12);
    [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6].forEach((f) => brass(v, f, 0.7, 2.2, 0.1));
    [NOTE.E6, NOTE.G6, NOTE.A6, NOTE.B6, NOTE.E6, NOTE.A6].forEach((f, i) => ping(v, f, 0.75 + i * 0.09, 1, 0.1));
    noise(v, { kind: "white", filter: "highpass", f0: 5000, at: 0.7, dur: 0.6, peak: 0.06, attack: 0.05 });
  },
};

export const RECIPES: Readonly<Record<SoundName, Recipe>> = {
  arrow,
  cannon,
  explosion,
  ice,
  march,
  steps,
  stomp,
  hurt,
  death,
  bossRoar,
  titanRoar,
  titanHorn,
  breath,
  angryRoar,
  alarm,
  thunder,
  thunderBig,
  coin,
  coinUp,
  sell,
  jingle,
  victory,
  defeat,
  repair,
  fanfare,
};
