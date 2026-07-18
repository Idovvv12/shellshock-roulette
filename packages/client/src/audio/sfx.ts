/**
 * Self-contained WebAudio SFX synthesizer — zero audio files, zero deps.
 * Every sound is built from oscillators + filtered noise at call time.
 * The AudioContext is created lazily on the first user gesture (autoplay
 * policy) and every play() is a silent no-op until then, or while muted.
 */

export type SfxName =
  | 'cock'
  | 'heartbeat'
  | 'boom'
  | 'click'
  | 'shatter'
  | 'stamp'
  | 'whoosh'
  | 'shells'
  | 'deal'
  | 'cancel'
  | 'shield'
  | 'win'
  | 'fuse'
  | 'ui';

const MUTE_KEY = 'shellshock.muted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = ((): boolean => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();

function ensureContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  const len = ctx.sampleRate;
  noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return ctx;
}

/** Call from any user gesture handler; safe to call repeatedly. */
export function unlock(): void {
  const c = ensureContext();
  if (c && c.state === 'suspended') void c.resume();
}

export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}

export function isMuted(): boolean {
  return muted;
}

// -- building blocks --------------------------------------------------------

interface NoiseOpts {
  at: number;
  dur: number;
  gain: number;
  type?: BiquadFilterType;
  freq?: number;
  freqEnd?: number;
  q?: number;
}

function noise(o: NoiseOpts): void {
  if (!ctx || !master || !noiseBuffer) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  src.playbackRate.value = 0.7 + Math.random() * 0.6;
  const filter = ctx.createBiquadFilter();
  filter.type = o.type ?? 'lowpass';
  filter.frequency.setValueAtTime(o.freq ?? 800, o.at);
  if (o.freqEnd !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(o.freqEnd, 30), o.at + o.dur);
  filter.Q.value = o.q ?? 0.8;
  const g = ctx.createGain();
  g.gain.setValueAtTime(o.gain, o.at);
  g.gain.exponentialRampToValueAtTime(0.0008, o.at + o.dur);
  src.connect(filter).connect(g).connect(master);
  src.start(o.at);
  src.stop(o.at + o.dur + 0.05);
}

interface ToneOpts {
  at: number;
  dur: number;
  gain: number;
  freq: number;
  freqEnd?: number;
  type?: OscillatorType;
}

function tone(o: ToneOpts): void {
  if (!ctx || !master) return;
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, o.at);
  if (o.freqEnd !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(o.freqEnd, 20), o.at + o.dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(o.gain, o.at);
  g.gain.exponentialRampToValueAtTime(0.0008, o.at + o.dur);
  osc.connect(g).connect(master);
  osc.start(o.at);
  osc.stop(o.at + o.dur + 0.05);
}

// -- the sounds --------------------------------------------------------------

function synth(name: SfxName, t: number): void {
  switch (name) {
    case 'cock': // pump-action rack: two metallic snaps
      noise({ at: t, dur: 0.05, gain: 0.35, type: 'bandpass', freq: 2400, q: 4 });
      noise({ at: t + 0.09, dur: 0.07, gain: 0.45, type: 'bandpass', freq: 1600, q: 3 });
      tone({ at: t + 0.09, dur: 0.06, gain: 0.12, freq: 210, freqEnd: 90, type: 'triangle' });
      return;
    case 'heartbeat': // lub-dub
      tone({ at: t, dur: 0.11, gain: 0.5, freq: 62, freqEnd: 40 });
      tone({ at: t + 0.16, dur: 0.09, gain: 0.34, freq: 54, freqEnd: 36 });
      return;
    case 'boom': // the live shot
      noise({ at: t, dur: 0.5, gain: 1.0, type: 'lowpass', freq: 5000, freqEnd: 90 });
      tone({ at: t, dur: 0.45, gain: 0.9, freq: 120, freqEnd: 28 });
      noise({ at: t + 0.02, dur: 0.9, gain: 0.28, type: 'lowpass', freq: 900, freqEnd: 60 });
      return;
    case 'click': // dry blank click + relief hiss
      noise({ at: t, dur: 0.035, gain: 0.5, type: 'bandpass', freq: 3000, q: 5 });
      tone({ at: t, dur: 0.04, gain: 0.18, freq: 320, freqEnd: 150, type: 'square' });
      noise({ at: t + 0.12, dur: 0.5, gain: 0.06, type: 'highpass', freq: 2500 });
      return;
    case 'shatter': // heart shards
      for (let i = 0; i < 4; i++) {
        noise({ at: t + i * 0.03, dur: 0.09, gain: 0.16, type: 'bandpass', freq: 3600 + i * 800, q: 8 });
      }
      return;
    case 'stamp': // heavy thud (elimination / DON'T)
      tone({ at: t, dur: 0.22, gain: 0.7, freq: 90, freqEnd: 34 });
      noise({ at: t, dur: 0.12, gain: 0.3, type: 'lowpass', freq: 500, freqEnd: 80 });
      return;
    case 'whoosh': // gun slide / card fly
      noise({ at: t, dur: 0.35, gain: 0.2, type: 'bandpass', freq: 400, freqEnd: 2200, q: 1.4 });
      return;
    case 'shells': // shells tumbling into the tray
      for (let i = 0; i < 6; i++) {
        noise({ at: t + i * 0.055 + Math.random() * 0.02, dur: 0.05, gain: 0.2, type: 'bandpass', freq: 1400 + Math.random() * 1200, q: 5 });
      }
      tone({ at: t + 0.4, dur: 0.1, gain: 0.2, freq: 180, freqEnd: 80, type: 'triangle' });
      return;
    case 'deal': // soft card flicks
      for (let i = 0; i < 2; i++) {
        noise({ at: t + i * 0.1, dur: 0.05, gain: 0.12, type: 'highpass', freq: 1800 });
      }
      return;
    case 'cancel': // slam + burn hiss
      tone({ at: t, dur: 0.18, gain: 0.6, freq: 110, freqEnd: 40 });
      noise({ at: t + 0.15, dur: 0.6, gain: 0.1, type: 'highpass', freq: 3000 });
      return;
    case 'shield': // metallic clang
      tone({ at: t, dur: 0.3, gain: 0.3, freq: 640, freqEnd: 590, type: 'triangle' });
      tone({ at: t, dur: 0.25, gain: 0.18, freq: 960, freqEnd: 900, type: 'triangle' });
      noise({ at: t, dur: 0.08, gain: 0.25, type: 'bandpass', freq: 4200, q: 6 });
      return;
    case 'win': // dark little sting
      tone({ at: t, dur: 0.5, gain: 0.3, freq: 196, type: 'triangle' });
      tone({ at: t + 0.18, dur: 0.7, gain: 0.3, freq: 261.6, type: 'triangle' });
      tone({ at: t + 0.36, dur: 1.0, gain: 0.26, freq: 392, type: 'triangle' });
      tone({ at: t, dur: 1.2, gain: 0.16, freq: 65, freqEnd: 49 });
      return;
    case 'fuse': // reaction-window hiss
      noise({ at: t, dur: 1.2, gain: 0.05, type: 'highpass', freq: 4000 });
      return;
    case 'ui': // tiny generic tick
      noise({ at: t, dur: 0.03, gain: 0.12, type: 'bandpass', freq: 2600, q: 4 });
      return;
  }
}

/** Fire-and-forget; safe before unlock and while muted. */
export function play(name: SfxName, delaySec = 0): void {
  if (muted) return;
  const c = ensureContext();
  if (!c || c.state !== 'running') return;
  try {
    synth(name, c.currentTime + Math.max(0, delaySec));
  } catch {
    /* never let audio break the game */
  }
}
