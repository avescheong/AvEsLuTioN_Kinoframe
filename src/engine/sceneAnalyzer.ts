import type {
  AspectRatio,
  AutoStageStyle,
  EffectEmitter,
  MotionSettings,
} from '../types';

export interface ScenePoint {
  x: number; // 0 to 1 normalized in output canvas space
  y: number; // 0 to 1 normalized in output canvas space
  label: string;
}

export interface SceneAnalysis {
  energyPrimary: ScenePoint;
  energySecondary: ScenePoint;
  subjectCenter: ScenePoint;
  eyeAnchor: ScenePoint;
  dominantHue: number; // 0 to 360
  isDarkScene: boolean;
}

export interface AutoStageResult {
  analysis: SceneAnalysis;
  patch: Partial<MotionSettings>;
  summary: string;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h / 6) * 360, s, l };
}

/**
 * Analyzes the actual rendered crop of an image (matching cover-fit in 16:9 or 9:16)
 * using pure client-side Canvas2D pixel salience, luminance energy, saturation, and
 * edge contrast to locate real action hotspots, subject center, and upper-face anchor.
 */
export function analyzeImageScene(
  img: HTMLImageElement,
  aspectRatio: AspectRatio
): SceneAnalysis {
  const gridW = aspectRatio === '16:9' ? 48 : 30;
  const gridH = aspectRatio === '16:9' ? 27 : 52;

  const fallback: SceneAnalysis = {
    energyPrimary: { x: 0.66, y: 0.56, label: 'Energy Core' },
    energySecondary: { x: 0.3, y: 0.48, label: 'Secondary Spark' },
    subjectCenter: { x: 0.46, y: 0.52, label: 'Subject Center' },
    eyeAnchor: { x: 0.42, y: 0.34, label: 'Head / Gaze' },
    dominantHue: 210,
    isDarkScene: true,
  };

  try {
    const canvas = document.createElement('canvas');
    canvas.width = gridW;
    canvas.height = gridH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallback;

    const imgW = img.naturalWidth || img.width;
    const imgH = img.naturalHeight || img.height;
    if (!imgW || !imgH) return fallback;

    const baseScale = Math.max(gridW / imgW, gridH / imgH);
    const drawW = imgW * baseScale;
    const drawH = imgH * baseScale;
    ctx.drawImage(img, (gridW - drawW) / 2, (gridH - drawH) / 2, drawW, drawH);

    const { data } = ctx.getImageData(0, 0, gridW, gridH);
    const lum = new Float32Array(gridW * gridH);
    const sat = new Float32Array(gridW * gridH);
    const energyScore = new Float32Array(gridW * gridH);
    const subjectScore = new Float32Array(gridW * gridH);

    let totalLum = 0;
    let hueSin = 0;
    let hueCos = 0;

    for (let y = 0; y < gridH; y++) {
      for (let x = 0; x < gridW; x++) {
        const idx = y * gridW + x;
        const p = idx * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const { h, s, l } = rgbToHsl(r, g, b);
        lum[idx] = l;
        sat[idx] = s;
        totalLum += l;

        if (s > 0.25 && l > 0.2 && l < 0.92) {
          const weight = s * (0.4 + l);
          const rad = (h * Math.PI) / 180;
          hueSin += Math.sin(rad) * weight;
          hueCos += Math.cos(rad) * weight;
        }
      }
    }

    const avgLum = totalLum / (gridW * gridH);
    const dominantHue = ((Math.atan2(hueSin, hueCos) * 180) / Math.PI + 360) % 360;

    // Edge contrast + luminance + saturation scoring
    for (let y = 1; y < gridH - 1; y++) {
      for (let x = 1; x < gridW - 1; x++) {
        const idx = y * gridW + x;
        const gx = Math.abs(lum[idx + 1] - lum[idx - 1]);
        const gy = Math.abs(lum[idx + gridW] - lum[idx - gridW]);
        const edge = Math.min(1, (gx + gy) * 2.2);

        const nx = x / gridW;
        const ny = y / gridH;
        const borderFade =
          Math.min(nx, 1 - nx) < 0.1 || Math.min(ny, 1 - ny) < 0.1 ? 0.35 : 1;

        // Energy hotspots: bright + vivid chroma + crisp local contrast
        const brightBoost = Math.max(0, lum[idx] - avgLum * 0.85);
        energyScore[idx] = (brightBoost * 1.45 + sat[idx] * 0.72 + edge * 0.45) * borderFade;

        // Subject mass: detail density weighted slightly toward center-band
        const cxDist = Math.hypot((nx - 0.5) * 1.1, (ny - 0.52) * 1.25);
        const centerPrior = Math.max(0.2, 1 - cxDist * 0.85);
        subjectScore[idx] = (edge * 1.15 + sat[idx] * 0.35 + lum[idx] * 0.25) * centerPrior * borderFade;
      }
    }

    // 1. Primary energy hotspot (highest local 3x3 smoothed energy)
    let bestE1 = -1;
    let e1x = 0.66;
    let e1y = 0.56;
    for (let y = 2; y < gridH - 2; y++) {
      for (let x = 2; x < gridW - 2; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            sum += energyScore[(y + dy) * gridW + (x + dx)];
          }
        }
        if (sum > bestE1) {
          bestE1 = sum;
          e1x = (x + 0.5) / gridW;
          e1y = (y + 0.5) / gridH;
        }
      }
    }

    // 2. Secondary hotspot (at least 0.24 normalized distance away from primary)
    let bestE2 = -1;
    let e2x = e1x > 0.5 ? 0.28 : 0.72;
    let e2y = 0.46;
    for (let y = 2; y < gridH - 2; y++) {
      for (let x = 2; x < gridW - 2; x++) {
        const nx = (x + 0.5) / gridW;
        const ny = (y + 0.5) / gridH;
        if (Math.hypot(nx - e1x, ny - e1y) < 0.24) continue;
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            sum += energyScore[(y + dy) * gridW + (x + dx)];
          }
        }
        if (sum > bestE2) {
          bestE2 = sum;
          e2x = nx;
          e2y = ny;
        }
      }
    }

    // 3. Weighted subject center of mass
    let massSum = 0;
    let wx = 0;
    let wy = 0;
    for (let y = 2; y < gridH - 2; y++) {
      for (let x = 2; x < gridW - 2; x++) {
        const w = subjectScore[y * gridW + x];
        massSum += w;
        wx += ((x + 0.5) / gridW) * w;
        wy += ((y + 0.5) / gridH) * w;
      }
    }
    const sx = massSum > 0.01 ? Math.max(0.24, Math.min(0.76, wx / massSum)) : 0.48;
    const sy = massSum > 0.01 ? Math.max(0.28, Math.min(0.74, wy / massSum)) : 0.52;

    // 4. Upper-half eye / head anchor (highest detail density in upper-middle band)
    let bestHead = -1;
    let hx = sx;
    let hy = Math.max(0.24, sy - 0.16);
    const minHy = Math.floor(gridH * 0.18);
    const maxHy = Math.floor(gridH * 0.48);
    const minHx = Math.floor(gridW * 0.2);
    const maxHx = Math.floor(gridW * 0.8);
    for (let y = minHy; y < maxHy; y++) {
      for (let x = minHx; x < maxHx; x++) {
        const nx = (x + 0.5) / gridW;
        const ny = (y + 0.5) / gridH;
        const nearSubjectX = Math.max(0.3, 1 - Math.abs(nx - sx) * 1.4);
        const score = subjectScore[y * gridW + x] * nearSubjectX;
        if (score > bestHead) {
          bestHead = score;
          hx = nx;
          hy = ny;
        }
      }
    }

    return {
      energyPrimary: { x: e1x, y: e1y, label: 'Energy Core' },
      energySecondary: { x: e2x, y: e2y, label: 'Arc Anchor' },
      subjectCenter: { x: sx, y: sy, label: 'Subject Mass' },
      eyeAnchor: { x: hx, y: hy, label: 'Gaze Focus' },
      dominantHue,
      isDarkScene: avgLum < 0.46,
    };
  } catch {
    return fallback;
  }
}

