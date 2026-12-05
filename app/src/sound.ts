/**
 * The table's sound: every effect is synthesised live with Web Audio, so there
 * are no audio files to ship, cache or license, and the game stays offline.
 * The one exception is the dice, a short recording of real dice (CC0, in
 * assets/sounds, cached with the app): a rattle is too irregular to synthesise.
 *
 * The rhythm of a game, in the order you hear it:
 *
 *   draw       a soft, low lift of a tile from the wall (a bot's, or yours settling)
 *   clack      a weighty plastic tile landing on felt: a round, low thump (a
 *              little knock and the felt thud under it), the game's base beat
 *   dice       two dice thrown: a recording of real dice (the only sound not synthesised)
 *   meld       the tiles of a call set down together
 *   tick       the very quiet click of a hand tile under your pointer / finger
 *   stick      a thrown counter stick landing on the felt: a wooden knock and a small bounce
 *   stickKnock two counter sticks knocking together: a quick, bright wooden click
 *   chip       a poker chip landing on a pile (Singapore): a bright clay click and a small rattle
 *   bite       you collect an instant payment (Singapore): a bright fanfare and a shower of chips
 *   biteOther  another seat collects one: a shorter, softer flourish from their side
 *   bonus      an animal or a flower of your own seat set out: a quick sparkle
 *   alert      the bright two-note chime when the game asks you to decide
 *   tenpai     Riichi: your hand is ready and you may declare riichi: a warm, rising three-note chime
 *   riichiArm  Riichi: you chose to declare: a short rising charge
 *   riichiCall Riichi: you declare, a taiko hit and a rising shimmer (`riichiOther` is a bot's, from its side)
 *   riichiLand Riichi: the stick lands in its slot: a bright ring over the clack
 *   kan        Riichi: a seat makes a kan: a low wooden knock and two soft bells, from its side (quieter than a riichi)
 *   doraTurn   Riichi: a new dora indicator turns up: a soft glassy rising run of three
 *   riichiWin  Riichi: Tsumo or Ron, yours (a double taiko hit and the win fanfare; an opponent's is `lose`)
 *
 * Sounds are cued by name (`sound.cue("clack", { delay, pan, far })`) and
 * scheduled on the audio clock, so a clack lands exactly with the tile it
 * belongs to. The browser only lets a page play after a user gesture, so the
 * engine unlocks on the first tap, key or click; cues before that are dropped.
 *
 * `createVoices` is separate from the engine so it can be driven with any
 * `BaseAudioContext`, including an `OfflineAudioContext` that renders a cue to
 * a buffer.
 */

import { browserStorage, storedString, type StorageSource } from "./prefs.ts";

/** What a cue may be told: when, how hard, from where, and the details some cues take. */
export interface CueOptions {
  delay?: number;
  intensity?: number;
  pan?: number;
  far?: number;
  own?: boolean;
  count?: number;
  span?: number;
  pitch?: number;
  level?: number;
  value?: number;
}

type Voice = (t: number, options?: CueOptions) => void;

/** The recorded dice takes, decoded. */
interface Samples {
  dice: AudioBuffer[];
}

const MUTE_KEY = "int-maj.sound";
const LEAD = 0.004; // seconds between "now" and the earliest sound
const IDLE_MS = 5000; // quiet this long and the audio context is suspended
const FLOOR = 0.0001; // exponential ramps cannot reach zero

/** The recordings, by cue: files beside the app, fetched and decoded at the first gesture. */
export const SAMPLE_FILES: Readonly<Record<keyof Samples, readonly string[]>> = { dice: ["dice-1.mp3", "dice-2.mp3", "dice-3.mp3", "dice-4.mp3"] };

async function fetchSample(name: string): Promise<ArrayBuffer> {
  const response = await globalThis.fetch(new URL(`../assets/sounds/${name}`, import.meta.url));
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.arrayBuffer();
}

/** Cues that may not repeat faster than this many milliseconds. */
const MIN_GAP: Readonly<Record<string, number>> = { tick: 22, swap: 45, draw: 30, press: 40, stick: 30, stickKnock: 60, chip: 28, bonus: 120 };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/* --------------------------------------------------------- building blocks */

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Two seconds of white noise, made once per context. */
function noiseBuffer(ctx: BaseAudioContext, random: () => number): AudioBuffer {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index++) data[index] = random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
}

function envelope(param: AudioParam, t: number, peak: number, attack: number, decay: number): void {
  param.setValueAtTime(FLOOR, t);
  param.linearRampToValueAtTime(Math.max(peak, FLOOR * 2), t + attack);
  param.exponentialRampToValueAtTime(FLOOR, t + attack + decay);
}

