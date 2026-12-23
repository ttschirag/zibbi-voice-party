import { BUILT_IN_TRACKS } from '../constants';
import type { SoundEffectId } from '../types';

let sharedCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let sfxLimiter: DynamicsCompressorNode | null = null;
const ctxStateListeners = new Set<(state: AudioContextState) => void>();

export function onAudioContextStateChange(listener: (state: AudioContextState) => void): () => void {
  ctxStateListeners.add(listener);
  return () => {
    ctxStateListeners.delete(listener);
  };
}

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      sharedCtx = new AudioCtx({ latencyHint: 'interactive' });
    } catch {
      sharedCtx = new AudioCtx();
    }
    sfxLimiter = null;
    const ctxRef = sharedCtx;
    ctxRef.onstatechange = () => {
      for (const listener of ctxStateListeners) {
        try {
          listener(ctxRef.state);
        } catch {
          // Ignore listener failure
        }
      }
    };
  }
  return sharedCtx;
}

export async function resumeAudioContext(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
}

export function isAudioSuspended(): boolean {
  const ctx = getAudioContext();
  return Boolean(ctx && (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted'));
}

function getSfxDestination(ctx: AudioContext): AudioNode {
  if (!sfxLimiter) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 8;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.12;
    comp.connect(ctx.destination);
    sfxLimiter = comp;
  }
  return sfxLimiter;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = ctx.sampleRate * 1.5;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

export function playSoundEffect(effectId: SoundEffectId, volume = 0.75): void {
  if (volume <= 0.005) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.value = Math.max(0.01, Math.min(1, volume)) * 0.78;
  master.connect(getSfxDestination(ctx));

  const noise = getNoiseBuffer(ctx);

  switch (effectId) {
    case 'applause': {
      // Rhythmic layered clap bursts emulating a live lounge crowd
      for (let i = 0; i < 22; i++) {
        const start = now + i * 0.065 + Math.random() * 0.03;
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1100 + Math.random() * 1400;
        filter.Q.value = 1.4;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, start);
        env.gain.linearRampToValueAtTime(0.28 + Math.random() * 0.25, start + 0.008);
        env.gain.exponentialRampToValueAtTime(0.001, start + 0.09 + Math.random() * 0.06);
        src.connect(filter);
        filter.connect(env);
        env.connect(master);
        src.start(start, Math.random() * 0.4, 0.16);
      }
      break;
    }

    case 'laughter': {
      // Bouncing formant "ha-ha-ha" vocal envelope bursts
      const freqs = [520, 480, 450, 420, 390, 370];
      freqs.forEach((f, idx) => {
        const t = now + idx * 0.16;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.76, t + 0.12);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = f * 2.1;
        bp.Q.value = 4.2;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, t);
        env.gain.linearRampToValueAtTime(0.45, t + 0.025);
        env.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        osc.connect(bp);
        bp.connect(env);
        env.connect(master);
        osc.start(t);
        osc.stop(t + 0.15);
      });
      break;
    }

    case 'cheer': {
      // Rising crowd swell + bright fanfare triad
      const crowd = ctx.createBufferSource();
      crowd.buffer = noise;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(700, now);
      bp.frequency.exponentialRampToValueAtTime(1600, now + 0.65);
      bp.frequency.exponentialRampToValueAtTime(900, now + 1.35);
      bp.Q.value = 1.1;
      const cEnv = ctx.createGain();
      cEnv.gain.setValueAtTime(0.001, now);
      cEnv.gain.linearRampToValueAtTime(0.42, now + 0.3);
      cEnv.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      crowd.connect(bp);
      bp.connect(cEnv);
      cEnv.connect(master);
      crowd.start(now, 0, 1.45);

      [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
        const t = now + i * 0.07;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hz, t);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, t);
        env.gain.linearRampToValueAtTime(0.18, t + 0.04);
        env.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
        osc.connect(env);
        env.connect(master);
        osc.start(t);
        osc.stop(t + 0.8);
      });
      break;
    }

    case 'drumroll': {
      // Accelerating snare roll + final cymbal crash
      let t = now;
      for (let i = 0; i < 18; i++) {
        const gap = Math.max(0.032, 0.095 - i * 0.004);
        const src = ctx.createBufferSource();
        src.buffer = noise;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 1200;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, t);
        env.gain.linearRampToValueAtTime(0.18 + i * 0.015, t + 0.006);
        env.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        src.connect(hp);
        hp.connect(env);
        env.connect(master);
        src.start(t, Math.random() * 0.3, 0.07);
        t += gap;
      }
      // Crash cymbal
      const crash = ctx.createBufferSource();
      crash.buffer = noise;
      const chp = ctx.createBiquadFilter();
      chp.type = 'highpass';
      chp.frequency.value = 3200;
      const cenv = ctx.createGain();
      cenv.gain.setValueAtTime(0.55, t);
      cenv.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      crash.connect(chp);
      chp.connect(cenv);
      cenv.connect(master);
      crash.start(t, 0, 0.95);
      break;
    }

    case 'airhorn': {
      // Classic triple-hit party airhorn brass chord
      const blastTimes = [0, 0.22, 0.44];
      const freqs = [349.23, 440, 523.25, 698.46];
      blastTimes.forEach((offset, idx) => {
        const dur = idx === 2 ? 0.55 : 0.16;
        const t = now + offset;
        freqs.forEach((f) => {
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * (1 + (Math.random() - 0.5) * 0.012), t);
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 2400;
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.001, t);
          env.gain.linearRampToValueAtTime(0.16, t + 0.012);
          env.gain.setValueAtTime(0.14, t + dur - 0.03);
          env.gain.exponentialRampToValueAtTime(0.001, t + dur);
          osc.connect(lp);
          lp.connect(env);
          env.connect(master);
          osc.start(t);
          osc.stop(t + dur + 0.02);
        });
      });
      break;
    }

    case 'crickets': {
      // Authentic resonant high-pitched double-chirp crickets
      for (let g = 0; g < 3; g++) {
        const base = now + g * 0.48;
        for (let p = 0; p < 3; p++) {
          const t = base + p * 0.055;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(4250 + (p % 2) * 140, t);
          const env = ctx.createGain();
          env.gain.setValueAtTime(0.001, t);
          env.gain.linearRampToValueAtTime(0.22, t + 0.01);
          env.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
          osc.connect(env);
          env.connect(master);
          osc.start(t);
          osc.stop(t + 0.05);
        }
      }
      break;
    }
  }
}

