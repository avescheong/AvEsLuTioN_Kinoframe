import {
  Aperture,
  Atom,
  ChevronsUp,
  CircleDot,
  Cloud,
  Droplets,
  Eye,
  Flame,
  Flower2,
  Gauge,
  Globe,
  Hexagon,
  Orbit,
  Radio,
  Snowflake,
  Sparkle,
  Sparkles,
  Star,
  Sun,
  SunMedium,
  Swords,
  Tv,
  Wand2,
  Waves,
  Wind,
  Zap,
} from 'lucide-react';
import type { EffectType } from '../types';

export function EffectIcon({ type, className = 'w-3.5 h-3.5 shrink-0' }: { type: EffectType; className?: string }) {
  switch (type) {
    case 'thunder':
      return <Zap className={`${className} text-purple-300`} aria-hidden="true" />;
    case 'fire':
      return <Flame className={`${className} text-orange-300`} aria-hidden="true" />;
    case 'water':
      return <Droplets className={`${className} text-sky-300`} aria-hidden="true" />;
    case 'ice':
      return <Snowflake className={`${className} text-cyan-200`} aria-hidden="true" />;
    case 'energy':
      return <Sparkles className={`${className} text-amber-300`} aria-hidden="true" />;
    case 'slash':
      return <Swords className={`${className} text-amber-200`} aria-hidden="true" />;
    case 'wind':
      return <Wind className={`${className} text-emerald-200`} aria-hidden="true" />;
    case 'smoke':
      return <Cloud className={`${className} text-slate-300`} aria-hidden="true" />;
    case 'lens-flare':
      return <Sun className={`${className} text-sky-200`} aria-hidden="true" />;
    case 'god-rays':
      return <SunMedium className={`${className} text-amber-200`} aria-hidden="true" />;
    case 'saber-beam':
      return <Wand2 className={`${className} text-cyan-300`} aria-hidden="true" />;
    case 'shockwave':
      return <Radio className={`${className} text-indigo-300`} aria-hidden="true" />;
    case 'rgb-glitch':
      return <Tv className={`${className} text-fuchsia-300`} aria-hidden="true" />;
    case 'bokeh':
      return <Aperture className={`${className} text-rose-300`} aria-hidden="true" />;
    case 'light-leak':
      return <CircleDot className={`${className} text-orange-300`} aria-hidden="true" />;
    case 'cyber-portal':
      return <Orbit className={`${className} text-amber-400`} aria-hidden="true" />;
    case 'speed-lines':
      return <Gauge className={`${className} text-zinc-200`} aria-hidden="true" />;
    case 'rain-sparks':
      return <Sparkle className={`${className} text-red-300`} aria-hidden="true" />;
    case 'laser-eyes':
      return <Eye className={`${className} text-red-400`} aria-hidden="true" />;
    case 'kamehameha':
      return <Waves className={`${className} text-cyan-300`} aria-hidden="true" />;
    case 'summoning-rune':
      return <Hexagon className={`${className} text-amber-300`} aria-hidden="true" />;
    case 'super-aura':
      return <ChevronsUp className={`${className} text-yellow-300`} aria-hidden="true" />;
    case 'spirit-bomb':
      return <Globe className={`${className} text-sky-300`} aria-hidden="true" />;
    case 'sakura-storm':
      return <Flower2 className={`${className} text-pink-300`} aria-hidden="true" />;
    case 'anime-glint':
      return <Star className={`${className} text-cyan-100`} aria-hidden="true" />;
    case 'impact-frame':
      return <Atom className={`${className} text-rose-300`} aria-hidden="true" />;
  }
}