export function createVoices(
  ctx: BaseAudioContext,
  out: AudioNode,
  random: () => number = Math.random,
  samples: Samples = { dice: [] },
) {
  /** A short filtered noise burst. */
  function burst(
    bus: AudioNode,
    t: number,
    {
      type = "bandpass",
      freq,
      q = 1,
      gain,
      attack = 0.001,
      decay,
    }: { type?: BiquadFilterType; freq: number; q?: number; gain: number; attack?: number; decay: number },
  ): void {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(ctx, random);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const amp = ctx.createGain();
    envelope(amp.gain, t, gain, attack, decay);
    source.connect(filter);
    filter.connect(amp);
    amp.connect(bus);
    source.start(t, random() * 1.5);
    source.stop(t + attack + decay + 0.03);
  }

  /** A short pitched tone, optionally sweeping down (or up) to `to`. */
  function tone(
    bus: AudioNode,
    t: number,
    {
      freq,
      to = null,
      sweep = 0.05,
      gain,
      attack = 0.001,
      decay,
      type = "sine",
    }: {
      freq: number;
      to?: number | null;
      sweep?: number;
      gain: number;
      attack?: number;
      decay: number;
      type?: OscillatorType;
    },
  ): void {
    if (freq > 14000) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(to, t + sweep);
    const amp = ctx.createGain();
    envelope(amp.gain, t, gain, attack, decay);
    osc.connect(amp);
    amp.connect(bus);
    osc.start(t);
    osc.stop(t + attack + decay + 0.03);
  }

  /**
   * One sound's own signal path: level, a lowpass (`top`, Hz) that darkens it
   * further with distance (`far`, 0..1) and a pan. Returns the node to connect
   * sources to.
   */
  function lane({
    pan = 0,
    far = 0,
    gain = 1,
    top = 11000,
  }: { pan?: number; far?: number; gain?: number; top?: number } = {}): AudioNode {
    const input = ctx.createGain();
    input.gain.value = gain * (1 - 0.25 * far);
    const dark = ctx.createBiquadFilter();
    dark.type = "lowpass";
    dark.frequency.value = top - far * top * 0.45;
    dark.Q.value = 0.5;
    input.connect(dark);
    let tail: AudioNode = dark;
    if (pan !== 0 && typeof ctx.createStereoPanner === "function") {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      dark.connect(panner);
      tail = panner;
    }
    tail.connect(out);
    return input;
  }

  /** A struck-bell tone: inharmonic partials that fade faster the higher they are. */
  function bell(bus: AudioNode, t: number, freq: number, { gain = 0.3, decay = 0.5 }: { gain?: number; decay?: number } = {}): void {
    const partials: [number, number, number][] = [
      [1, 1, 1],
      [2.01, 0.28, 0.55],
      [2.76, 0.22, 0.35],
      [4.2, 0.08, 0.2],
      [5.4, 0.05, 0.14],
    ];
    for (const [ratio, level, life] of partials) {
      tone(bus, t, { freq: freq * ratio, gain: gain * level, attack: 0.002, decay: decay * life });
    }
  }

  /* ----------------------------------------------------- the tile on felt */

  /**
   * A weighty plastic tile landing on smooth felt: the base beat of the game,
   * so it sits low and round and never sharp. A soft mid "tok" from the tile's
   * edge (felt takes the sting out), the knock of the plastic body falling in
   * pitch, and the dull thud of the felt and table under it carrying most of
   * the weight. The top end is rolled off, and every hit is nearly the same,
   * a little different, like a drummer's.
   */
  function clack(t: number, { intensity = 1, pan = 0, far = 0 }: CueOptions = {}): void {
    const v = 0.55 + 0.45 * clamp(intensity, 0, 1.2);
    const k = 1 + (random() - 0.5) * 0.08;
    const bus = lane({ pan, far, top: 3600, gain: 0.9 * (0.94 + random() * 0.12) });
    burst(bus, t, { freq: 1400 * k, q: 0.8, gain: 0.3 * v, attack: 0.0008, decay: 0.014 });
    tone(bus, t, { freq: 400 * k, to: 190 * k, sweep: 0.06, gain: 0.75 * v, decay: 0.09 });
    tone(bus, t, { freq: 820 * k, gain: 0.1 * v, decay: 0.03 });
    burst(bus, t, { type: "lowpass", freq: 300, q: 0.7, gain: 0.5 * v, attack: 0.001, decay: 0.07 });
    tone(bus, t, { freq: 150 * k, to: 80, sweep: 0.09, gain: 0.36 * v, decay: 0.1 });
  }

  /**
   * Two dice thrown, rattling and settling: a real recording (four takes,
   * CC0, from freesound.org, see assets/sounds/LICENSE.md; a rattle is too
   * irregular to synthesise well), a different take each time. It is played
   * faster or slower so that it ends about when the dice do (`span`,
   * seconds), and a few percent either way. Silent until the recordings are
   * decoded, which happens at the first gesture.
   */
  function dice(t: number, { span = 0.5, intensity = 1, pan = 0, far = 0 }: CueOptions = {}): void {
    const takes = samples.dice;
    if (takes.length === 0) return;
    const buffer = takes[Math.floor(random() * takes.length)]!;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = clamp((buffer.duration / span) * (0.94 + random() * 0.12), 0.7, 1.6);
    source.connect(lane({ pan, far, gain: clamp(intensity, 0, 1.2) }));
    source.start(t);
  }

  /** Tiles set down together: a call's tiles landing a hair apart. */
  function meld(t: number, { count = 3, intensity = 0.9, pan = 0, far = 0 }: CueOptions = {}): void {
    for (let index = 0; index < count; index++) {
      const last = index === count - 1;
      clack(t + index * 0.021 + random() * 0.008, {
        intensity: intensity * (last ? 1 : 0.78),
        pan: pan + (index - (count - 1) / 2) * 0.05,
        far,
      });
    }
  }

  /** The wall dealt out and washed: a quick rattle of tiles, ending in two firm knocks. */
  function deal(t: number): void {
    for (let index = 0; index < 13; index++) {
      clack(t + index * 0.047 + random() * 0.03, {
        intensity: 0.1 + random() * 0.25,
        pan: (random() - 0.5) * 1.4,
        far: 0.35,
      });
    }
    clack(t + 0.7, { intensity: 0.55, pan: -0.15, far: 0.1 });
    clack(t + 0.77, { intensity: 0.6, pan: 0.15, far: 0.1 });
  }

  /** A tile lifted off the wall, or sliding into your rack: a soft, low brush and tap. */
  function draw(t: number, { own = false, pan = 0, far = 0 }: CueOptions = {}): void {
    const bus = lane({ pan, far, top: 3000, gain: own ? 1.0 : 0.7 });
    burst(bus, t, { freq: own ? 1100 : 900, q: 0.8, gain: 0.22, attack: 0.002, decay: own ? 0.032 : 0.026 });
    tone(bus, t, { freq: own ? 360 : 320, to: 200, sweep: 0.035, gain: 0.35, decay: 0.05 });
    burst(bus, t, { type: "lowpass", freq: 280, gain: 0.3, attack: 0.002, decay: 0.04 });
  }

  /* ----------------------------------------------------- the hand and buttons */

  /**
   * The very quiet click of a tile under the pointer. `pitch` (0..1, left to
   * right along the hand) moves it a little, so sweeping the hand ripples.
   */
  function tick(t: number, { pitch = 0.5, level = 1 }: CueOptions = {}): void {
    const p = clamp(pitch, 0, 1);
    const bus = lane({ gain: 1.0 * level });
    burst(bus, t, { freq: 3600 + p * 1600, q: 2.2, gain: 0.4, attack: 0.0003, decay: 0.007 });
    tone(bus, t, { freq: 2300 + p * 700, to: 1900 + p * 500, sweep: 0.008, gain: 0.06, decay: 0.012 });
  }

  /** Two tiles trading places: a slightly lower, woodier double click. */
  function swap(t: number): void {
    const bus = lane({ gain: 1.0 });
    burst(bus, t, { freq: 2500, q: 1.6, gain: 0.3, attack: 0.0004, decay: 0.01 });
    tone(bus, t, { freq: 1500, to: 1100, sweep: 0.012, gain: 0.1, decay: 0.022 });
    burst(bus, t + 0.026, { freq: 3000, q: 1.6, gain: 0.22, attack: 0.0004, decay: 0.008 });
  }

  /** A tile leaving your rack as you throw it: a short, low pluck. */
  function lift(t: number): void {
    const bus = lane({ gain: 1.0 });
    burst(bus, t, { freq: 2100, q: 1.2, gain: 0.26, attack: 0.001, decay: 0.014 });
    tone(bus, t, { freq: 700, to: 380, sweep: 0.025, gain: 0.2, decay: 0.035 });
  }

  /** A button press: a firm but small tap. */
  function press(t: number): void {
    const bus = lane({ gain: 1.0 });
    burst(bus, t, { freq: 2800, q: 1.4, gain: 0.32, attack: 0.0005, decay: 0.01 });
    tone(bus, t, { freq: 1100, to: 700, sweep: 0.02, gain: 0.18, decay: 0.04 });
  }

  /**
   * A thrown counter stick landing on the felt: a hollow wooden knock that
   * falls in pitch, the felt's soft thud under it, and a smaller second knock
   * as the stick bounces once. `value` (the stick's points) makes the heavier
   * sticks a little lower; `pan` places it on the side it lands.
   */
  function stick(t: number, { pan = 0, value = 100 }: CueOptions = {}): void {
    const weight = clamp(Math.log10(Math.max(100, value) / 100) / Math.log10(40), 0, 1);
    const k = (1 - weight * 0.22) * (1 + (random() - 0.5) * 0.1);
    const bus = lane({ pan, top: 6000, gain: 1.0 });
    const knock = (at: number, level: number) => {
      burst(bus, at, { freq: 2600 * k, q: 1.6, gain: 0.32 * level, attack: 0.0005, decay: 0.016 });
      tone(bus, at, { freq: 980 * k, to: 640 * k, sweep: 0.04, gain: 0.6 * level, decay: 0.07 });
      tone(bus, at, { freq: 1870 * k, gain: 0.14 * level, decay: 0.03 });
      burst(bus, at, { type: "lowpass", freq: 380, q: 0.7, gain: 0.32 * level, attack: 0.001, decay: 0.05 });
    };
    knock(t, 1);
    knock(t + 0.07 + random() * 0.03, 0.42);
  }

  /** Two counter sticks knocking together on the felt: a quick, bright wooden click. */
  function stickKnock(t: number, { pan = 0 }: CueOptions = {}): void {
    const k = 1 + (random() - 0.5) * 0.12;
    const bus = lane({ pan, top: 8000, gain: 0.75 });
    burst(bus, t, { freq: 3400 * k, q: 2, gain: 0.3, attack: 0.0004, decay: 0.01 });
    tone(bus, t, { freq: 1500 * k, to: 1150 * k, sweep: 0.02, gain: 0.32, decay: 0.035 });
  }

  /**
   * A clay poker chip landing on a pile (Singapore's counters): a bright,
   * glassy click with a short ring above it, then a smaller second click as
   * it settles on the chips under it. `value` (the chip's units) makes the
   * bigger chips a touch lower; `pan` places it on the side it lands.
   */
  function chip(t: number, { pan = 0, value = 1 }: CueOptions = {}): void {
    const weight = clamp(Math.log10(Math.max(1, value)) / Math.log10(50), 0, 1);
    const k = (1 - weight * 0.12) * (1 + (random() - 0.5) * 0.14);
    const bus = lane({ pan, top: 10000, gain: 0.9 });
    const click = (at: number, level: number) => {
      burst(bus, at, { freq: 5200 * k, q: 2.4, gain: 0.3 * level, attack: 0.0003, decay: 0.012 });
      burst(bus, at, { freq: 2300 * k, q: 3, gain: 0.22 * level, attack: 0.0004, decay: 0.02 });
      tone(bus, at, { freq: 3900 * k, gain: 0.07 * level, decay: 0.05 });
      tone(bus, at, { freq: 6150 * k, gain: 0.04 * level, decay: 0.035 });
    };
    click(t, 1);
    click(t + 0.045 + random() * 0.025, 0.45);
  }

  /** A little rattle of chips: `count` clicks close together, as a pile is pushed over. */
  function chipShower(bus: AudioNode, t: number, count: number, gain: number): void {
    for (let index = 0; index < count; index++) {
      const at = t + index * 0.038 + random() * 0.02;
      const k = 1 + (random() - 0.5) * 0.3;
      burst(bus, at, { freq: 4800 * k, q: 2.2, gain: gain * (1 - index / (count * 1.6)), attack: 0.0003, decay: 0.012 });
      tone(bus, at, { freq: 3600 * k, gain: gain * 0.25, decay: 0.04 });
    }
  }

  /**
   * You collected an instant payment (a bite, a set, a kong): a bright
   * fanfare that climbs a major arpeggio to a held, shimmering chord, with a
   * shower of chips under it. Not the win chime: shorter, brassier, and the
   * chips make it sound like money.
   */
  function bite(t: number): void {
    const bus = lane({ gain: 0.95 });
    const notes = [784, 988, 1175, 1568];
    notes.forEach((freq, index) => {
      bell(bus, t + index * 0.07, freq, { gain: 0.24, decay: 0.45 });
      tone(bus, t + index * 0.07, { freq, gain: 0.08, attack: 0.004, decay: 0.2, type: "triangle" });
    });
    const top = t + notes.length * 0.07;
    for (const freq of [1568, 1976, 2349, 3136]) bell(bus, top, freq, { gain: 0.13, decay: 1.3 });
    // A shimmer: a quick trill on the top note.
    for (let index = 0; index < 6; index++) bell(bus, top + 0.1 + index * 0.055, index % 2 === 0 ? 3136 : 3520, { gain: 0.05, decay: 0.2 });
    chipShower(lane({ gain: 0.8, top: 10000 }), t + 0.05, 9, 0.22);
  }

  /** Another seat collected one: a shorter, softer flourish and a few chips, from their side. */
  function biteOther(t: number, { pan = 0 }: CueOptions = {}): void {
    const bus = lane({ pan, far: 0.15, gain: 0.7 });
    bell(bus, t, 1047, { gain: 0.2, decay: 0.35 });
    bell(bus, t + 0.075, 1319, { gain: 0.2, decay: 0.4 });
    bell(bus, t + 0.15, 1568, { gain: 0.18, decay: 0.6 });
    chipShower(lane({ pan, far: 0.2, gain: 0.6, top: 9000 }), t + 0.04, 4, 0.18);
  }

  /** An animal, or a flower of your own seat, set out: a quick sparkle of two high bells. */
  function bonus(t: number, { pan = 0, own = true }: CueOptions = {}): void {
    const bus = lane({ pan, far: own ? 0 : 0.2, gain: own ? 0.8 : 0.55 });
    bell(bus, t, 2093, { gain: 0.16, decay: 0.35 });
    bell(bus, t + 0.06, 2637, { gain: 0.16, decay: 0.45 });
    bell(bus, t + 0.12, 3136, { gain: 0.1, decay: 0.6 });
  }

  /* ----------------------------------------------------- being asked, and results */

  /**
   * "Be aware": two quick rising bell notes, a fifth apart, bright and clear
   * so that it carries over the clacking. Every call you can make plays it.
   */
  function alert(t: number): void {
    const bus = lane({ gain: 0.85 });
    bell(bus, t, 1568, { gain: 0.3, decay: 0.42 });
    bell(bus, t + 0.095, 2349, { gain: 0.34, decay: 0.55 });
  }

  /** Mah Jong is on offer: the same chime, climbing one note further with a shimmer. */
  function alertWin(t: number): void {
    const bus = lane({ gain: 0.85 });
    bell(bus, t, 1568, { gain: 0.28, decay: 0.42 });
    bell(bus, t + 0.085, 2093, { gain: 0.3, decay: 0.5 });
    bell(bus, t + 0.17, 2637, { gain: 0.34, decay: 0.8 });
    bell(bus, t + 0.17, 3136, { gain: 0.14, decay: 0.9 });
  }

  /** An opponent called: a soft, low bell to go with the call-out. */
  function notice(t: number, { pan = 0 }: CueOptions = {}): void {
    const bus = lane({ pan, far: 0.2, gain: 0.55 });
    bell(bus, t, 784, { gain: 0.2, decay: 0.3 });
    bell(bus, t + 0.07, 1047, { gain: 0.2, decay: 0.38 });
  }

  /** Someone declared fishing: a quiet rising pair. */
  function fishing(t: number, { pan = 0 }: CueOptions = {}): void {
    const bus = lane({ pan, far: 0.15, gain: 0.55 });
    bell(bus, t, 1175, { gain: 0.2, decay: 0.3 });
    bell(bus, t + 0.08, 1760, { gain: 0.22, decay: 0.4 });
  }

  /** You win: the hand is flipped over (a clatter of tiles), then a rising chime. */
  function win(t: number): void {
    for (let index = 0; index < 7; index++) {
      clack(t + index * 0.042 + random() * 0.02, { intensity: 0.5 + random() * 0.3, pan: (random() - 0.5) * 0.8 });
    }
    const bus = lane({ gain: 0.9 });
    const notes = [1047, 1319, 1568, 2093, 2637];
    notes.forEach((freq, index) => bell(bus, t + 0.32 + index * 0.085, freq, { gain: 0.26, decay: 0.7 + index * 0.1 }));
    const finish = t + 0.32 + notes.length * 0.085;
    for (const freq of [1047, 1568, 2093]) bell(bus, finish, freq, { gain: 0.16, decay: 1.6 });
  }

  /** An opponent wins: the clatter, then two gentle falling notes. */
  function lose(t: number): void {
    for (let index = 0; index < 5; index++) {
      clack(t + index * 0.045 + random() * 0.02, { intensity: 0.4 + random() * 0.25, pan: (random() - 0.5) * 0.8, far: 0.2 });
    }
    const bus = lane({ gain: 0.7 });
    bell(bus, t + 0.28, 988, { gain: 0.2, decay: 0.55 });
    bell(bus, t + 0.4, 740, { gain: 0.2, decay: 0.75 });
  }

  /** A drawn hand: two soft falling notes, no clatter. */
  function drawn(t: number): void {
    const bus = lane({ gain: 0.6 });
    bell(bus, t, 880, { gain: 0.2, decay: 0.5 });
    bell(bus, t + 0.16, 659, { gain: 0.2, decay: 0.8 });
  }


  /* ----------------------------------------------------- Riichi: tenpai, declaring, winning */

  /** A taiko hit: a deep skin that falls in pitch, the thump under it and a short slap of the stick. */
  function drum(bus: AudioNode, t: number, { freq = 120, gain = 0.8, decay = 0.42 }: { freq?: number; gain?: number; decay?: number } = {}): void {
    tone(bus, t, { freq, to: freq * 0.42, sweep: 0.16, gain, attack: 0.002, decay });
    tone(bus, t, { freq: freq * 2.1, to: freq * 1.1, sweep: 0.08, gain: gain * 0.28, attack: 0.001, decay: decay * 0.35 });
    burst(bus, t, { type: "lowpass", freq: 260, q: 0.7, gain: gain * 0.55, attack: 0.001, decay: 0.14 });
    burst(bus, t, { freq: 1800, q: 0.9, gain: gain * 0.16, attack: 0.0005, decay: 0.02 });
  }

  /** Your hand is ready and riichi is on offer: three notes climbing with a soft pad under them, warmer and calmer than the alert. */
  function tenpai(t: number): void {
    const bus = lane({ gain: 0.85 });
    bell(bus, t, 784, { gain: 0.22, decay: 0.5 });
    bell(bus, t + 0.12, 1175, { gain: 0.26, decay: 0.6 });
    bell(bus, t + 0.24, 1568, { gain: 0.3, decay: 0.95 });
    tone(bus, t + 0.24, { freq: 392, gain: 0.08, attack: 0.04, decay: 0.9, type: "triangle" });
    bell(bus, t + 0.24, 2349, { gain: 0.1, decay: 1.0 });
  }

  /** You chose riichi and are picking the tile: a quick rising charge that ends on a click. */
  function riichiArm(t: number): void {
    const bus = lane({ gain: 0.8, top: 7000 });
    tone(bus, t, { freq: 220, to: 660, sweep: 0.3, gain: 0.12, attack: 0.05, decay: 0.32, type: "triangle" });
    tone(bus, t, { freq: 330, to: 990, sweep: 0.3, gain: 0.06, attack: 0.05, decay: 0.32 });
    burst(bus, t, { type: "highpass", freq: 2400, q: 0.7, gain: 0.05, attack: 0.18, decay: 0.2 });
    burst(bus, t + 0.32, { freq: 2600, q: 1.6, gain: 0.2, attack: 0.0005, decay: 0.012 });
  }

  /** You declare riichi: one soft taiko hit and two bells over it (a small, sure sound; the stick's own ring follows). */
  function riichiCall(t: number): void {
    drum(lane({ gain: 0.8 }), t, { freq: 115, gain: 0.5, decay: 0.4 });
    const bus = lane({ gain: 0.75 });
    bell(bus, t + 0.1, 988, { gain: 0.16, decay: 0.5 });
    bell(bus, t + 0.19, 1480, { gain: 0.16, decay: 0.7 });
  }

  /** Another seat declares riichi: a lighter hit and two low bells, from its side, that tell you without startling you. */
  function riichiOther(t: number, { pan = 0 }: CueOptions = {}): void {
    drum(lane({ pan, far: 0.2, gain: 0.75 }), t, { freq: 130, gain: 0.55, decay: 0.38 });
    const bus = lane({ pan, far: 0.2, gain: 0.65 });
    bell(bus, t + 0.12, 880, { gain: 0.2, decay: 0.45 });
    bell(bus, t + 0.21, 1319, { gain: 0.2, decay: 0.6 });
  }

  /**
   * A seat makes a kan: a low wooden knock (the fourth tile set down) and two soft bells, the second a fifth above. Meant to be
   * heard by every seat without startling: quieter than a riichi, and from the kan-maker's side.
   */
  function kan(t: number, { pan = 0, own = true }: CueOptions = {}): void {
    const bus = lane({ pan, far: own ? 0 : 0.15, gain: own ? 0.85 : 0.7 });
    tone(bus, t, { freq: 210, to: 120, sweep: 0.07, gain: 0.55, attack: 0.002, decay: 0.16 });
    burst(bus, t, { freq: 1500, q: 0.9, gain: 0.16, attack: 0.0006, decay: 0.014 });
    bell(bus, t + 0.08, 659, { gain: 0.2, decay: 0.6 });
    bell(bus, t + 0.17, 988, { gain: 0.2, decay: 0.85 });
  }

  /** A new dora indicator turns up: a soft, glassy run of three rising notes, bright and short, the same for every seat. */
  function doraTurn(t: number): void {
    const bus = lane({ gain: 0.7 });
    bell(bus, t, 1319, { gain: 0.15, decay: 0.45 });
    bell(bus, t + 0.09, 1760, { gain: 0.15, decay: 0.55 });
    bell(bus, t + 0.18, 2637, { gain: 0.16, decay: 0.95 });
  }

  /** The stick lands in its slot: a ring, bright and short, over the clack. */
  function riichiLand(t: number, { pan = 0, own = true }: CueOptions = {}): void {
    const bus = lane({ pan, far: own ? 0 : 0.15, gain: own ? 0.85 : 0.6 });
    bell(bus, t, 2093, { gain: 0.18, decay: 0.55 });
    bell(bus, t + 0.04, 3136, { gain: 0.1, decay: 0.7 });
  }

  /** You win with Tsumo or Ron: two taiko hits, then the win fanfare. */
  function riichiWin(t: number): void {
    const bus = lane({ gain: 1 });
    drum(bus, t, { freq: 120, gain: 0.8, decay: 0.45 });
    drum(bus, t + 0.17, { freq: 100, gain: 0.95, decay: 0.7 });
    win(t + 0.3);
  }

  /* ----------------------------------------------------- the course's coach */

  /** The coach says yes (a right tap or move): a warm rising third with a small sparkle, short and light. */
  function coachYes(t: number): void {
    const bus = lane({ gain: 0.8 });
    bell(bus, t, 1047, { gain: 0.24, decay: 0.32 });
    bell(bus, t + 0.075, 1319, { gain: 0.28, decay: 0.45 });
    bell(bus, t + 0.075, 2637, { gain: 0.06, decay: 0.3 });
  }

  /**
   * The coach says not that one: a soft, low falling "bonk", rounded and
   * muffled, so it tells without scolding. Unlike every bell of the game.
   */
  function coachNo(t: number): void {
    const bus = lane({ gain: 0.75, top: 2400 });
    tone(bus, t, { freq: 392, to: 330, sweep: 0.08, gain: 0.22, attack: 0.004, decay: 0.16, type: "triangle" });
    tone(bus, t + 0.11, { freq: 311, to: 247, sweep: 0.12, gain: 0.22, attack: 0.004, decay: 0.24, type: "triangle" });
  }

  /** A lesson done: a longer climb of four notes and a held, shimmering chord above it. */
  function lessonDone(t: number): void {
    const bus = lane({ gain: 0.9 });
    const notes = [1047, 1319, 1568, 2093];
    notes.forEach((freq, index) => bell(bus, t + index * 0.11, freq, { gain: 0.26, decay: 0.6 + index * 0.1 }));
    const held = t + notes.length * 0.11;
    for (const freq of [1047, 1319, 1568, 2093]) bell(bus, held, freq, { gain: 0.13, decay: 1.9 });
    bell(bus, held + 0.12, 2637, { gain: 0.1, decay: 1.2 });
    bell(bus, held + 0.22, 3136, { gain: 0.08, decay: 1.2 });
  }

  return {
    clack,
    dice,
    meld,
    deal,
    draw,
    tick,
    swap,
    lift,
    press,
    stick,
    stickKnock,
    chip,
    bite,
    biteOther,
    bonus,
    alert,
    alertWin,
    tenpai,
    riichiArm,
    riichiCall,
    riichiOther,
    riichiLand,
    kan,
    doraTurn,
    riichiWin,
    notice,
    fishing,
    win,
    lose,
    drawn,
    coachYes,
    coachNo,
    lessonDone,
  } satisfies Record<string, Voice>;
}

