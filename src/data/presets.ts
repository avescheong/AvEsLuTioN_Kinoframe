import type { EffectEmitter, MotionPreset, MotionSettings } from '../types';

const STORAGE_KEY = 'kinoframe_custom_presets_v1';

export const BUILT_IN_PRESETS: MotionPreset[] = [
  {
    id: 'builtin-thunder-surge',
    name: 'Thunder Surge',
    builtIn: true,
    createdAt: 1,
    settings: {
      aspectRatio: '16:9',
      durationSec: 6,
      cameraPreset: 'push-in',
      motionEase: 'ease-in-out',
      motionIntensity: 64,
      vignette: 44,
      colorGrade: 'dark-cavern',
      audioEnabled: true,
      audioVolume: 75,
      effects: [
        {
          id: 'p-ts-1',
          type: 'energy',
          label: 'Energy Aura 1',
          x: 0.69,
          y: 0.58,
          scale: 1.15,
          intensity: 88,
          rotation: 0,
          particleGravity: 0,
          startPct: 0,
          endPct: 1,
          enabled: true,
        },
        {
          id: 'p-ts-2',
          type: 'thunder',
          label: 'Thunder 1',
          x: 0.24,
          y: 0.5,
          scale: 0.95,
          intensity: 86,
          rotation: 0,
          particleGravity: 40,
          startPct: 0.12,
          endPct: 0.95,
          enabled: true,
        },
        {
          id: 'p-ts-3',
          type: 'thunder',
          label: 'Thunder 2',
          x: 0.51,
          y: 0.36,
          scale: 0.85,
          intensity: 80,
          rotation: 0,
          particleGravity: 35,
          startPct: 0.28,
          endPct: 1,
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'builtin-inferno-strike',
    name: 'Inferno Strike',
    builtIn: true,
    createdAt: 2,
    settings: {
      aspectRatio: '16:9',
      durationSec: 6,
      cameraPreset: 'impact-shake',
      motionEase: 'ease-out',
      motionIntensity: 72,
      vignette: 52,
      colorGrade: 'ember-cinema',
      audioEnabled: true,
      audioVolume: 80,
      effects: [
        {
          id: 'p-is-1',
          type: 'fire',
          label: 'Fire 1',
          x: 0.5,
          y: 0.68,
          scale: 1.25,
          intensity: 90,
          rotation: 0,
          particleGravity: 25,
          startPct: 0,
          endPct: 1,
          enabled: true,
        },
        {
          id: 'p-is-2',
          type: 'slash',
          label: 'Blade Slash 1',
          x: 0.52,
          y: 0.45,
          scale: 1.2,
          intensity: 92,
          rotation: -24,
          particleGravity: 15,
          startPct: 0.22,
          endPct: 0.85,
          enabled: true,
        },
        {
          id: 'p-is-3',
          type: 'rain-sparks',
          label: 'Ember Rain 1',
          x: 0.5,
          y: 0.48,
          scale: 1.4,
          intensity: 76,
          rotation: 12,
          particleGravity: 10,
          startPct: 0,
          endPct: 1,
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'builtin-anamorphic-cinema',
    name: 'Anamorphic Cinema',
    builtIn: true,
    createdAt: 3,
    settings: {
      aspectRatio: '16:9',
      durationSec: 6,
      cameraPreset: 'push-in',
      motionEase: 'ease-out',
      motionIntensity: 54,
      vignette: 46,
      colorGrade: 'dark-cavern',
      audioEnabled: true,
      audioVolume: 68,
      effects: [
        {
          id: 'p-ac-1',
          type: 'lens-flare',
          label: 'Anamorphic Flare 1',
          x: 0.68,
          y: 0.55,
          scale: 1.25,
          intensity: 88,
          rotation: -6,
          particleGravity: 20,
          startPct: 0,
          endPct: 1,
          enabled: true,
        },
        {
          id: 'p-ac-2',
          type: 'god-rays',
          label: 'CC Light Rays 1',
          x: 0.56,
          y: 0.22,
          scale: 1.4,
          intensity: 74,
          rotation: 12,
          particleGravity: 35,
          startPct: 0,
          endPct: 1,
          enabled: true,
        },
        {
          id: 'p-ac-3',
          type: 'bokeh',
          label: 'Lens Bokeh 1',
          x: 0.48,
          y: 0.52,
          scale: 1.45,
          intensity: 68,
          rotation: 0,
          particleGravity: 15,
          startPct: 0,
          endPct: 1,
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'builtin-cyber-overdrive',
    name: 'Cyber Glitch Overdrive',
    builtIn: true,
    createdAt: 4,
    settings: {
      aspectRatio: '16:9',
      durationSec: 6,
      cameraPreset: 'impact-shake',
      motionEase: 'ease-in',
      motionIntensity: 68,
      vignette: 48,
      colorGrade: 'anime-pop',
      audioEnabled: true,
      audioVolume: 78,
      effects: [
        {
          id: 'p-co-1',
          type: 'rgb-glitch',
          label: 'RGB Glitch 1',
          x: 0.5,
          y: 0.5,
          scale: 1.45,
          intensity: 86,
          rotation: 0,
          particleGravity: 0,
          startPct: 0.08,
          endPct: 0.94,
          enabled: true,
        },
        {
          id: 'p-co-2',
          type: 'shockwave',
          label: 'Shockwave 1',
          x: 0.64,
          y: 0.56,
          scale: 1.3,
          intensity: 90,
          rotation: 0,
          particleGravity: 0,
          startPct: 0.16,
          endPct: 0.92,
          enabled: true,
        },
        {
          id: 'p-co-3',
          type: 'speed-lines',
          label: 'Speed Lines 1',
          x: 0.58,
          y: 0.52,
          scale: 1.6,
          intensity: 72,
          rotation: 0,
          particleGravity: 30,
          startPct: 0,
          endPct: 1,
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'builtin-glacial-burst',
    name: 'Glacial Burst',
    builtIn: true,
    createdAt: 5,
    settings: {
      aspectRatio: '16:9',
      durationSec: 6,
      cameraPreset: 'pull-out',
      motionEase: 'ease-in',
      motionIntensity: 56,
      vignette: 40,
      colorGrade: 'frost-steel',
      audioEnabled: true,
      audioVolume: 72,
      effects: [
        {
          id: 'p-gb-1',
          type: 'ice',
          label: 'Ice 1',
          x: 0.5,
          y: 0.52,
          scale: 1.2,
          intensity: 88,
          rotation: 0,
          particleGravity: 20,
          startPct: 0.05,
          endPct: 1,
          enabled: true,
        },
        {
          id: 'p-gb-2',
          type: 'wind',
          label: 'Wind Gust 1',
          x: 0.5,
          y: 0.48,
          scale: 1.35,
          intensity: 75,
          rotation: -12,
          particleGravity: 30,
          startPct: 0,
          endPct: 1,
          enabled: true,
        },
      ],
    },
  },
  {
    id: 'builtin-portal-surge',
    name: 'Portal Rift',
    builtIn: true,
    createdAt: 6,
    settings: {
      aspectRatio: '16:9',
      durationSec: 6,
      cameraPreset: 'orbit',
      motionEase: 'linear',
      motionIntensity: 60,
      vignette: 44,
      colorGrade: 'ember-cinema',
      audioEnabled: true,
      audioVolume: 76,
      effects: [
        {
          id: 'p-pr-1',
          type: 'cyber-portal',
          label: 'Spark Portal 1',
          x: 0.68,
          y: 0.56,
          scale: 1.2,
          intensity: 92,
          rotation: 0,
          particleGravity: 25,
          startPct: 0,
          endPct: 1,
          enabled: true,
        },
        {
          id: 'p-pr-2',
          type: 'light-leak',
          label: 'Film Light Leak 1',
          x: 0.28,
          y: 0.35,
          scale: 1.5,
          intensity: 64,
          rotation: 18,
          particleGravity: 0,
          startPct: 0.1,
          endPct: 0.95,
          enabled: true,
        },
      ],
    },
  },
];

export function cloneEffectsWithFreshIds(effects: EffectEmitter[]): EffectEmitter[] {
  const stamp = Date.now();
  return effects.map((item, idx) => ({
    ...item,
    id: `fx-${item.type}-${stamp}-${idx}`,
    particleGravity: typeof item.particleGravity === 'number' ? item.particleGravity : 0,
    startPct: typeof item.startPct === 'number' ? item.startPct : 0,
    endPct: typeof item.endPct === 'number' ? item.endPct : 1,
  }));
}

export function extractPresetSettings(
  settings: MotionSettings
): Omit<MotionSettings, 'focalX' | 'focalY'> {
  return {
    aspectRatio: settings.aspectRatio,
    durationSec: settings.durationSec,
    cameraPreset: settings.cameraPreset,
    motionEase: settings.motionEase ?? 'ease-in-out',
    motionIntensity: settings.motionIntensity,
    vignette: settings.vignette,
    colorGrade: settings.colorGrade,
    audioEnabled: settings.audioEnabled,
    audioVolume: settings.audioVolume,
    brandWatermark: settings.brandWatermark ?? false,
    effects: settings.effects.map((e) => ({
      ...e,
      particleGravity: typeof e.particleGravity === 'number' ? e.particleGravity : 0,
    })),
  };
}

export function loadCustomPresets(): MotionPreset[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MotionPreset =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        item.settings &&
        Array.isArray(item.settings.effects)
    );
  } catch {
    return [];
  }
}

export function saveCustomPresets(presets: MotionPreset[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
