import type { EffectCategory, EffectType } from '../types';

export interface EffectCatalogItem {
  type: EffectType;
  label: string;
  subtitle: string;
  category: EffectCategory;
  defaultScale?: number;
  defaultRotation?: number;
  defaultIntensity?: number;
  defaultGravity?: number;
  directional?: boolean;
  timelineColors: string;
}

export const EFFECT_CATEGORIES: Array<{ id: 'all' | EffectCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'anime', label: 'Anime & Powers' },
  { id: 'elemental', label: 'Elemental' },
  { id: 'action', label: 'Action' },
  { id: 'optical', label: 'Optical' },
  { id: 'glitch', label: 'Glitch & Sci-Fi' },
];

export const EFFECT_CATALOG: EffectCatalogItem[] = [
  // Anime & Superpowers
  {
    type: 'laser-eyes',
    label: 'Laser Eyes',
    subtitle: 'Twin crimson heat beams',
    category: 'anime',
    defaultScale: 1.05,
    defaultRotation: 8,
    defaultIntensity: 92,
    defaultGravity: 25,
    directional: true,
    timelineColors: 'bg-red-500/30 border-red-400/65 text-red-100',
  },
  {
    type: 'kamehameha',
    label: 'Kamehameha',
    subtitle: 'Ki orb & plasma wave',
    category: 'anime',
    defaultScale: 1.25,
    defaultRotation: -6,
    defaultIntensity: 95,
    defaultGravity: 20,
    directional: true,
    timelineColors: 'bg-sky-500/35 border-cyan-300/70 text-cyan-50',
  },
  {
    type: 'summoning-rune',
    label: 'Summoning Rune',
    subtitle: 'Rotating magic circle',
    category: 'anime',
    defaultScale: 1.25,
    defaultIntensity: 90,
    timelineColors: 'bg-violet-500/30 border-amber-300/65 text-amber-100',
  },
  {
    type: 'super-aura',
    label: 'Super Aura',
    subtitle: 'Golden ki flame & sparks',
    category: 'anime',
    defaultScale: 1.35,
    defaultIntensity: 92,
    timelineColors: 'bg-amber-400/30 border-yellow-300/70 text-yellow-50',
  },
  {
    type: 'spirit-bomb',
    label: 'Spirit Sphere',
    subtitle: 'Gathering energy orb',
    category: 'anime',
    defaultScale: 1.2,
    defaultIntensity: 92,
    timelineColors: 'bg-blue-500/30 border-sky-300/65 text-sky-100',
  },
  {
    type: 'sakura-storm',
    label: 'Sakura Petals',
    subtitle: 'Anime cherry blossoms',
    category: 'anime',
    defaultScale: 1.4,
    defaultIntensity: 84,
    directional: true,
    timelineColors: 'bg-pink-400/25 border-pink-300/60 text-pink-100',
  },
  {
    type: 'anime-glint',
    label: 'Eye Glint',
    subtitle: 'Sharp protagonist flash',
    category: 'anime',
    defaultScale: 0.85,
    defaultIntensity: 95,
    timelineColors: 'bg-cyan-300/25 border-white/60 text-white',
  },
  {
    type: 'impact-frame',
    label: 'Impact Burst',
    subtitle: 'Anime hit shock spikes',
    category: 'anime',
    defaultScale: 1.3,
    defaultIntensity: 94,
    timelineColors: 'bg-rose-500/30 border-amber-300/65 text-rose-50',
  },

  // Elemental
  {
    type: 'thunder',
    label: 'Thunder',
    subtitle: 'Branching arc bolts',
    category: 'elemental',
    defaultGravity: 25,
    timelineColors: 'bg-purple-500/30 border-purple-400/60 text-purple-100',
  },
  {
    type: 'fire',
    label: 'Fire',
    subtitle: 'Volumetric flame plumes',
    category: 'elemental',
    timelineColors: 'bg-orange-500/30 border-orange-400/60 text-orange-100',
  },
  {
    type: 'water',
    label: 'Water',
    subtitle: 'Swirling splash vortex',
    category: 'elemental',
    timelineColors: 'bg-sky-500/30 border-sky-400/60 text-sky-100',
  },
  {
    type: 'ice',
    label: 'Ice',
    subtitle: 'Crystalline frost shards',
    category: 'elemental',
    timelineColors: 'bg-cyan-400/25 border-cyan-300/60 text-cyan-100',
  },
  {
    type: 'smoke',
    label: 'Smoke',
    subtitle: 'Atmospheric mist plumes',
    category: 'elemental',
    timelineColors: 'bg-slate-400/25 border-slate-300/50 text-slate-100',
  },

  // Action & Impact
  {
    type: 'energy',
    label: 'Energy Aura',
    subtitle: 'Arcane rings & sparks',
    category: 'action',
    timelineColors: 'bg-amber-400/25 border-amber-300/60 text-amber-100',
  },
  {
    type: 'slash',
    label: 'Blade Slash',
    subtitle: 'High-speed sword arc',
    category: 'action',
    defaultRotation: -22,
    directional: true,
    timelineColors: 'bg-yellow-500/30 border-yellow-300/60 text-yellow-100',
  },
  {
    type: 'wind',
    label: 'Wind Gust',
    subtitle: 'Slipstream air streaks',
    category: 'action',
    directional: true,
    timelineColors: 'bg-emerald-400/25 border-emerald-300/55 text-emerald-100',
  },
  {
    type: 'shockwave',
    label: 'Shockwave',
    subtitle: 'Kinetic distortion ring',
    category: 'action',
    defaultScale: 1.25,
    defaultIntensity: 90,
    timelineColors: 'bg-indigo-500/30 border-indigo-400/60 text-indigo-100',
  },

  // Optical & Light (After Effects style)
  {
    type: 'lens-flare',
    label: 'Anamorphic Flare',
    subtitle: 'Cinema streak & ghosts',
    category: 'optical',
    defaultScale: 1.2,
    defaultIntensity: 88,
    directional: true,
    timelineColors: 'bg-sky-400/25 border-sky-300/60 text-sky-100',
  },
  {
    type: 'god-rays',
    label: 'CC Light Rays',
    subtitle: 'Volumetric light shafts',
    category: 'optical',
    defaultScale: 1.35,
    defaultIntensity: 82,
    directional: true,
    timelineColors: 'bg-amber-300/25 border-amber-200/60 text-amber-100',
  },
  {
    type: 'saber-beam',
    label: 'Saber Glow',
    subtitle: 'Turbulent plasma beam',
    category: 'optical',
    defaultScale: 1.15,
    defaultRotation: -18,
    defaultIntensity: 92,
    directional: true,
    timelineColors: 'bg-cyan-500/30 border-cyan-300/65 text-cyan-100',
  },
  {
    type: 'bokeh',
    label: 'Lens Bokeh',
    subtitle: 'Soft aperture light orbs',
    category: 'optical',
    defaultScale: 1.3,
    defaultIntensity: 78,
    timelineColors: 'bg-rose-400/25 border-rose-300/55 text-rose-100',
  },
  {
    type: 'light-leak',
    label: 'Film Light Leak',
    subtitle: '35mm warm film burn',
    category: 'optical',
    defaultScale: 1.45,
    defaultIntensity: 76,
    directional: true,
    timelineColors: 'bg-orange-400/25 border-rose-400/55 text-orange-100',
  },

  // Glitch & Sci-Fi (After Effects style)
  {
    type: 'rgb-glitch',
    label: 'RGB Glitch',
    subtitle: 'Chromatic split & scanlines',
    category: 'glitch',
    defaultScale: 1.25,
    defaultIntensity: 86,
    timelineColors: 'bg-fuchsia-500/30 border-fuchsia-400/60 text-fuchsia-100',
  },
  {
    type: 'cyber-portal',
    label: 'Spark Portal',
    subtitle: 'Molten ring spark vortex',
    category: 'glitch',
    defaultScale: 1.15,
    defaultIntensity: 92,
    timelineColors: 'bg-amber-500/30 border-orange-400/65 text-amber-100',
  },
  {
    type: 'speed-lines',
    label: 'Speed Lines',
    subtitle: 'Radial anime impact lines',
    category: 'glitch',
    defaultScale: 1.5,
    defaultIntensity: 84,
    timelineColors: 'bg-zinc-300/20 border-zinc-200/55 text-zinc-100',
  },
  {
    type: 'rain-sparks',
    label: 'Ember Rain',
    subtitle: 'Diagonal spark particle fall',
    category: 'glitch',
    defaultScale: 1.35,
    defaultIntensity: 86,
    directional: true,
    timelineColors: 'bg-red-500/30 border-amber-400/60 text-amber-100',
  },
];

export function getEffectCatalogItem(type: EffectType): EffectCatalogItem {
  return EFFECT_CATALOG.find((item) => item.type === type) ?? EFFECT_CATALOG[0];
}