/* --------------------------------------------------------- the engine */

/**
 * The sound engine: unlocks audio on the first gesture, keeps the on / off
 * choice, and plays named cues. Everything is injectable for tests.
 */
/** The page, as far as the sound engine needs it. */
interface SoundDocument {
  hidden: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
}

type AudioContextConstructor = new (options?: AudioContextOptions) => AudioContext;

export function createSound({
  storage = browserStorage,
  AudioContextClass = globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext ??
    null,
  now = () => (globalThis.performance ? globalThis.performance.now() : Date.now()),
  random = Math.random,
  doc = globalThis.document ?? null,
  setTimer = (fn: () => void, ms: number): unknown => globalThis.setTimeout(fn, ms),
  clearTimer = (id: unknown): void => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  loadSample = fetchSample,
}: {
  storage?: StorageSource;
  AudioContextClass?: AudioContextConstructor | null;
  now?: () => number;
  random?: () => number;
  doc?: SoundDocument | null;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
  loadSample?: (name: string) => Promise<ArrayBuffer>;
} = {}) {
  let ctx: AudioContext | null = null;
  let voices: Readonly<Record<string, Voice | undefined>> | null = null;
  const samples: Samples = { dice: [] };
  const lastPlayed = new Map<string, number>();
  let idleTimer: unknown = null;
  let idleSuspended = false;

  const stored = storedString(MUTE_KEY, storage);
  let muted = stored.read() === "off";

  function build(): void {
    if (ctx !== null || AudioContextClass === null) return;
    try {
      ctx = new AudioContextClass({ latencyHint: "interactive" });
    } catch {
      ctx = null;
      return;
    }
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 20;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    master.connect(limiter);
    limiter.connect(ctx.destination);
    voices = createVoices(ctx, master, random, samples);
    void loadSamples(ctx);
  }

  /** Fetch and decode the recordings; one that will not load is skipped, and its cue stays silent. */
  async function loadSamples(context: BaseAudioContext): Promise<void> {
    for (const [cue, files] of Object.entries(SAMPLE_FILES) as [keyof Samples, readonly string[]][]) {
      for (const name of files) {
        try {
          const bytes = await loadSample(name);
          samples[cue].push(await context.decodeAudioData(bytes));
        } catch {
          // Offline without a cached copy, or a browser that cannot decode it.
        }
      }
    }
  }

  /** Stop the clock when nothing has sounded for a while, so iOS sees no audio activity. */
  function armIdle(): void {
    if (idleTimer !== null) clearTimer(idleTimer);
    idleTimer = setTimer(() => {
      idleTimer = null;
      if (ctx === null || ctx.state !== "running") return;
      idleSuspended = true;
      try {
        void ctx.suspend()?.catch?.(() => {});
      } catch {
        idleSuspended = false;
      }
    }, IDLE_MS);
  }

  /** Called from a user gesture: create / resume the context so sound can play. */
  function unlock(): void {
    if (AudioContextClass === null) return;
    try {
      // iOS: "ambient" mixes with other audio and does not count as media
      // playback, so no speaker symbol shows in the Dynamic Island. The price
      // is that the silent switch mutes the game; the menu's Sound button stays.
      const session = (globalThis.navigator as { audioSession?: { type: string } } | undefined)?.audioSession;
      if (session) session.type = "ambient";
    } catch {
      // Not supported: Web Audio still plays.
    }
    build();
    if (ctx === null) return;
    if (ctx.state === "running") {
      idleSuspended = false;
      armIdle();
      return;
    }
    // Woken from idle, the context stays "idle" until it really runs: a cue in the
    // meantime (the meld a Pung tap sets off) is scheduled on the frozen clock, not dropped.
    try {
      void ctx.resume()?.catch?.(() => {});
      // Older iOS only counts a sound started inside the gesture.
      const silent = ctx.createBufferSource();
      silent.buffer = ctx.createBuffer(1, 1, 22050);
      silent.connect(ctx.destination);
      silent.start(0);
    } catch {
      // Try again on the next gesture.
    }
  }

  const engine = {
    /** Set to an array to record every cue asked for (tests, debugging); a page may predefine `__soundTrace`. */
    trace: (globalThis as { __soundTrace?: ({ name: string } & CueOptions)[] }).__soundTrace ?? null,

    get muted() {
      return muted;
    },

    get running() {
      return ctx !== null && ctx.state === "running";
    },

    /** Watch the page's gestures so the first tap, click or key unlocks audio. */
    install(target: Pick<Window, "addEventListener"> | undefined = globalThis.window): void {
      if (!target?.addEventListener) return;
      for (const type of ["pointerdown", "touchend", "click", "keydown"]) {
        target.addEventListener(type, unlock, { capture: true, passive: true });
      }
      doc?.addEventListener?.("visibilitychange", () => {
        if (doc?.hidden || ctx === null || ctx.state === "running" || idleSuspended) return;
        void ctx.resume()?.catch?.(() => {});
      });
    },

    unlock,

    /** How many dice recordings are decoded and ready (4 once audio has started and they loaded). */
    get samplesLoaded() {
      return samples.dice.length;
    },

    setMuted(value: boolean): void {
      muted = Boolean(value);
      stored.write(muted ? "off" : "on");
    },

    /**
     * Play a cue. `delay` (seconds) schedules it ahead on the audio clock, so
     * it can be asked for when an animation starts and land when it ends.
     * Returns whether anything was scheduled.
     */
    cue(name: string, options: CueOptions = {}): boolean {
      if (engine.trace) engine.trace.push({ name, ...options });
      if (muted || ctx === null || voices === null) return false;
      if (ctx.state !== "running" && !idleSuspended) return false;
      if (doc?.hidden) return false;
      const voice = voices[name];
      if (typeof voice !== "function") return false;
      const gap = MIN_GAP[name];
      if (gap !== undefined) {
        const at = now();
        if (at - (lastPlayed.get(name) ?? -Infinity) < gap) return false;
        lastPlayed.set(name, at);
      }
      if (idleSuspended) {
        // Woken from idle: the clock is frozen while suspended, so what is
        // scheduled now starts the moment the context runs again.
        idleSuspended = false;
        try {
          void ctx.resume()?.catch?.(() => {});
        } catch {
          // The next gesture unlocks again.
        }
      }
      voice(ctx.currentTime + LEAD + Math.max(0, options.delay ?? 0), options);
      armIdle();
      return true;
    },
  };
  return engine;
}

/** The page's one engine. */
export const sound = createSound();