function clampNorm(v: number, min = 0.1, max = 0.9): number {
  return Math.max(min, Math.min(max, v));
}

function angleDeg(from: ScenePoint, to: ScenePoint): number {
  return Math.round((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI);
}

/**
 * Generates a full multi-act choreographed motion scene tailored directly to the
 * uploaded image's detected hotspots and dominant palette.
 */
export function buildAutoStageChoreography(
  img: HTMLImageElement,
  aspectRatio: AspectRatio,
  style: AutoStageStyle
): AutoStageResult {
  const analysis = analyzeImageScene(img, aspectRatio);
  const stamp = Date.now();
  const { energyPrimary, energySecondary, subjectCenter, eyeAnchor, dominantHue } = analysis;

  // Direction from subject toward primary energy hotspot (or outward right/left)
  const outwardAngle =
    Math.hypot(energyPrimary.x - subjectCenter.x, energyPrimary.y - subjectCenter.y) > 0.1
      ? angleDeg(subjectCenter, energyPrimary)
      : energyPrimary.x >= 0.5
        ? -8
        : 172;

  const gazeAngle =
    Math.hypot(energyPrimary.x - eyeAnchor.x, energyPrimary.y - eyeAnchor.y) > 0.12
      ? angleDeg(eyeAnchor, energyPrimary)
      : 6;

  let effects: EffectEmitter[] = [];
  let patch: Partial<MotionSettings> = {};
  let summary = '';

  if (style === 'anime-powerup') {
    const outRad = (outwardAngle * Math.PI) / 180;
    const impactX = clampNorm(energyPrimary.x + Math.cos(outRad) * 0.14);
    const impactY = clampNorm(energyPrimary.y + Math.sin(outRad) * 0.14);
    effects = [
      {
        id: `auto-${stamp}-1`,
        type: 'super-aura',
        label: 'Act 1 · Super Aura',
        x: clampNorm(subjectCenter.x),
        y: clampNorm(subjectCenter.y + 0.04),
        scale: 1.35,
        intensity: 88,
        rotation: 0,
        hueShift: 0,
        particleGravity: 12,
        startPct: 0,
        endPct: 1,
        enabled: true,
      },
      {
        id: `auto-${stamp}-2`,
        type: 'anime-glint',
        label: 'Act 1 · Eye Glint',
        x: clampNorm(eyeAnchor.x),
        y: clampNorm(eyeAnchor.y),
        scale: 0.85,
        intensity: 94,
        rotation: 0,
        hueShift: 0,
        particleGravity: 0,
        startPct: 0.08,
        endPct: 0.45,
        enabled: true,
      },
      {
        id: `auto-${stamp}-3`,
        type: 'kamehameha',
        label: 'Act 2 · Ki Wave',
        x: clampNorm(energyPrimary.x),
        y: clampNorm(energyPrimary.y),
        scale: 1.25,
        intensity: 95,
        rotation: outwardAngle,
        hueShift: 0,
        particleGravity: 0,
        startPct: 0.26,
        endPct: 1,
        enabled: true,
      },
      {
        id: `auto-${stamp}-4`,
        type: 'impact-frame',
        label: 'Act 3 · Impact Hit',
        x: impactX,
        y: impactY,
        scale: 1.3,
        intensity: 90,
        rotation: 0,
        hueShift: 0,
        particleGravity: 0,
        startPct: 0.34,
        endPct: 0.92,
        enabled: true,
      },
    ];
    patch = {
      cameraPreset: 'impact-shake',
      motionEase: 'ease-out',
      motionIntensity: 68,
      colorGrade: 'anime-pop',
      vignette: 44,
      focalX: clampNorm(energyPrimary.x, 0.2, 0.8),
      focalY: clampNorm(energyPrimary.y, 0.2, 0.8),
      beatSyncImpact: true,
      effects,
    };
    summary = 'Staged 3-act Anime Power-Up locked to detected energy & gaze';
  } else if (style === 'boss-clash') {
    const clashHue = dominantHue > 170 && dominantHue < 290 ? 0 : Math.round((dominantHue - 240 + 540) % 360 - 180);
    effects = [
      {
        id: `auto-${stamp}-1`,
        type: 'thunder',
        label: 'Act 1 · Arc Charge',
        x: clampNorm(energySecondary.x),
        y: clampNorm(energySecondary.y),
        scale: 1.05,
        intensity: 88,
        rotation: 0,
        hueShift: 0,
        particleGravity: 45,
        startPct: 0,
        endPct: 1,
        enabled: true,
      },
      {
        id: `auto-${stamp}-2`,
        type: 'laser-eyes',
        label: 'Act 2 · Laser Lock',
        x: clampNorm(eyeAnchor.x),
        y: clampNorm(eyeAnchor.y),
        scale: 1.0,
        intensity: 92,
        rotation: gazeAngle,
        hueShift: 0,
        particleGravity: 25,
        startPct: 0.22,
        endPct: 0.96,
        enabled: true,
      },
      {
        id: `auto-${stamp}-3`,
        type: 'shockwave',
        label: 'Act 2 · Shock Ring',
        x: clampNorm(energyPrimary.x),
        y: clampNorm(energyPrimary.y),
        scale: 1.35,
        intensity: 92,
        rotation: 0,
        hueShift: Math.max(-180, Math.min(180, clashHue)),
        particleGravity: 0,
        startPct: 0.3,
        endPct: 1,
        enabled: true,
      },
      {
        id: `auto-${stamp}-4`,
        type: 'speed-lines',
        label: 'Act 3 · Speed Surge',
        x: clampNorm(energyPrimary.x),
        y: clampNorm(energyPrimary.y),
        scale: 1.55,
        intensity: 74,
        rotation: 0,
        hueShift: 0,
        particleGravity: 20,
        startPct: 0.36,
        endPct: 1,
        enabled: true,
      },
    ];
    patch = {
      cameraPreset: 'push-in',
      motionEase: 'ease-in',
      motionIntensity: 74,
      colorGrade: 'dark-cavern',
      vignette: 50,
      focalX: clampNorm(energyPrimary.x, 0.2, 0.8),
      focalY: clampNorm(energyPrimary.y, 0.2, 0.8),
      beatSyncImpact: true,
      effects,
    };
    summary = 'Staged Boss Clash with gaze-aimed lasers & gravity thunder';
  } else if (style === 'arcane-ritual') {
    effects = [
      {
        id: `auto-${stamp}-1`,
        type: 'summoning-rune',
        label: 'Act 1 · Rune Seal',
        x: clampNorm(energyPrimary.x),
        y: clampNorm(energyPrimary.y),
        scale: 1.3,
        intensity: 92,
        rotation: 0,
        hueShift: 0,
        particleGravity: 15,
        startPct: 0,
        endPct: 1,
        enabled: true,
      },
      {
        id: `auto-${stamp}-2`,
        type: 'spirit-bomb',
        label: 'Act 2 · Spirit Core',
        x: clampNorm(energySecondary.x),
        y: clampNorm(Math.max(0.22, energySecondary.y - 0.1)),
        scale: 1.05,
        intensity: 86,
        rotation: 0,
        hueShift: 0,
        particleGravity: 20,
        startPct: 0.24,
        endPct: 1,
        enabled: true,
      },
      {
        id: `auto-${stamp}-3`,
        type: 'sakura-storm',
        label: 'Act 2 · Petal Drift',
        x: 0.5,
        y: 0.48,
        scale: 1.5,
        intensity: 78,
        rotation: 12,
        hueShift: 0,
        particleGravity: 22,
        startPct: 0.1,
        endPct: 1,
        enabled: true,
      },
    ];
    patch = {
      cameraPreset: 'orbit',
      motionEase: 'ease-in-out',
      motionIntensity: 56,
      colorGrade: 'dark-cavern',
      vignette: 46,
      focalX: clampNorm(energyPrimary.x, 0.2, 0.8),
      focalY: clampNorm(energyPrimary.y, 0.2, 0.8),
      beatSyncImpact: true,
      effects,
    };
    summary = 'Staged Arcane Ritual anchored to energy core & ambient drift';
  } else {
    // cinema-trailer
    effects = [
      {
        id: `auto-${stamp}-1`,
        type: 'god-rays',
        label: 'Act 1 · Light Shafts',
        x: clampNorm(energyPrimary.x),
        y: clampNorm(Math.max(0.18, energyPrimary.y - 0.22)),
        scale: 1.45,
        intensity: 78,
        rotation: 14,
        hueShift: 0,
        particleGravity: 30,
        startPct: 0,
        endPct: 1,
        enabled: true,
      },
      {
        id: `auto-${stamp}-2`,
        type: 'lens-flare',
        label: 'Act 1 · Anamorphic',
        x: clampNorm(energyPrimary.x),
        y: clampNorm(energyPrimary.y),
        scale: 1.25,
        intensity: 88,
        rotation: -6,
        hueShift: 0,
        particleGravity: 15,
        startPct: 0.08,
        endPct: 1,
        enabled: true,
      },
      {
        id: `auto-${stamp}-3`,
        type: 'rain-sparks',
        label: 'Act 2 · Ember Sparks',
        x: 0.5,
        y: 0.5,
        scale: 1.45,
        intensity: 76,
        rotation: 10,
        hueShift: 0,
        particleGravity: 15,
        startPct: 0.22,
        endPct: 1,
        enabled: true,
      },
    ];
    patch = {
      cameraPreset: 'push-in',
      motionEase: 'ease-out',
      motionIntensity: 54,
      colorGrade: analysis.isDarkScene ? 'ember-cinema' : 'frost-steel',
      vignette: 48,
      focalX: clampNorm(subjectCenter.x, 0.2, 0.8),
      focalY: clampNorm(subjectCenter.y, 0.2, 0.8),
      beatSyncImpact: true,
      effects,
    };
    summary = 'Staged Cinema Trailer with anamorphic flare & volumetric rays';
  }

  return { analysis, patch, summary };
}