// --- Built-in looping ambient/karaoke-vibe backing track synthesizer ---
const TRACK_PATTERNS: Record<string, { chords: number[][]; bass: number[]; style: 'lofi' | 'synth' | 'acoustic' | 'bounce' }> = {
  'midnight-lofi': {
    chords: [
      [261.63, 311.13, 392.0, 466.16], // Cm7
      [233.08, 293.66, 349.23, 440.0], // Bbmaj7
      [207.65, 261.63, 311.13, 392.0], // Abmaj7
      [196.0, 233.08, 293.66, 349.23], // Gm7
    ],
    bass: [130.81, 116.54, 103.83, 98.0],
    style: 'lofi',
  },
  'neon-synthwave': {
    chords: [
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [196.0, 246.94, 293.66, 392.0], // G
    ],
    bass: [110.0, 87.31, 130.81, 98.0],
    style: 'synth',
  },
  'velvet-acoustic': {
    chords: [
      [293.66, 369.99, 440.0, 523.25], // D7/maj
      [246.94, 293.66, 369.99, 440.0], // Bm7
      [196.0, 246.94, 293.66, 369.99], // Gmaj7
      [220.0, 277.18, 329.63, 440.0], // A
    ],
    bass: [146.83, 123.47, 98.0, 110.0],
    style: 'acoustic',
  },
  'golden-bounce': {
    chords: [
      [246.94, 293.66, 369.99, 493.88], // Bm
      [196.0, 246.94, 293.66, 392.0], // G
      [293.66, 369.99, 440.0, 587.33], // D
      [220.0, 277.18, 329.63, 440.0], // A
    ],
    bass: [123.47, 98.0, 146.83, 110.0],
    style: 'bounce',
  },
};

