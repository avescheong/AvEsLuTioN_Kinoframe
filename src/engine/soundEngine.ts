import type { CubicBezierPoints, EffectEmitter, EffectType, MotionSettings } from '../types';
import { evaluateCubicBezier, resolveMotionBezier } from './easing';

/**
 * Computes the smooth 0..1 envelope of an effect emitter at normalized timeline progress.
 * When a cubic-Bézier curve is supplied, fade-in and fade-out ramps follow its acceleration profile.
 */
export function getEmitterEnvelope(
  emitter: EffectEmitter,
  progress: number,
  bezier?: CubicBezierPoints
): number {
  if (!emitter.enabled || emitter.intensity <= 0) return 0;
  const start = Math.max(0, Math.min(1, emitter.startPct));
  const end = Math.max(start + 0.02, Math.min(1, emitter.endPct));

  if (progress < start || progress > end) return 0;

  const span = end - start;
  const fade = Math.min(0.08, span * 0.22);

  if (progress < start + fade && start > 0) {
    const raw = (progress - start) / fade;
    return bezier ? Math.max(0, Math.min(1, evaluateCubicBezier(raw, bezier))) : raw;
  }
  if (progress > end - fade && end < 1) {
    const raw = (end - progress) / fade;
    return bezier ? Math.max(0, Math.min(1, evaluateCubicBezier(raw, bezier))) : raw;
  }
  return 1;
}

function createNoiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    // Blend white and slightly pink-weighted noise for warmer cinema foley
    lastOut = (lastOut + 0.08 * white) / 1.08;
    data[i] = white * 0.55 + lastOut * 2.2;
  }
  return buffer;
}

interface EmitterAudioVoice {
  type: EffectType;
  gainNode: GainNode;
  pannerNode: StereoPannerNode;
  filterNode: BiquadFilterNode;
  oscNode?: OscillatorNode;
  noiseSource: AudioBufferSourceNode;
  lastPulseBucket: number;
}

/**
 * Real-time procedural Web Audio elemental foley synthesizer.
 * Can output to ctx.destination (live stage preview) OR a MediaStreamAudioDestinationNode (WebM export muxing).
 */
