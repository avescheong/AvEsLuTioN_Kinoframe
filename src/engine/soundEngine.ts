import type { EffectEmitter, EffectType, MotionSettings } from '../types';

/**
 * Computes the smooth 0..1 envelope of an effect emitter at normalized timeline progress.
 */
export function getEmitterEnvelope(emitter: EffectEmitter, progress: number): number {
  if (!emitter.enabled || emitter.intensity <= 0) return 0;
  const start = Math.max(0, Math.min(1, emitter.startPct));
  const end = Math.max(start + 0.02, Math.min(1, emitter.endPct));

  if (progress < start || progress > end) return 0;

  const span = end - start;
  const fade = Math.min(0.08, span * 0.22);

  if (progress < start + fade && start > 0) {
    return (progress - start) / fade;
  }
  if (progress > end - fade && end < 1) {
    return (end - progress) / fade;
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
    const activeIds = new Set<string>();

    for (const emitter of settings.effects) {
      activeIds.add(emitter.id);
      let voice = this.voices.get(emitter.id);
      if (!voice || voice.type !== emitter.type) {
        if (voice) this.stopVoice(voice);
        voice = this.createVoice(emitter);
        this.voices.set(emitter.id, voice);
      }

      const env = getEmitterEnvelope(emitter, progress);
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