function createMusicWorkerTimer(intervalMs: number, onTick: () => void): () => void {
  if (typeof window !== 'undefined' && typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
    try {
      const code = `const id = setInterval(() => postMessage('tick'), ${intervalMs}); self.onmessage = () => clearInterval(id);`;
      const blob = new Blob([code], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      worker.onmessage = () => onTick();
      return () => {
        try {
          worker.postMessage('stop');
          worker.terminate();
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
      };
    } catch {
      // Fallback
    }
  }
  const timer = window.setInterval(onTick, intervalMs);
  return () => window.clearInterval(timer);
}

export class MusicSynthEngine {
  private stopTimer: (() => void) | null = null;
  private gainNode: GainNode | null = null;
  private lpNode: BiquadFilterNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  private currentTrackId: string | null = null;
  private step = 0;
  private nextStepTime = 0;
  private volume = 0.45;
  private ducked = false;
  private playing = false;

  private applyGain(rampSec = 0.08): void {
    if (!this.gainNode) return;
    const duckFactor = this.ducked ? 0.48 : 1.0;
    const target = this.volume * 0.34 * duckFactor;
    this.gainNode.gain.setTargetAtTime(target, this.gainNode.context.currentTime, rampSec);
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.applyGain(0.05);
  }

  setDucking(ducked: boolean): void {
    if (this.ducked === ducked) return;
    this.ducked = ducked;
    this.applyGain(ducked ? 0.07 : 0.42);
  }

  start(trackId: string, elapsedSec = 0): void {
    this.stop();
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      void ctx.resume();
    }
    const track = BUILT_IN_TRACKS.find((t) => t.id === trackId) ?? BUILT_IN_TRACKS[0];
    const pattern = TRACK_PATTERNS[track.id] ?? TRACK_PATTERNS['midnight-lofi'];

    this.currentTrackId = track.id;
    this.playing = true;

    const gain = ctx.createGain();
    gain.gain.value = this.volume * 0.34 * (this.ducked ? 0.48 : 1.0);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = pattern.style === 'lofi' ? 1400 : pattern.style === 'synth' ? 2800 : 2100;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 10;
    limiter.ratio.value = 4;
    limiter.attack.value = 0.006;
    limiter.release.value = 0.16;
    gain.connect(lp);
    lp.connect(limiter);
    limiter.connect(ctx.destination);
    this.gainNode = gain;
    this.lpNode = lp;
    this.limiterNode = limiter;

    const beatSec = 60 / track.bpm;
    const stepSec = beatSec / 2; // eighth-note grid
    this.step = Math.floor(elapsedSec / stepSec);
    this.nextStepTime = ctx.currentTime + 0.04;

    const scheduleStep = (stepNum: number, atTime: number) => {
      if (!this.gainNode) return;
      const bar = Math.floor(stepNum / 8) % pattern.chords.length;
      const beatInBar = stepNum % 8;
      const chord = pattern.chords[bar];
      const bassHz = pattern.bass[bar];

      // Pad chord on beat 0
      if (beatInBar === 0) {
        chord.forEach((hz, idx) => {
          const osc = ctx.createOscillator();
          osc.type = pattern.style === 'synth' ? 'sawtooth' : pattern.style === 'acoustic' ? 'triangle' : 'sine';
          osc.frequency.value = hz;
          const env = ctx.createGain();
          const dur = stepSec * 8;
          env.gain.setValueAtTime(0.001, atTime);
          env.gain.linearRampToValueAtTime(
            pattern.style === 'synth' ? 0.08 : 0.14,
            atTime + (pattern.style === 'acoustic' ? 0.03 : 0.25),
          );
          env.gain.exponentialRampToValueAtTime(0.001, atTime + dur * 0.96);
          osc.connect(env);
          env.connect(this.gainNode!);
          osc.start(atTime + (pattern.style === 'acoustic' ? idx * 0.05 : 0));
          osc.stop(atTime + dur + 0.02);
        });
      }

      // Soft bassline
      if (
        beatInBar === 0 ||
        (pattern.style === 'synth' && beatInBar % 2 === 0) ||
        (pattern.style === 'bounce' && beatInBar === 3)
      ) {
        const bOsc = ctx.createOscillator();
        bOsc.type = pattern.style === 'synth' ? 'square' : 'triangle';
        bOsc.frequency.value = bassHz;
        const bEnv = ctx.createGain();
        bEnv.gain.setValueAtTime(0.24, atTime);
        bEnv.gain.exponentialRampToValueAtTime(0.001, atTime + 0.42);
        bOsc.connect(bEnv);
        bEnv.connect(this.gainNode!);
        bOsc.start(atTime);
        bOsc.stop(atTime + 0.45);
      }

      // Kick on 0 & 4
      if (beatInBar === 0 || beatInBar === 4 || (pattern.style === 'bounce' && beatInBar === 6)) {
        const kick = ctx.createOscillator();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(128, atTime);
        kick.frequency.exponentialRampToValueAtTime(38, atTime + 0.14);
        const kEnv = ctx.createGain();
        kEnv.gain.setValueAtTime(pattern.style === 'acoustic' ? 0.18 : 0.35, atTime);
        kEnv.gain.exponentialRampToValueAtTime(0.001, atTime + 0.18);
        kick.connect(kEnv);
        kEnv.connect(this.gainNode!);
        kick.start(atTime);
        kick.stop(atTime + 0.2);
      }

      // Soft hat on odd eighth notes
      if (beatInBar % 2 === 1 && pattern.style !== 'acoustic') {
        const hat = ctx.createBufferSource();
        hat.buffer = getNoiseBuffer(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 6500;
        const hEnv = ctx.createGain();
        hEnv.gain.setValueAtTime(0.075, atTime);
        hEnv.gain.exponentialRampToValueAtTime(0.001, atTime + 0.055);
        hat.connect(hp);
        hp.connect(hEnv);
        hEnv.connect(this.gainNode!);
        hat.start(atTime, Math.random() * 0.2, 0.06);
      }

      // Arpeggiated sparkle for synth/acoustic
      if ((pattern.style === 'synth' || pattern.style === 'acoustic') && beatInBar % 2 === 0) {
        const arpHz = chord[(beatInBar / 2) % chord.length] * 2;
        const aOsc = ctx.createOscillator();
        aOsc.type = 'triangle';
        aOsc.frequency.value = arpHz;
        const aEnv = ctx.createGain();
        aEnv.gain.setValueAtTime(0.055, atTime);
        aEnv.gain.exponentialRampToValueAtTime(0.001, atTime + 0.24);
        aOsc.connect(aEnv);
        aEnv.connect(this.gainNode!);
        aOsc.start(atTime);
        aOsc.stop(atTime + 0.26);
      }
    };

    const LOOKAHEAD_SEC = 1.6;
    const schedulerTick = () => {
      if (!this.playing || !this.gainNode) return;
      if (ctx.state !== 'running') {
        void ctx.resume();
        return;
      }
      // If background suspended longer than a few bars, resync cleanly to currentTime
      if (this.nextStepTime < ctx.currentTime - 0.5) {
        this.nextStepTime = ctx.currentTime + 0.04;
      }
      while (this.nextStepTime < ctx.currentTime + LOOKAHEAD_SEC) {
        scheduleStep(this.step, this.nextStepTime);
        this.nextStepTime += stepSec;
        this.step += 1;
      }
    };

    schedulerTick();
    this.stopTimer = createMusicWorkerTimer(400, schedulerTick);
  }

  stop(): void {
    this.playing = false;
    this.currentTrackId = null;
    this.stopTimer?.();
    this.stopTimer = null;
    for (const node of [this.gainNode, this.lpNode, this.limiterNode]) {
      if (node) {
        try {
          node.disconnect();
        } catch {
          // Ignore
        }
      }
    }
    this.gainNode = null;
    this.lpNode = null;
    this.limiterNode = null;
  }

  isRunning(trackId?: string): boolean {
    return this.playing && (!trackId || this.currentTrackId === trackId);
  }
}

export async function applySinkId(el: HTMLMediaElement, deviceId: string): Promise<boolean> {
  const sinkable = el as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
  if (typeof sinkable.setSinkId === 'function' && deviceId) {
    try {
      await sinkable.setSinkId(deviceId);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