export class ProceduralSoundEngine {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private noiseBuffer: AudioBuffer;
  private voices = new Map<string, EmitterAudioVoice>();
  private disposed = false;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(destination);
    this.noiseBuffer = createNoiseBuffer(ctx, 2.5);
  }

  private createVoice(emitter: EffectEmitter): EmitterAudioVoice {
    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;
    noiseSource.loop = true;

    const filterNode = this.ctx.createBiquadFilter();
    const gainNode = this.ctx.createGain();
    gainNode.gain.value = 0.0001;

    const pannerNode = this.ctx.createStereoPanner();
    pannerNode.pan.value = Math.max(-0.85, Math.min(0.85, (emitter.x - 0.5) * 1.6));

    let oscNode: OscillatorNode | undefined;

    switch (emitter.type) {
      case 'thunder': {
        filterNode.type = 'lowpass';
        filterNode.frequency.value = 260;
        filterNode.Q.value = 1.6;
        break;
      }
      case 'fire': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 460;
        filterNode.Q.value = 0.9;
        break;
      }
      case 'water': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 820;
        filterNode.Q.value = 0.7;
        break;
      }
      case 'ice': {
        filterNode.type = 'highpass';
        filterNode.frequency.value = 2200;
        filterNode.Q.value = 2.5;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'sine';
        oscNode.frequency.value = 1320;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.14;
        oscNode.connect(oscGain);
        oscGain.connect(gainNode);
        oscNode.start();
        break;
      }
      case 'energy': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 320;
        filterNode.Q.value = 2.2;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'triangle';
        oscNode.frequency.value = 112;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.32;
        oscNode.connect(oscGain);
        oscGain.connect(gainNode);
        oscNode.start();
        break;
      }
      case 'slash': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 1800;
        filterNode.Q.value = 3.2;
        break;
      }
      case 'wind': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 540;
        filterNode.Q.value = 3.8;
        break;
      }
      case 'smoke': {
        filterNode.type = 'lowpass';
        filterNode.frequency.value = 180;
        filterNode.Q.value = 0.8;
        break;
      }
      case 'lens-flare':
      case 'god-rays':
      case 'bokeh':
      case 'light-leak': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 1200;
        filterNode.Q.value = 1.8;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'sine';
        oscNode.frequency.value = emitter.type === 'bokeh' ? 528 : 396;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.14;
        oscNode.connect(oscGain);
        oscGain.connect(gainNode);
        oscNode.start();
        break;
      }
      case 'saber-beam': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 340;
        filterNode.Q.value = 2.6;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'sawtooth';
        oscNode.frequency.value = 92;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.22;
        oscNode.connect(oscGain);
        oscGain.connect(filterNode);
        oscNode.start();
        break;
      }
      case 'shockwave': {
        filterNode.type = 'lowpass';
        filterNode.frequency.value = 220;
        filterNode.Q.value = 1.4;
        break;
      }
      case 'rgb-glitch': {
        filterNode.type = 'highpass';
        filterNode.frequency.value = 1800;
        filterNode.Q.value = 3.5;
        break;
      }
      case 'cyber-portal': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 640;
        filterNode.Q.value = 1.4;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'triangle';
        oscNode.frequency.value = 148;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.22;
        oscNode.connect(oscGain);
        oscGain.connect(gainNode);
        oscNode.start();
        break;
      }
      case 'speed-lines': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 920;
        filterNode.Q.value = 2.4;
        break;
      }
      case 'rain-sparks': {
        filterNode.type = 'highpass';
        filterNode.frequency.value = 1400;
        filterNode.Q.value = 1.1;
        break;
      }
      case 'laser-eyes': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 1150;
        filterNode.Q.value = 3.2;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'sawtooth';
        oscNode.frequency.value = 210;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.28;
        oscNode.connect(oscGain);
        oscGain.connect(filterNode);
        oscNode.start();
        break;
      }
      case 'kamehameha': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 540;
        filterNode.Q.value = 1.6;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'sawtooth';
        oscNode.frequency.value = 128;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.34;
        oscNode.connect(oscGain);
        oscGain.connect(filterNode);
        oscNode.start();
        break;
      }
      case 'summoning-rune': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 780;
        filterNode.Q.value = 2.8;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'sine';
        oscNode.frequency.value = 288;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.24;
        oscNode.connect(oscGain);
        oscGain.connect(gainNode);
        oscNode.start();
        break;
      }
      case 'super-aura': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 380;
        filterNode.Q.value = 1.1;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'triangle';
        oscNode.frequency.value = 96;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.26;
        oscNode.connect(oscGain);
        oscGain.connect(gainNode);
        oscNode.start();
        break;
      }
      case 'spirit-bomb': {
        filterNode.type = 'lowpass';
        filterNode.frequency.value = 420;
        filterNode.Q.value = 2.2;
        oscNode = this.ctx.createOscillator();
        oscNode.type = 'sine';
        oscNode.frequency.value = 164;
        const oscGain = this.ctx.createGain();
        oscGain.gain.value = 0.32;
        oscNode.connect(oscGain);
        oscGain.connect(gainNode);
        oscNode.start();
        break;
      }
      case 'sakura-storm': {
        filterNode.type = 'bandpass';
        filterNode.frequency.value = 740;
        filterNode.Q.value = 2.6;
        break;
      }
      case 'anime-glint': {
        filterNode.type = 'highpass';
        filterNode.frequency.value = 2600;
        filterNode.Q.value = 2.0;
        break;
      }
      case 'impact-frame': {
        filterNode.type = 'lowpass';
        filterNode.frequency.value = 260;
        filterNode.Q.value = 1.5;
        break;
      }
    }

    noiseSource.connect(filterNode);
    filterNode.connect(gainNode);
    gainNode.connect(pannerNode);
    pannerNode.connect(this.masterGain);
    noiseSource.start();

    return {
      type: emitter.type,
      gainNode,
      pannerNode,
      filterNode,
      oscNode,
      noiseSource,
      lastPulseBucket: -1,
    };
  }

  private triggerImpulse(type: EffectType, pan: number, level: number) {
    if (this.disposed || level <= 0.02) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = pan;

    if (type === 'thunder') {
      // Sharp electric snap + deep sub crack
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(140, now + 0.35);
      filter.Q.value = 1.2;
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.42 * level, now + 0.012);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      src.connect(filter);
      filter.connect(env);
      env.connect(panner);
      panner.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.45);
    } else if (type === 'slash') {
      // High-speed metallic blade slice whoosh
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(3400, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.24);
      filter.Q.value = 4.5;
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.45 * level, now + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      src.connect(filter);
      filter.connect(env);
      env.connect(panner);
      panner.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.28);
    } else if (type === 'ice') {
      // Crystalline frost chime ping
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const baseFreq = 1650 + Math.random() * 1100;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.22);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.12 * level, now + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(env);
      env.connect(panner);
      panner.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.28);
    } else if (type === 'shockwave') {
      // Deep cinema sub-bass impact drop
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.45);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.45 * level, now + 0.015);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      osc.connect(env);
      env.connect(panner);
      panner.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.54);
    } else if (type === 'rgb-glitch') {
      // Crisp digital data burst
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      const freq = 420 + Math.random() * 1900;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.setValueAtTime(freq * 0.5, now + 0.04);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.14 * level, now + 0.008);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(env);
      env.connect(panner);
      panner.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === 'anime-glint') {
      // Classic anime high metallic "shing!" eye-glint chime
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1960, now);
      osc.frequency.exponentialRampToValueAtTime(3520, now + 0.14);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.18 * level, now + 0.015);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(env);
      env.connect(panner);
      panner.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.36);
    } else if (type === 'impact-frame') {
      // Heavy anime punch impact crack + sub thud
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.32);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.5 * level, now + 0.01);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(env);
      env.connect(panner);
      panner.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.4);
    } else if (type === 'summoning-rune') {
      // Mystical arcane pentatonic chime
      const notes = [523.25, 587.33, 659.25, 783.99, 880];
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[Math.floor(Math.random() * notes.length)], now);
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.11 * level, now + 0.02);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(env);
      env.connect(panner);
      panner.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.5);
    }
  }

  public update(timeSec: number, settings: MotionSettings, isPlaying: boolean) {
    if (this.disposed) return;

    const now = this.ctx.currentTime;
    const masterVol =
      isPlaying && settings.audioEnabled ? (settings.audioVolume / 100) * 0.65 : 0;
    this.masterGain.gain.setTargetAtTime(masterVol, now, 0.04);

    if (!isPlaying || !settings.audioEnabled) return;

    const progress = Math.max(0, Math.min(1, timeSec / Math.max(1, settings.durationSec)));
    const effectsBezier = resolveMotionBezier(
      settings.motionEase ?? 'ease-in-out',
      settings.effectsBezier ?? settings.motionBezier
    );
    const activeIds = new Set<string>();

    for (const emitter of settings.effects) {
      activeIds.add(emitter.id);
      let voice = this.voices.get(emitter.id);
      if (!voice || voice.type !== emitter.type) {
        if (voice) this.stopVoice(voice);
        voice = this.createVoice(emitter);
        this.voices.set(emitter.id, voice);
      }

      const env = getEmitterEnvelope(emitter, progress, effectsBezier);
      const level = env * (emitter.intensity / 100) * Math.min(1.3, 0.7 + emitter.scale * 0.3);
      const pan = Math.max(-0.85, Math.min(0.85, (emitter.x - 0.5) * 1.6));
      voice.pannerNode.pan.setTargetAtTime(pan, now, 0.05);

      let bedGain = 0;
      switch (emitter.type) {
        case 'thunder': {
          bedGain = 0.24 * level;
          voice.filterNode.frequency.setTargetAtTime(
            180 + Math.abs(Math.sin(timeSec * 5.2)) * 220,
            now,
            0.05
          );
          const bucket = Math.floor(timeSec * 1.8);
          if (bucket !== voice.lastPulseBucket && level > 0.15) {
            voice.lastPulseBucket = bucket;
            this.triggerImpulse('thunder', pan, level);
          }
          break;
        }
        case 'fire': {
          bedGain = 0.3 * level;
          voice.filterNode.frequency.setTargetAtTime(
            380 + Math.sin(timeSec * 11.4) * 160 + Math.cos(timeSec * 4.3) * 90,
            now,
            0.04
          );
          break;
        }
        case 'water': {
          bedGain = 0.28 * level;
          voice.filterNode.frequency.setTargetAtTime(
            620 + Math.sin(timeSec * 2.4) * 380,
            now,
            0.08
          );
          break;
        }
        case 'ice': {
          bedGain = 0.14 * level;
          if (voice.oscNode) {
            voice.oscNode.frequency.setTargetAtTime(
              1180 + Math.sin(timeSec * 3.1) * 90,
              now,
              0.08
            );
          }
          const bucket = Math.floor(timeSec * 2.5);
          if (bucket !== voice.lastPulseBucket && level > 0.15) {
            voice.lastPulseBucket = bucket;
            this.triggerImpulse('ice', pan, level);
          }
          break;
        }
        case 'energy': {
          bedGain = 0.22 * level;
          if (voice.oscNode) {
            voice.oscNode.frequency.setTargetAtTime(
              108 + Math.sin(timeSec * 3.8) * 18,
              now,
              0.05
            );
          }
          break;
        }
        case 'slash': {
          bedGain = 0.04 * level;
          const bucket = Math.floor(timeSec * 1.15);
          if (bucket !== voice.lastPulseBucket && level > 0.15) {
            voice.lastPulseBucket = bucket;
            this.triggerImpulse('slash', pan, level);
          }
          break;
        }
        case 'wind': {
          bedGain = 0.28 * level;
          voice.filterNode.frequency.setTargetAtTime(
            380 + (0.5 + 0.5 * Math.sin(timeSec * 1.7)) * 680,
            now,
            0.08
          );
          break;
        }
        case 'smoke': {
          bedGain = 0.16 * level;
          break;
        }
        case 'lens-flare':
        case 'god-rays':
        case 'bokeh':
        case 'light-leak': {
          bedGain = 0.12 * level;
          if (voice.oscNode) {
            voice.oscNode.frequency.setTargetAtTime(
              (emitter.type === 'bokeh' ? 520 : 390) + Math.sin(timeSec * 1.8) * 18,
              now,
              0.1
            );
          }
          break;
        }
        case 'saber-beam': {
          bedGain = 0.26 * level;
          if (voice.oscNode) {
            voice.oscNode.frequency.setTargetAtTime(
              92 + Math.sin(timeSec * 14) * 8,
              now,
              0.04
            );
          }
          voice.filterNode.frequency.setTargetAtTime(
            320 + Math.abs(Math.sin(timeSec * 6.5)) * 280,
            now,
            0.05
          );
          break;
        }
        case 'shockwave': {
          bedGain = 0.08 * level;
          const bucket = Math.floor(timeSec * 0.85);
          if (bucket !== voice.lastPulseBucket && level > 0.15) {
            voice.lastPulseBucket = bucket;
            this.triggerImpulse('shockwave', pan, level);
          }
          break;
        }
        case 'rgb-glitch': {
          bedGain = 0.11 * level;
          const bucket = Math.floor(timeSec * 4.5);
          if (bucket !== voice.lastPulseBucket && level > 0.15) {
            voice.lastPulseBucket = bucket;
            this.triggerImpulse('rgb-glitch', pan, level);
          }
          break;
        }
        case 'cyber-portal': {
          bedGain = 0.26 * level;
          voice.filterNode.frequency.setTargetAtTime(
            580 + Math.sin(timeSec * 9.2) * 240,
            now,
            0.05
          );
          break;
        }
        case 'speed-lines': {
          bedGain = 0.22 * level;
          voice.filterNode.frequency.setTargetAtTime(
            820 + Math.sin(timeSec * 8.4) * 320,
            now,
            0.05
          );
          break;
        }
        case 'rain-sparks': {
          bedGain = 0.22 * level;
          voice.filterNode.frequency.setTargetAtTime(
            1350 + Math.sin(timeSec * 13.1) * 420,
            now,
            0.04
          );
          break;
        }
        case 'laser-eyes': {
          bedGain = 0.28 * level;
          if (voice.oscNode) {
            voice.oscNode.frequency.setTargetAtTime(215 + Math.sin(timeSec * 28) * 18, now, 0.03);
          }
          voice.filterNode.frequency.setTargetAtTime(1100 + Math.sin(timeSec * 19) * 320, now, 0.04);
          break;
        }
        case 'kamehameha': {
          bedGain = 0.34 * level;
          if (voice.oscNode) {
            voice.oscNode.frequency.setTargetAtTime(124 + Math.sin(timeSec * 12) * 16, now, 0.04);
          }
          voice.filterNode.frequency.setTargetAtTime(520 + Math.sin(timeSec * 8.5) * 260, now, 0.05);
          break;
        }
        case 'summoning-rune': {
          bedGain = 0.16 * level;
          if (voice.oscNode) {
            voice.oscNode.frequency.setTargetAtTime(288 + Math.sin(timeSec * 2.4) * 12, now, 0.08);
          }
          const bucket = Math.floor(timeSec * 1.4);
          if (bucket !== voice.lastPulseBucket && level > 0.15) {
            voice.lastPulseBucket = bucket;
            this.triggerImpulse('summoning-rune', pan, level);
          }
          break;
        }
        case 'super-aura': {
          bedGain = 0.3 * level;
          voice.filterNode.frequency.setTargetAtTime(360 + Math.sin(timeSec * 15.2) * 180, now, 0.04);
          const bucket = Math.floor(timeSec * 2.2);
          if (bucket !== voice.lastPulseBucket && level > 0.15) {
            voice.lastPulseBucket = bucket;
            this.triggerImpulse('thunder', pan, level * 0.55);
          }
          break;
        }
        case 'spirit-bomb': {
          bedGain = 0.24 * level;
          if (voice.oscNode) {
            voice.oscNode.frequency.setTargetAtTime(160 + Math.sin(timeSec * 3.1) * 14, now, 0.06);
          }
          break;
        }
        case 'sakura-storm': {
          bedGain = 0.15 * level;
          voice.filterNode.frequency.setTargetAtTime(640 + Math.sin(timeSec * 1.9) * 240, now, 0.08);
          break;
        }
        case 'anime-glint': {
          bedGain = 0.03 * level;
          const bucket = Math.floor(timeSec * 0.95);
          if (bucket !== voice.lastPulseBucket && level > 0.15) {
            voice.lastPulseBucket = bucket;
            this.triggerImpulse('anime-glint', pan, level);
          }
          break;
        }
        case 'impact-frame': {
          bedGain = 0.06 * level;
          const bucket = Math.floor(timeSec * 1.25);
          if (bucket !== voice.lastPulseBucket && level > 0.15) {
            voice.lastPulseBucket = bucket;
            this.triggerImpulse('impact-frame', pan, level);
          }
          break;
        }
      }

      voice.gainNode.gain.setTargetAtTime(Math.max(0.0001, bedGain), now, 0.04);
    }

    // Clean up removed emitter voices
    for (const [id, voice] of this.voices.entries()) {
      if (!activeIds.has(id)) {
        this.stopVoice(voice);
        this.voices.delete(id);
      }
    }
  }

  private stopVoice(voice: EmitterAudioVoice) {
    try {
      voice.noiseSource.stop();
      voice.noiseSource.disconnect();
      voice.oscNode?.stop();
      voice.oscNode?.disconnect();
      voice.filterNode.disconnect();
      voice.gainNode.disconnect();
      voice.pannerNode.disconnect();
    } catch {
      // Ignore already-stopped Web Audio nodes
    }
  }

  public dispose() {
    this.disposed = true;
    for (const voice of this.voices.values()) {
      this.stopVoice(voice);
    }
    this.voices.clear();
    try {
      this.masterGain.disconnect();
    } catch {
      // Ignore
    }
  }
}
