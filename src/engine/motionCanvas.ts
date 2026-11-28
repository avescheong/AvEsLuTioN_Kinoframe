import type { AspectRatio, ColorGradePreset, EffectEmitter, MotionEase, MotionSettings } from '../types';
import { getEmitterEnvelope, ProceduralSoundEngine } from './soundEngine';

export function getCanvasDimensions(aspectRatio: AspectRatio): { width: number; height: number } {
  return aspectRatio === '16:9'
    ? { width: 1280, height: 720 }
    : { width: 720, height: 1280 };
}

export function applyMotionEase(rawT: number, ease: MotionEase = 'ease-in-out'): number {
  const t = Math.min(1, Math.max(0, rawT));
  switch (ease) {
    case 'linear':
      return t;
    case 'ease-in':
      return t * t * t;
    case 'ease-out':
      return 1 - Math.pow(1 - t, 3);
    case 'ease-in-out':
    default:
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface CameraTransform {
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
}

export function computeCameraTransform(
  w: number,
  h: number,
  progress: number,
  timeSec: number,
  settings: MotionSettings
): CameraTransform {
  const intensity = settings.motionIntensity / 100;
  const eased = applyMotionEase(progress, settings.motionEase ?? 'ease-in-out');

  let zoom = 1.06 + intensity * 0.08;
  let offsetX = 0;
  let offsetY = 0;
  let rotation = 0;

  const maxZoomBoost = 0.22 * intensity;
  const panSpan = 0.08 * intensity;

  switch (settings.cameraPreset) {
    case 'push-in': {
      zoom = 1.03 + eased * maxZoomBoost;
      offsetX = (0.5 - settings.focalX) * w * eased * 0.18 * intensity;
      offsetY = (0.5 - settings.focalY) * h * eased * 0.18 * intensity;
      break;
    }
    case 'pull-out': {
      zoom = 1.03 + (1 - eased) * maxZoomBoost;
      offsetX = (0.5 - settings.focalX) * w * (1 - eased) * 0.18 * intensity;
      offsetY = (0.5 - settings.focalY) * h * (1 - eased) * 0.18 * intensity;
      break;
    }
    case 'pan-right': {
      zoom = 1.12 + intensity * 0.08;
      offsetX = (0.5 - eased) * w * panSpan * 2.2;
      offsetY = Math.sin(eased * Math.PI) * h * 0.015 * intensity;
      break;
    }
    case 'pan-left': {
      zoom = 1.12 + intensity * 0.08;
      offsetX = (eased - 0.5) * w * panSpan * 2.2;
      offsetY = Math.sin(eased * Math.PI) * h * 0.015 * intensity;
      break;
    }
    case 'orbit': {
      const angle = eased * Math.PI * 2;
      zoom = 1.1 + (0.04 + 0.03 * Math.sin(angle)) * intensity;
      offsetX = Math.sin(angle) * w * 0.035 * intensity;
      offsetY = Math.cos(angle * 2) * h * 0.02 * intensity;
      rotation = Math.sin(angle) * 0.016 * intensity;
      break;
    }
    case 'impact-shake': {
      zoom = 1.08 + eased * maxZoomBoost * 0.9;
      const pulse = Math.pow(Math.abs(Math.sin(timeSec * 2.2)), 4);
      const shakeAmp = (4 + 14 * pulse) * intensity;
      offsetX =
        (0.5 - settings.focalX) * w * eased * 0.14 * intensity +
        Math.sin(timeSec * 47.3) * shakeAmp;
      offsetY =
        (0.5 - settings.focalY) * h * eased * 0.14 * intensity +
        Math.cos(timeSec * 53.7) * shakeAmp * 0.85;
      rotation = Math.sin(timeSec * 31.1) * 0.008 * pulse * intensity;
      break;
    }
  }

  const maxSafeX = Math.max(0, (w * zoom - w) * 0.48);
  const maxSafeY = Math.max(0, (h * zoom - h) * 0.48);

  return {
    zoom,
    offsetX: Math.max(-maxSafeX, Math.min(maxSafeX, offsetX)),
    offsetY: Math.max(-maxSafeY, Math.min(maxSafeY, offsetY)),
    rotation,
  };
}

export function frameToScreenNorm(
  nx: number,
  ny: number,
  w: number,
  h: number,
  cam: CameraTransform
): { x: number; y: number } {
  const dx = (nx - 0.5) * w * cam.zoom;
  const dy = (ny - 0.5) * h * cam.zoom;
  const cos = Math.cos(cam.rotation);
  const sin = Math.sin(cam.rotation);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  return {
    x: (w * 0.5 + cam.offsetX + rx) / w,
    y: (h * 0.5 + cam.offsetY + ry) / h,
  };
}

export function screenToFrameNorm(
  sx: number,
  sy: number,
  w: number,
  h: number,
  cam: CameraTransform
): { x: number; y: number } {
  const px = sx * w - (w * 0.5 + cam.offsetX);
  const py = sy * h - (h * 0.5 + cam.offsetY);
  const cos = Math.cos(-cam.rotation);
  const sin = Math.sin(-cam.rotation);
  const ux = (px * cos - py * sin) / cam.zoom;
  const uy = (px * sin + py * cos) / cam.zoom;
  return {
    x: Math.max(0.03, Math.min(0.97, ux / w + 0.5)),
    y: Math.max(0.03, Math.min(0.97, uy / h + 0.5)),
  };
}

function getColorGradeFilter(grade: ColorGradePreset): string {
  switch (grade) {
    case 'dark-cavern':
      return 'brightness(0.86) contrast(1.16) saturate(1.06)';
    case 'ember-cinema':
      return 'brightness(0.9) contrast(1.14) saturate(1.18) sepia(0.14)';
    case 'frost-steel':
      return 'brightness(0.92) contrast(1.12) saturate(0.84) hue-rotate(-8deg)';
    case 'anime-pop':
      return 'brightness(1.02) contrast(1.18) saturate(1.26)';
    case 'original':
    default:
      return 'none';
  }
}

function drawColorGradeWash(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grade: ColorGradePreset
) {
  if (grade === 'original') return;
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  if (grade === 'dark-cavern') {
    ctx.fillStyle = 'rgba(26, 22, 54, 0.34)';
  } else if (grade === 'ember-cinema') {
    const grad = ctx.createLinearGradient(0, h, w, 0);
    grad.addColorStop(0, 'rgba(234, 88, 12, 0.24)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.26)');
    ctx.fillStyle = grad;
  } else if (grade === 'frost-steel') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
  } else if (grade === 'anime-pop') {
    ctx.fillStyle = 'rgba(250, 204, 21, 0.1)';
  }
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawImageWithCamera(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  cam: CameraTransform,
  alpha = 1,
  filter = 'none'
) {
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (!imgW || !imgH) return;

  const baseScale = Math.max(w / imgW, h / imgH);
  const drawW = imgW * baseScale * cam.zoom;
  const drawH = imgH * baseScale * cam.zoom;

  ctx.save();
  ctx.globalAlpha = alpha;
  if (filter !== 'none') {
    ctx.filter = filter;
  }
  ctx.translate(w / 2 + cam.offsetX, h / 2 + cam.offsetY);
  if (cam.rotation !== 0) {
    ctx.rotate(cam.rotation);
  }
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

// ============================================================================
// ELEMENTAL & ACTION EFFECT RENDERERS
// ============================================================================

function drawLightningSegment(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  displacement: number,
  rand: () => number,
  depth: number,
  lineWidth: number
) {
  if (depth === 0) {
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    return;
  }

  const midX = (x1 + x2) * 0.5 + (rand() - 0.5) * displacement;
  const midY = (y1 + y2) * 0.5 + (rand() - 0.5) * displacement;

  drawLightningSegment(ctx, x1, y1, midX, midY, displacement * 0.55, rand, depth - 1, lineWidth);
  drawLightningSegment(ctx, midX, midY, x2, y2, displacement * 0.55, rand, depth - 1, lineWidth);

  if (depth >= 2 && rand() > 0.6) {
    const branchX = midX + (rand() - 0.5) * displacement * 1.45;
    const branchY = midY + (rand() - 0.5) * displacement * 1.45;
    drawLightningSegment(
      ctx,
      midX,
      midY,
      branchX,
      branchY,
      displacement * 0.45,
      rand,
      depth - 2,
      Math.max(0.8, lineWidth * 0.55)
    );
  }
}

interface FocalPull {
  x: number;
  y: number;
  strength: number; // 0 to 1
}

function pullTowardFocal(
  px: number,
  py: number,
  lifeWeight: number,
  pull: FocalPull
): { x: number; y: number } {
  if (pull.strength <= 0.001) return { x: px, y: py };
  const t = Math.min(0.94, lifeWeight * pull.strength);
  return {
    x: px + (pull.x - px) * t,
    y: py + (pull.y - py) * t,
  };
}

function renderThunderEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  const bucket = Math.floor(timeSec * 14);
  const rand = mulberry32((bucket * 9973 + seed) >>> 0);
  const surge = 0.65 + 0.35 * Math.sin(timeSec * 9.5 + seed);

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const glowR = radius * (1.1 + 0.25 * surge);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, glowR);
  grad.addColorStop(0, `rgba(255, 255, 255, ${0.55 * intensity * surge})`);
  grad.addColorStop(0.28, `rgba(192, 132, 252, ${0.42 * intensity})`);
  grad.addColorStop(0.65, `rgba(124, 58, 237, ${0.16 * intensity})`);
  grad.addColorStop(1, 'rgba(124, 58, 237, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, glowR, 0, Math.PI * 2);
  ctx.fill();

  const boltCount = 3 + (rand() > 0.45 ? 2 : 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < boltCount; i++) {
    const angle = (i / boltCount) * Math.PI * 2 + (rand() - 0.5) * 0.9;
    const len = radius * (0.95 + rand() * 0.85);
    const rawX2 = Math.cos(angle) * len;
    const rawY2 = Math.sin(angle) * len;
    // Pull lightning strike endpoints progressively toward the focal point
    const target = pullTowardFocal(rawX2, rawY2, i === 0 ? 1.0 : 0.72, pull);
    const boltSeed = (bucket * 131 + seed + i * 47) >>> 0;
    const boltDist = Math.hypot(target.x, target.y);
    const disp = Math.max(radius * 0.3, Math.min(radius * 0.55, boltDist * 0.28));

    ctx.strokeStyle = `rgba(168, 85, 247, ${0.65 * intensity})`;
    ctx.shadowColor = 'rgba(192, 132, 252, 0.95)';
    ctx.shadowBlur = 16;
    drawLightningSegment(ctx, 0, 0, target.x, target.y, disp, mulberry32(boltSeed), 4, 4.2);

    ctx.strokeStyle = `rgba(252, 250, 255, ${0.95 * intensity})`;
    ctx.shadowBlur = 5;
    drawLightningSegment(ctx, 0, 0, target.x, target.y, disp, mulberry32(boltSeed), 4, 1.5);
  }

  for (let i = 0; i < 14; i++) {
    const pRand = mulberry32((seed + i * 71) >>> 0);
    const life = (timeSec * (1.2 + pRand() * 1.4) + pRand()) % 1;
    const ang = pRand() * Math.PI * 2;
    const dist = life * radius * (0.6 + pRand() * 0.9);
    const pt = pullTowardFocal(Math.cos(ang) * dist, Math.sin(ang) * dist, life * life * 1.1, pull);
    const alpha = Math.sin(life * Math.PI) * intensity;
    ctx.fillStyle = `rgba(233, 213, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.8 + pRand() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function renderFireEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const flicker = 0.85 + 0.15 * Math.sin(timeSec * 14.3 + seed);
  const heatCenter = pullTowardFocal(0, -radius * 0.15, 0.22, pull);
  const heatGrad = ctx.createRadialGradient(
    heatCenter.x,
    heatCenter.y,
    0,
    heatCenter.x,
    heatCenter.y,
    radius * 1.5
  );
  heatGrad.addColorStop(0, `rgba(255, 215, 110, ${0.42 * intensity * flicker})`);
  heatGrad.addColorStop(0.45, `rgba(249, 115, 22, ${0.28 * intensity})`);
  heatGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = heatGrad;
  ctx.beginPath();
  ctx.arc(heatCenter.x, heatCenter.y, radius * 1.5, 0, Math.PI * 2);
  ctx.fill();

  const plumeCount = 26;
  for (let i = 0; i < plumeCount; i++) {
    const r = mulberry32((seed + i * 97) >>> 0);
    const speed = 0.85 + r() * 0.95;
    const life = (timeSec * speed + r()) % 1;
    const spreadX = (r() - 0.5) * radius * 0.82 * (1 - life * 0.45);
    const sway = Math.sin(timeSec * (5 + r() * 4) + i * 1.3) * radius * 0.14 * life;
    const rawPx = spreadX + sway;
    const rawPy = radius * 0.25 - life * radius * (1.25 + r() * 0.55);
    const pt = pullTowardFocal(rawPx, rawPy, life * life * 0.95, pull);
    const blobR = radius * (0.28 + r() * 0.22) * (1 - life * 0.72);
    const alpha = Math.sin(life * Math.PI) * 0.72 * intensity;

    if (blobR <= 1 || alpha <= 0.02) continue;

    const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, blobR);
    if (life < 0.28) {
      grad.addColorStop(0, `rgba(255, 252, 225, ${alpha})`);
      grad.addColorStop(0.5, `rgba(253, 224, 71, ${alpha * 0.85})`);
      grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    } else if (life < 0.65) {
      grad.addColorStop(0, `rgba(251, 146, 60, ${alpha})`);
      grad.addColorStop(0.55, `rgba(234, 88, 12, ${alpha * 0.75})`);
      grad.addColorStop(1, 'rgba(185, 28, 28, 0)');
    } else {
      grad.addColorStop(0, `rgba(239, 68, 68, ${alpha * 0.7})`);
      grad.addColorStop(1, 'rgba(127, 29, 29, 0)');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, blobR * 0.78, blobR * 1.32, sway * 0.008, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 24; i++) {
    const r = mulberry32((seed + 500 + i * 53) >>> 0);
    const life = (timeSec * (0.7 + r() * 0.9) + r()) % 1;
    const rawPx = (r() - 0.5) * radius * 1.3 + Math.sin(timeSec * 3.5 + i) * radius * 0.16;
    const rawPy = radius * 0.2 - life * radius * 1.9;
    const pt = pullTowardFocal(rawPx, rawPy, life * life * 1.05, pull);
    const alpha = Math.sin(life * Math.PI) * 0.95 * intensity;
    const size = 1.5 + r() * 2.8;

    ctx.fillStyle = `rgba(255, 232, 130, ${alpha})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function renderWaterEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const poolGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.25);
  poolGrad.addColorStop(0, `rgba(186, 230, 253, ${0.32 * intensity})`);
  poolGrad.addColorStop(0.5, `rgba(14, 165, 233, ${0.24 * intensity})`);
  poolGrad.addColorStop(1, 'rgba(3, 105, 161, 0)');
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.25, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineCap = 'round';
  for (let w = 0; w < 4; w++) {
    const baseAngle = timeSec * (2.1 + w * 0.35) + (w * Math.PI) / 2 + seed;
    const arcRadius = radius * (0.36 + w * 0.18);
    ctx.beginPath();
    for (let step = 0; step <= 24; step++) {
      const frac = step / 24;
      const a = baseAngle + frac * Math.PI * 1.15;
      const wobble = Math.sin(frac * Math.PI * 3 + timeSec * 5 + w) * radius * 0.06;
      const rNow = arcRadius * (0.65 + 0.55 * frac) + wobble;
      const pt = pullTowardFocal(Math.cos(a) * rNow, Math.sin(a) * rNow * 0.82, frac * 0.7, pull);
      if (step === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.strokeStyle =
      w % 2 === 0
        ? `rgba(56, 189, 248, ${0.58 * intensity})`
        : `rgba(224, 242, 254, ${0.52 * intensity})`;
    ctx.lineWidth = (5.5 - w * 0.8) * (0.7 + 0.3 * intensity);
    ctx.stroke();
  }

  for (let i = 0; i < 3; i++) {
    const phase = (timeSec * 0.75 + i / 3) % 1;
    const rr = radius * (0.15 + phase * 1.15);
    const center = pullTowardFocal(0, 0, phase * 0.45, pull);
    const alpha = Math.sin(phase * Math.PI) * 0.42 * intensity;
    ctx.beginPath();
    ctx.ellipse(center.x, center.y, rr, rr * 0.72, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(125, 211, 252, ${alpha})`;
    ctx.lineWidth = 2.4 * (1 - phase * 0.5);
    ctx.stroke();
  }

  for (let i = 0; i < 30; i++) {
    const r = mulberry32((seed + 900 + i * 41) >>> 0);
    const life = (timeSec * (0.95 + r() * 0.85) + r()) % 1;
    const angle = r() * Math.PI * 2;
    const speed = radius * (0.7 + r() * 0.9);
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed - radius * 0.45;
    const rawPx = vx * life;
    const rawPy = vy * life + 0.5 * radius * 1.55 * life * life;
    const pt = pullTowardFocal(rawPx, rawPy, life * life * 1.05, pull);
    const alpha = Math.sin(life * Math.PI) * 0.9 * intensity;
    const dropR = 1.8 + r() * 3.4;

    ctx.fillStyle = r() > 0.45 ? `rgba(186, 230, 253, ${alpha})` : `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, dropR * 0.85, dropR * 1.35, angle, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function renderIceEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const pulse = 0.85 + 0.15 * Math.sin(timeSec * 2.8 + seed);
  const mistGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.35);
  mistGrad.addColorStop(0, `rgba(240, 253, 255, ${0.42 * intensity * pulse})`);
  mistGrad.addColorStop(0.42, `rgba(103, 232, 249, ${0.26 * intensity})`);
  mistGrad.addColorStop(0.75, `rgba(56, 189, 248, ${0.12 * intensity})`);
  mistGrad.addColorStop(1, 'rgba(14, 116, 144, 0)');
  ctx.fillStyle = mistGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.35, 0, Math.PI * 2);
  ctx.fill();

  const shardCount = 8;
  const focalDist = Math.hypot(pull.x, pull.y);
  const focalAngle = Math.atan2(pull.y, pull.x);

  for (let i = 0; i < shardCount; i++) {
    const r = mulberry32((seed + 1400 + i * 67) >>> 0);
    const baseAngle =
      (i / shardCount) * Math.PI * 2 + (r() - 0.5) * 0.28 + Math.sin(timeSec * 0.8) * 0.04;
    let angle = baseAngle;
    if (pull.strength > 0.01 && focalDist > 12) {
      // Shortest-angle blend toward focal point
      const diff = Math.atan2(Math.sin(focalAngle - baseAngle), Math.cos(focalAngle - baseAngle));
      angle = baseAngle + diff * pull.strength * 0.65;
    }
    const grow = 0.72 + 0.28 * Math.sin(timeSec * 2.4 + i * 1.1);
    const len = radius * (0.65 + r() * 0.6) * grow;
    const width = radius * (0.09 + r() * 0.07);

    ctx.save();
    ctx.rotate(angle);

    const shardGrad = ctx.createLinearGradient(0, 0, len, 0);
    shardGrad.addColorStop(0, `rgba(255, 255, 255, ${0.85 * intensity})`);
    shardGrad.addColorStop(0.5, `rgba(165, 243, 252, ${0.65 * intensity})`);
    shardGrad.addColorStop(1, `rgba(56, 189, 248, ${0.15 * intensity})`);

    ctx.fillStyle = shardGrad;
    ctx.beginPath();
    ctx.moveTo(radius * 0.08, 0);
    ctx.lineTo(len * 0.35, -width);
    ctx.lineTo(len, 0);
    ctx.lineTo(len * 0.35, width);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(240, 253, 255, ${0.75 * intensity})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i < 24; i++) {
    const r = mulberry32((seed + 2000 + i * 29) >>> 0);
    const life = (r() + timeSec * 0.35) % 1;
    const angle = r() * Math.PI * 2 + timeSec * (0.2 + r() * 0.35);
    const dist = radius * (0.2 + life * 1.05);
    const pt = pullTowardFocal(Math.cos(angle) * dist, Math.sin(angle) * dist, life * life * 1.05, pull);
    const sparkle = Math.pow(0.5 + 0.5 * Math.sin(timeSec * (5 + r() * 5) + i), 2);
    const size = (2.5 + r() * 4.5) * sparkle;
    const alpha = sparkle * 0.95 * intensity;

    if (size < 0.6) continue;

    ctx.strokeStyle = `rgba(224, 247, 255, ${alpha})`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(pt.x - size, pt.y);
    ctx.lineTo(pt.x + size, pt.y);
    ctx.moveTo(pt.x, pt.y - size);
    ctx.lineTo(pt.x, pt.y + size);
    ctx.stroke();
  }

  ctx.restore();
}

function renderEnergyEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.8 + seed);
  const auraR = radius * (1.05 + 0.25 * pulse);

  const aura = ctx.createRadialGradient(0, 0, 0, 0, 0, auraR);
  aura.addColorStop(0, `rgba(255, 246, 190, ${(0.42 + 0.18 * pulse) * intensity})`);
  aura.addColorStop(0.42, `rgba(56, 224, 212, ${(0.28 + 0.1 * pulse) * intensity})`);
  aura.addColorStop(1, 'rgba(56, 224, 212, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const rot = timeSec * (1.8 + i * 0.7) * (i % 2 === 0 ? 1 : -1) + i * 2.1;
    const rNow = radius * (0.38 + i * 0.22);
    const center = pullTowardFocal(0, 0, 0.12 * (i + 1), pull);
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, rNow, rNow * 0.58, 0, 0, Math.PI * 1.45);
    ctx.strokeStyle =
      i % 2 === 0
        ? `rgba(253, 224, 71, ${0.72 * intensity})`
        : `rgba(103, 232, 249, ${0.68 * intensity})`;
    ctx.lineWidth = 3.2 - i * 0.5;
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i < 2; i++) {
    const phase = (timeSec * 0.65 + i * 0.5) % 1;
    const rr = radius * (0.2 + phase * 1.1);
    const center = pullTowardFocal(0, 0, phase * 0.55, pull);
    const alpha = Math.sin(phase * Math.PI) * 0.4 * intensity;
    ctx.beginPath();
    ctx.arc(center.x, center.y, rr, 0, Math.PI * 2);
    ctx.strokeStyle =
      i === 0 ? `rgba(253, 224, 71, ${alpha})` : `rgba(103, 232, 249, ${alpha})`;
    ctx.lineWidth = 2.4 * (1 - phase * 0.5);
    ctx.stroke();
  }

  for (let i = 0; i < 20; i++) {
    const r = mulberry32((seed + 2500 + i * 37) >>> 0);
    const life = (timeSec * (0.7 + r() * 0.6) + r()) % 1;
    const ang = r() * Math.PI * 2 + timeSec * 1.8;
    const dist = radius * (0.2 + life * 0.95);
    const pt = pullTowardFocal(Math.cos(ang) * dist, Math.sin(ang) * dist, life * life * 1.1, pull);
    const alpha = Math.sin(life * Math.PI) * 0.9 * intensity;
    ctx.fillStyle =
      i % 2 === 0 ? `rgba(255, 226, 110, ${alpha})` : `rgba(125, 242, 248, ${alpha})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.8 + r() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function renderSlashEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const cycle = (timeSec * 1.15 + (seed % 100) / 100) % 1;
  const flash =
    cycle < 0.25 ? Math.sin((cycle / 0.25) * Math.PI) : Math.max(0, 1 - (cycle - 0.25) * 2.1);

  if (flash > 0.02) {
    const sweep = Math.min(1, cycle * 3.5);
    const startA = -Math.PI * 0.72;
    const endA = startA + sweep * Math.PI * 1.15;

    ctx.save();
    ctx.scale(1.4, 0.52);

    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.95, startA, endA);
    ctx.strokeStyle = `rgba(251, 191, 36, ${0.55 * flash * intensity})`;
    ctx.shadowColor = 'rgba(251, 146, 60, 0.95)';
    ctx.shadowBlur = 22;
    ctx.lineWidth = 14 * flash;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.95, startA, endA);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.95 * flash * intensity})`;
    ctx.shadowBlur = 8;
    ctx.lineWidth = 4.5 * flash;
    ctx.stroke();
    ctx.restore();

    const starSize = radius * 0.75 * flash;
    const starGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, starSize * 0.5);
    starGrad.addColorStop(0, `rgba(255, 255, 255, ${0.85 * flash * intensity})`);
    starGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = starGrad;
    ctx.beginPath();
    ctx.arc(0, 0, starSize * 0.5, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 16; i++) {
      const r = mulberry32((seed + 3100 + i * 59) >>> 0);
      const dist = radius * (0.2 + cycle * (1.2 + r() * 0.9));
      const ang = (r() - 0.5) * 1.1;
      const head = pullTowardFocal(Math.cos(ang) * dist, Math.sin(ang) * dist * 0.55, cycle * 0.95, pull);
      const tail = pullTowardFocal(
        Math.cos(ang) * Math.max(0, dist - 18),
        Math.sin(ang) * Math.max(0, dist - 18) * 0.55,
        Math.max(0, cycle - 0.08) * 0.95,
        pull
      );
      ctx.strokeStyle = `rgba(255, 235, 160, ${flash * 0.85 * intensity})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(head.x, head.y);
      ctx.lineTo(tail.x, tail.y);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function renderWindEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';

  for (let i = 0; i < 6; i++) {
    const r = mulberry32((seed + 3700 + i * 83) >>> 0);
    const life = (timeSec * (0.9 + r() * 0.65) + r()) % 1;
    const yBase = (r() - 0.5) * radius * 1.15;
    const xShift = (life - 0.5) * radius * 2.2;
    const alpha = Math.sin(life * Math.PI) * 0.55 * intensity;

    ctx.beginPath();
    for (let s = 0; s <= 18; s++) {
      const frac = s / 18;
      const rawPx = xShift + (frac - 0.5) * radius * 1.35;
      const rawPy = yBase + Math.sin(frac * Math.PI * 2.2 + timeSec * 6 + i) * radius * 0.14;
      const pt = pullTowardFocal(rawPx, rawPy, Math.min(1, life * 0.6 + frac * 0.45), pull);
      if (s === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }

    ctx.strokeStyle =
      i % 2 === 0
        ? `rgba(226, 232, 240, ${alpha})`
        : `rgba(167, 243, 208, ${alpha * 0.85})`;
    ctx.lineWidth = 2.2 + r() * 2.4;
    ctx.stroke();
  }

  for (let i = 0; i < 18; i++) {
    const r = mulberry32((seed + 4100 + i * 43) >>> 0);
    const life = (timeSec * (1.3 + r() * 0.8) + r()) % 1;
    const rawPx = (life - 0.5) * radius * 2.6;
    const rawPy = (r() - 0.5) * radius * 1.35 + Math.sin(life * 7 + i) * 14;
    const head = pullTowardFocal(rawPx, rawPy, life * life * 1.0, pull);
    const tail = pullTowardFocal(rawPx - 22 - r() * 18, rawPy, Math.max(0, life - 0.08) ** 2, pull);
    const alpha = Math.sin(life * Math.PI) * 0.72 * intensity;
    ctx.strokeStyle = `rgba(241, 245, 249, ${alpha})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(head.x, head.y);
    ctx.lineTo(tail.x, tail.y);
    ctx.stroke();
  }

  ctx.restore();
}

function renderSmokeEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();

  for (let i = 0; i < 16; i++) {
    const r = mulberry32((seed + 4700 + i * 79) >>> 0);
    const life = (timeSec * (0.28 + r() * 0.25) + r()) % 1;
    const driftAngle = -Math.PI * 0.5 + (r() - 0.5) * 1.1;
    const dist = life * radius * (0.9 + r() * 0.75);
    const rawPx = Math.cos(driftAngle) * dist + Math.sin(timeSec * 1.4 + i) * radius * 0.14;
    const rawPy = Math.sin(driftAngle) * dist;
    const pt = pullTowardFocal(rawPx, rawPy, life * life * 0.95, pull);
    const puffR = radius * (0.25 + life * 0.52);
    const alpha = Math.sin(life * Math.PI) * 0.34 * intensity;

    const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, puffR);
    grad.addColorStop(0, `rgba(203, 213, 225, ${alpha})`);
    grad.addColorStop(0.55, `rgba(100, 116, 139, ${alpha * 0.55})`);
    grad.addColorStop(1, 'rgba(30, 41, 59, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, puffR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawRegularPolygon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  sides: number,
  rot = 0
) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// AE-Style: Anamorphic Optical Lens Flare
function renderLensFlareEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const shimmer = 0.86 + 0.14 * Math.sin(timeSec * 3.4 + seed);

  // Soft wide optical halo
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.45);
  halo.addColorStop(0, `rgba(255, 255, 255, ${0.85 * intensity * shimmer})`);
  halo.addColorStop(0.18, `rgba(186, 230, 253, ${0.48 * intensity})`);
  halo.addColorStop(0.5, `rgba(56, 189, 248, ${0.18 * intensity})`);
  halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Horizontal anamorphic streak (signature cinema flare)
  const streakW = radius * (3.1 + 0.35 * Math.sin(timeSec * 2.1 + seed));
  const streakH = Math.max(4, radius * 0.085);
  const streakGrad = ctx.createLinearGradient(-streakW, 0, streakW, 0);
  streakGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
  streakGrad.addColorStop(0.28, `rgba(56, 189, 248, ${0.38 * intensity})`);
  streakGrad.addColorStop(0.5, `rgba(240, 249, 255, ${0.95 * intensity * shimmer})`);
  streakGrad.addColorStop(0.72, `rgba(56, 189, 248, ${0.38 * intensity})`);
  streakGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = streakGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, streakW, streakH, 0, 0, Math.PI * 2);
  ctx.fill();

  // Thin crisp white core line inside streak
  ctx.fillStyle = `rgba(255, 255, 255, ${0.75 * intensity * shimmer})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, streakW * 0.62, Math.max(1.5, streakH * 0.28), 0, 0, Math.PI * 2);
  ctx.fill();

  // 6-point rotating starburst spikes
  const spikeRot = timeSec * 0.16 + (seed % 10);
  for (let i = 0; i < 6; i++) {
    const a = spikeRot + (i / 6) * Math.PI;
    const len = radius * (0.7 + (i % 2) * 0.38) * shimmer;
    ctx.save();
    ctx.rotate(a);
    const sGrad = ctx.createLinearGradient(-len, 0, len, 0);
    sGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sGrad.addColorStop(0.5, `rgba(255, 252, 240, ${0.55 * intensity})`);
    sGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = sGrad;
    ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.3;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(len, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Optical aperture ghosts along the flare axis (or pulled toward focal point)
  const defaultAxisX = -radius * 1.75;
  const defaultAxisY = radius * 0.65;
  const axisX =
    pull.strength > 0.02
      ? defaultAxisX + (pull.x - defaultAxisX) * pull.strength
      : defaultAxisX;
  const axisY =
    pull.strength > 0.02
      ? defaultAxisY + (pull.y - defaultAxisY) * pull.strength
      : defaultAxisY;

  const ghosts = [
    { t: 0.32, r: 0.18, color: 'rgba(56, 189, 248,', hex: true },
    { t: 0.56, r: 0.28, color: 'rgba(168, 85, 247,', hex: true },
    { t: 0.78, r: 0.14, color: 'rgba(251, 191, 36,', hex: false },
    { t: 1.04, r: 0.36, color: 'rgba(34, 211, 238,', hex: true },
    { t: -0.45, r: 0.22, color: 'rgba(251, 113, 133,', hex: true },
  ];

  for (let i = 0; i < ghosts.length; i++) {
    const g = ghosts[i];
    const gx = axisX * g.t + Math.sin(timeSec * 1.4 + i) * 4;
    const gy = axisY * g.t + Math.cos(timeSec * 1.1 + i) * 4;
    const gr = radius * g.r;
    const alpha = (0.24 + 0.08 * Math.sin(timeSec * 2 + i)) * intensity;
    ctx.fillStyle = `${g.color} ${alpha})`;
    ctx.strokeStyle = `${g.color} ${alpha * 1.45})`;
    ctx.lineWidth = 1.4;
    if (g.hex) {
      drawRegularPolygon(ctx, gx, gy, gr, 6, Math.PI / 6);
    } else {
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

// AE-Style: CC Light Rays / Volumetric God Rays
function renderGodRaysEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const coreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 0.9);
  coreGrad.addColorStop(0, `rgba(255, 250, 230, ${0.65 * intensity})`);
  coreGrad.addColorStop(0.4, `rgba(253, 224, 71, ${0.22 * intensity})`);
  coreGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.9, 0, Math.PI * 2);
  ctx.fill();

  const rayCount = 14;
  const focalDist = Math.hypot(pull.x, pull.y);
  const focalAngle = Math.atan2(pull.y, pull.x);

  for (let i = 0; i < rayCount; i++) {
    const r = mulberry32((seed + 5200 + i * 61) >>> 0);
    const baseAngle = (i / rayCount) * Math.PI * 2 + timeSec * (0.06 + r() * 0.05) * (i % 2 === 0 ? 1 : -1);
    let angle = baseAngle;
    if (pull.strength > 0.01 && focalDist > 12) {
      const diff = Math.atan2(Math.sin(focalAngle - baseAngle), Math.cos(focalAngle - baseAngle));
      angle = baseAngle + diff * pull.strength * 0.72;
    }

    const shimmer = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * (1.4 + r() * 1.8) + i * 2.1), 1.5);
    const rayLen = radius * (1.6 + r() * 1.55);
    const spread = 0.055 + r() * 0.08;

    ctx.save();
    ctx.rotate(angle);
    const grad = ctx.createLinearGradient(0, 0, rayLen, 0);
    grad.addColorStop(0, `rgba(255, 250, 224, ${0.34 * shimmer * intensity})`);
    grad.addColorStop(0.5, `rgba(254, 240, 138, ${0.14 * shimmer * intensity})`);
    grad.addColorStop(1, 'rgba(254, 240, 138, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.03);
    ctx.lineTo(rayLen, -Math.sin(spread) * rayLen);
    ctx.lineTo(rayLen, Math.sin(spread) * rayLen);
    ctx.lineTo(0, radius * 0.03);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Illuminated dust motes floating inside light shafts
  for (let i = 0; i < 20; i++) {
    const r = mulberry32((seed + 5600 + i * 37) >>> 0);
    const life = (timeSec * (0.22 + r() * 0.24) + r()) % 1;
    const ang = r() * Math.PI * 2;
    const dist = radius * (0.25 + life * 1.45);
    const pt = pullTowardFocal(
      Math.cos(ang) * dist + Math.sin(timeSec * 1.8 + i) * 12,
      Math.sin(ang) * dist + Math.cos(timeSec * 1.5 + i) * 12,
      life * 0.85,
      pull
    );
    const alpha = Math.sin(life * Math.PI) * 0.72 * intensity;
    ctx.fillStyle = `rgba(255, 251, 235, ${alpha})`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 1.4 + r() * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// AE-Style: Video Copilot Saber Glow (Turbulent Plasma Energy Beam)
function renderSaberBeamEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const halfLen = radius * 1.55;
  const startPt = { x: -halfLen, y: 0 };
  const endPt = pullTowardFocal(halfLen, 0, 0.82, pull);
  const dx = endPt.x - startPt.x;
  const dy = endPt.y - startPt.y;
  const beamLen = Math.max(20, Math.hypot(dx, dy));
  const beamAngle = Math.atan2(dy, dx);
  const midX = (startPt.x + endPt.x) * 0.5;
  const midY = (startPt.y + endPt.y) * 0.5;
  const flicker = 0.86 + 0.14 * Math.sin(timeSec * 31.7 + seed);

  ctx.save();
  ctx.translate(midX, midY);
  ctx.rotate(beamAngle);

  // Outer wide plasma bloom
  const bloom = ctx.createLinearGradient(0, -radius * 0.42, 0, radius * 0.42);
  bloom.addColorStop(0, 'rgba(6, 182, 212, 0)');
  bloom.addColorStop(0.5, `rgba(34, 211, 238, ${0.42 * intensity * flicker})`);
  bloom.addColorStop(1, 'rgba(6, 182, 212, 0)');
  ctx.fillStyle = bloom;
  ctx.beginPath();
  ctx.ellipse(0, 0, beamLen * 0.56, radius * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Turbulent plasma flame wisps clinging to the saber edge
  const segments = 24;
  for (let layer = 0; layer < 3; layer++) {
    ctx.beginPath();
    for (let s = 0; s <= segments; s++) {
      const frac = s / segments;
      const bx = (frac - 0.5) * beamLen;
      const taper = Math.sin(frac * Math.PI);
      const wave =
        Math.sin(frac * 14 - timeSec * (11 + layer * 4) + seed + layer * 2.1) *
        radius *
        (0.08 + layer * 0.035) *
        taper;
      const wave2 = Math.cos(frac * 23 + timeSec * 16 + layer) * radius * 0.03 * taper;
      const by = wave + wave2;
      if (s === 0) ctx.moveTo(bx, by);
      else ctx.lineTo(bx, by);
    }
    ctx.strokeStyle =
      layer === 0
        ? `rgba(14, 165, 233, ${0.65 * intensity})`
        : layer === 1
          ? `rgba(103, 232, 249, ${0.78 * intensity})`
          : `rgba(224, 242, 254, ${0.58 * intensity})`;
    ctx.shadowColor = 'rgba(34, 211, 238, 0.95)';
    ctx.shadowBlur = 18 - layer * 4;
    ctx.lineWidth = (11 - layer * 3) * (0.75 + 0.25 * intensity);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Molten white core blade
  ctx.shadowColor = 'rgba(186, 230, 253, 0.95)';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.98 * intensity * flicker})`;
  ctx.lineWidth = Math.max(2.5, radius * 0.045);
  ctx.beginPath();
  ctx.moveTo(-beamLen * 0.48, 0);
  ctx.lineTo(beamLen * 0.48, 0);
  ctx.stroke();

  // Hot sputtering plasma sparks along the beam
  for (let i = 0; i < 18; i++) {
    const r = mulberry32((seed + 6100 + i * 47) >>> 0);
    const life = (timeSec * (1.3 + r() * 1.1) + r()) % 1;
    const sx = (r() - 0.5) * beamLen * 0.92 + (life - 0.5) * 26;
    const dir = i % 2 === 0 ? 1 : -1;
    const sy = dir * life * radius * (0.28 + r() * 0.38);
    const alpha = Math.sin(life * Math.PI) * 0.9 * intensity;
    ctx.fillStyle = `rgba(207, 250, 254, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.4 + r() * 2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.restore();
}

// AE-Style: Kinetic Shockwave / Displacement Ring
function renderShockwaveEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const waveCount = 2;
  for (let w = 0; w < waveCount; w++) {
    const phase = (timeSec * 0.85 + w * 0.5 + (seed % 100) / 100) % 1;
    const eased = 1 - Math.pow(1 - phase, 2.6);
    const ringR = radius * (0.14 + eased * 1.65);
    const fade = Math.pow(1 - phase, 1.25) * intensity;
    const center = pullTowardFocal(0, 0, phase * 0.55, pull);

    if (fade <= 0.01) continue;

    // Chromatic cyan outer pressure halo
    ctx.beginPath();
    ctx.arc(center.x, center.y, ringR + 5, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 * fade})`;
    ctx.lineWidth = Math.max(2, (16 - phase * 11) * (0.7 + 0.3 * intensity));
    ctx.stroke();

    // Chromatic violet/indigo inner refractive fringe
    ctx.beginPath();
    ctx.arc(center.x, center.y, Math.max(2, ringR - 5), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(167, 139, 250, ${0.46 * fade})`;
    ctx.lineWidth = Math.max(1.5, (10 - phase * 7) * (0.7 + 0.3 * intensity));
    ctx.stroke();

    // Bright crisp white concussion crest
    ctx.beginPath();
    ctx.arc(center.x, center.y, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.88 * fade})`;
    ctx.shadowColor = 'rgba(129, 140, 248, 0.9)';
    ctx.shadowBlur = 14;
    ctx.lineWidth = Math.max(1.2, 4.5 * (1 - phase * 0.7));
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Brief epicenter flash at wave birth
    if (phase < 0.24) {
      const burstAlpha = Math.sin((phase / 0.24) * Math.PI) * 0.55 * intensity;
      const flash = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, radius * 0.65);
      flash.addColorStop(0, `rgba(255, 255, 255, ${burstAlpha})`);
      flash.addColorStop(0.5, `rgba(129, 140, 248, ${burstAlpha * 0.55})`);
      flash.addColorStop(1, 'rgba(129, 140, 248, 0)');
      ctx.fillStyle = flash;
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Radial debris velocity streaks
  for (let i = 0; i < 20; i++) {
    const r = mulberry32((seed + 6700 + i * 59) >>> 0);
    const phase = (timeSec * 0.85 + r() * 0.5) % 1;
    const ang = (i / 20) * Math.PI * 2 + (r() - 0.5) * 0.25;
    const dist = radius * (0.2 + phase * 1.55);
    const len = radius * 0.22 * (1 - phase * 0.5);
    const head = pullTowardFocal(Math.cos(ang) * dist, Math.sin(ang) * dist, phase * 0.85, pull);
    const tail = pullTowardFocal(
      Math.cos(ang) * Math.max(0, dist - len),
      Math.sin(ang) * Math.max(0, dist - len),
      Math.max(0, phase - 0.1) * 0.85,
      pull
    );
    const alpha = Math.sin(phase * Math.PI) * 0.65 * intensity;
    ctx.strokeStyle = i % 2 === 0 ? `rgba(199, 210, 254, ${alpha})` : `rgba(125, 211, 252, ${alpha})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(head.x, head.y);
    ctx.lineTo(tail.x, tail.y);
    ctx.stroke();
  }

  ctx.restore();
}

// AE-Style: Chromatic RGB Glitch & Scanline Signal Disruption
function renderRgbGlitchEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const bucket = Math.floor(timeSec * 16);
  const rand = mulberry32((bucket * 7919 + seed) >>> 0);
  const burstGate = Math.sin(timeSec * 5.2 + seed) > -0.35 ? 1 : 0.35;
  const eff = intensity * burstGate;

  // Displaced RGB chromatic split slices
  const sliceCount = 12 + Math.floor(rand() * 8);
  for (let i = 0; i < sliceCount; i++) {
    const rawX = (rand() - 0.5) * radius * 2.2;
    const rawY = (rand() - 0.5) * radius * 1.9;
    const pt = pullTowardFocal(rawX, rawY, 0.55 * rand(), pull);
    const sliceW = radius * (0.35 + rand() * 1.35);
    const sliceH = Math.max(2, radius * (0.015 + rand() * 0.065));
    const split = (8 + rand() * 22) * eff;
    const alpha = (0.22 + rand() * 0.44) * eff;

    // Red / Magenta channel offset left
    ctx.fillStyle = `rgba(244, 63, 94, ${alpha})`;
    ctx.fillRect(pt.x - sliceW * 0.5 - split, pt.y - sliceH * 0.5, sliceW, sliceH);

    // Cyan channel offset right
    ctx.fillStyle = `rgba(34, 211, 238, ${alpha})`;
    ctx.fillRect(pt.x - sliceW * 0.5 + split, pt.y - sliceH * 0.5, sliceW, sliceH);

    // Crisp white signal core
    if (rand() > 0.55) {
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.65})`;
      ctx.fillRect(pt.x - sliceW * 0.35, pt.y - sliceH * 0.25, sliceW * 0.7, Math.max(1.5, sliceH * 0.45));
    }
  }

  // Subtle horizontal CRT scanline grid inside effect field
  ctx.fillStyle = `rgba(192, 132, 252, ${0.12 * eff})`;
  const step = Math.max(5, Math.round(radius * 0.055));
  for (let y = -radius * 1.1; y <= radius * 1.1; y += step) {
    if (((Math.floor(y) + bucket) & 3) === 0) {
      ctx.fillRect(-radius * 1.5, y, radius * 3.0, 1.5);
    }
  }

  // Digital glitch pixel blocks
  for (let i = 0; i < 10; i++) {
    const rawX = (rand() - 0.5) * radius * 2.1;
    const rawY = (rand() - 0.5) * radius * 1.8;
    const pt = pullTowardFocal(rawX, rawY, 0.7, pull);
    const bw = 6 + rand() * 26;
    const bh = 3 + rand() * 10;
    ctx.fillStyle =
      i % 3 === 0
        ? `rgba(232, 121, 249, ${0.55 * eff})`
        : i % 3 === 1
          ? `rgba(56, 189, 248, ${0.55 * eff})`
          : `rgba(255, 255, 255, ${0.42 * eff})`;
    ctx.fillRect(pt.x, pt.y, bw, bh);
  }

  ctx.restore();
}

// AE-Style: Camera Lens Optical Bokeh
function renderBokehEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const palette = [
    'rgba(253, 224, 71,',
    'rgba(251, 146, 60,',
    'rgba(251, 113, 133,',
    'rgba(103, 232, 249,',
    'rgba(255, 250, 240,',
  ];

  const orbCount = 18;
  for (let i = 0; i < orbCount; i++) {
    const r = mulberry32((seed + 7400 + i * 67) >>> 0);
    const life = (timeSec * (0.14 + r() * 0.16) + r()) % 1;
    const baseAngle = r() * Math.PI * 2;
    const dist = radius * (0.15 + r() * 1.35);
    const driftX = Math.cos(baseAngle) * dist + Math.sin(timeSec * (0.6 + r() * 0.7) + i) * radius * 0.18;
    const driftY = Math.sin(baseAngle) * dist - (life - 0.5) * radius * 0.55;
    const pt = pullTowardFocal(driftX, driftY, life * 0.85, pull);

    const orbR = radius * (0.1 + r() * 0.24);
    const alpha = Math.sin(life * Math.PI) * (0.28 + r() * 0.26) * intensity;
    const color = palette[i % palette.length];
    if (alpha <= 0.01) continue;

    // Aperture-accurate bokeh disc (soft translucent center + slightly brighter edge rim)
    const grad = ctx.createRadialGradient(pt.x, pt.y, orbR * 0.1, pt.x, pt.y, orbR);
    grad.addColorStop(0, `${color} ${alpha * 0.45})`);
    grad.addColorStop(0.76, `${color} ${alpha * 0.65})`);
    grad.addColorStop(0.92, `${color} ${alpha * 0.95})`);
    grad.addColorStop(1, `${color} 0)`);

    ctx.fillStyle = grad;
    if (i % 3 === 0) {
      drawRegularPolygon(ctx, pt.x, pt.y, orbR, 6, i * 0.4);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, orbR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

// AE-Style: 35mm Organic Film Light Leak / Burn
function renderLightLeakEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const wave = 0.65 + 0.35 * Math.sin(timeSec * 1.45 + seed);
  const lobes = [
    { ox: -0.45, oy: -0.15, r: 1.55, c0: 'rgba(255, 226, 130,', c1: 'rgba(249, 115, 22,' },
    { ox: 0.38, oy: 0.12, r: 1.4, c0: 'rgba(251, 113, 133,', c1: 'rgba(225, 29, 72,' },
    { ox: 0.05, oy: -0.22, r: 1.1, c0: 'rgba(254, 240, 138,', c1: 'rgba(234, 88, 12,' },
  ];

  for (let i = 0; i < lobes.length; i++) {
    const l = lobes[i];
    const driftX = l.ox * radius + Math.sin(timeSec * (0.9 + i * 0.35) + seed + i) * radius * 0.38;
    const driftY = l.oy * radius + Math.cos(timeSec * (0.75 + i * 0.25) + i) * radius * 0.28;
    const pt = pullTowardFocal(driftX, driftY, 0.45, pull);
    const lr = radius * l.r * (0.9 + 0.15 * Math.sin(timeSec * 1.8 + i * 1.7));
    const alpha = (0.34 - i * 0.05) * intensity * wave;

    const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, lr);
    grad.addColorStop(0, `${l.c0} ${alpha})`);
    grad.addColorStop(0.5, `${l.c1} ${alpha * 0.65})`);
    grad.addColorStop(1, `${l.c1} 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, lr * 1.2, lr * 0.82, Math.sin(timeSec * 0.5 + i) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// AE-Style: Molten Spark Portal Ring (Dr. Strange / Saber Vortex)
function renderCyberPortalEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const ringR = radius * 0.88;
  const spin = timeSec * 3.4;

  // Inner warm dimensional glow halo
  const ringGlow = ctx.createRadialGradient(0, 0, ringR * 0.55, 0, 0, ringR * 1.38);
  ringGlow.addColorStop(0, 'rgba(249, 115, 22, 0)');
  ringGlow.addColorStop(0.62, `rgba(251, 146, 60, ${0.38 * intensity})`);
  ringGlow.addColorStop(0.76, `rgba(254, 240, 138, ${0.42 * intensity})`);
  ringGlow.addColorStop(1, 'rgba(234, 88, 12, 0)');
  ctx.fillStyle = ringGlow;
  ctx.beginPath();
  ctx.arc(0, 0, ringR * 1.38, 0, Math.PI * 2);
  ctx.fill();

  // Spinning molten ember arcs forming the ring perimeter
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const startA = spin * (i % 2 === 0 ? 1 : 0.72) + (i / 6) * Math.PI * 2;
    const span = Math.PI * (0.45 + 0.18 * Math.sin(timeSec * 4 + i));
    const rr = ringR + Math.sin(timeSec * 7 + i * 2) * radius * 0.04;
    ctx.beginPath();
    ctx.arc(0, 0, rr, startA, startA + span);
    ctx.strokeStyle =
      i % 2 === 0
        ? `rgba(251, 146, 60, ${0.72 * intensity})`
        : `rgba(255, 244, 196, ${0.86 * intensity})`;
    ctx.shadowColor = 'rgba(249, 115, 22, 0.95)';
    ctx.shadowBlur = 12;
    ctx.lineWidth = i % 2 === 0 ? 4.5 : 2.2;
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  // 46 tangential hot welding sparks shooting off the spinning rim
  for (let i = 0; i < 46; i++) {
    const r = mulberry32((seed + 8200 + i * 43) >>> 0);
    const life = (timeSec * (1.25 + r() * 1.15) + r()) % 1;
    const spawnAngle = r() * Math.PI * 2 + spin * 0.4;
    const tangentAngle = spawnAngle + Math.PI * 0.5 + (r() - 0.5) * 0.25;
    const ejectSpeed = radius * (0.65 + r() * 0.95);

    const baseX = Math.cos(spawnAngle) * ringR;
    const baseY = Math.sin(spawnAngle) * ringR;
    const rawHeadX = baseX + Math.cos(tangentAngle) * ejectSpeed * life;
    const rawHeadY = baseY + Math.sin(tangentAngle) * ejectSpeed * life + life * life * radius * 0.35;
    const prevLife = Math.max(0, life - 0.1);
    const rawTailX = baseX + Math.cos(tangentAngle) * ejectSpeed * prevLife;
    const rawTailY = baseY + Math.sin(tangentAngle) * ejectSpeed * prevLife + prevLife * prevLife * radius * 0.35;

    const head = pullTowardFocal(rawHeadX, rawHeadY, life * life * 0.95, pull);
    const tail = pullTowardFocal(rawTailX, rawTailY, prevLife * prevLife * 0.95, pull);
    const alpha = Math.sin(life * Math.PI) * 0.95 * intensity;

    ctx.strokeStyle = r() > 0.45 ? `rgba(254, 240, 138, ${alpha})` : `rgba(251, 146, 60, ${alpha})`;
    ctx.lineWidth = 1.4 + r() * 1.6;
    ctx.beginPath();
    ctx.moveTo(head.x, head.y);
    ctx.lineTo(tail.x, tail.y);
    ctx.stroke();
  }

  ctx.restore();
}

// AE-Style: Radial Anime / Manga Speed Lines
function renderSpeedLinesEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const bucket = Math.floor(timeSec * 18);
  const center = pullTowardFocal(0, 0, 0.85, pull);
  const lineCount = 42;

  for (let i = 0; i < lineCount; i++) {
    const r = mulberry32((seed + 9100 + i * 73 + (bucket % 7) * 19) >>> 0);
    const angle = (i / lineCount) * Math.PI * 2 + (r() - 0.5) * 0.08;
    const innerR = radius * (0.48 + r() * 0.42);
    const outerR = radius * (1.85 + r() * 1.25);
    const thickness = 0.008 + r() * 0.018;
    const alpha = (0.3 + r() * 0.55) * intensity;

    const x1 = center.x + Math.cos(angle) * innerR;
    const y1 = center.y + Math.sin(angle) * innerR;
    const x2 = center.x + Math.cos(angle - thickness) * outerR;
    const y2 = center.y + Math.sin(angle - thickness) * outerR;
    const x3 = center.x + Math.cos(angle + thickness) * outerR;
    const y3 = center.y + Math.sin(angle + thickness) * outerR;

    const grad = ctx.createLinearGradient(x1, y1, (x2 + x3) * 0.5, (y2 + y3) * 0.5);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.35, `rgba(244, 244, 248, ${alpha * 0.7})`);
    grad.addColorStop(1, `rgba(255, 255, 255, ${alpha})`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

// AE-Style: CC Particle World Diagonal Ember Rain
function renderRainSparksEmitter(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
  intensity: number,
  seed: number,
  pull: FocalPull
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';

  const sparkCount = 46;
  for (let i = 0; i < sparkCount; i++) {
    const r = mulberry32((seed + 9800 + i * 53) >>> 0);
    const speed = 0.75 + r() * 0.95;
    const life = (timeSec * speed + r()) % 1;
    const prevLife = Math.max(0, life - 0.08);

    const startX = (r() - 0.5) * radius * 2.6 - radius * 0.35;
    const startY = -radius * (0.9 + r() * 0.65);
    const travelX = radius * (0.9 + r() * 0.65);
    const travelY = radius * (2.1 + r() * 0.85);
    const sway = Math.sin(timeSec * 4.2 + i * 1.7) * radius * 0.08;

    const rawHeadX = startX + travelX * life + sway * life;
    const rawHeadY = startY + travelY * life;
    const rawTailX = startX + travelX * prevLife + sway * prevLife;
    const rawTailY = startY + travelY * prevLife;

    const head = pullTowardFocal(rawHeadX, rawHeadY, life * life * 0.95, pull);
    const tail = pullTowardFocal(rawTailX, rawTailY, prevLife * prevLife * 0.95, pull);
    const alpha = Math.sin(life * Math.PI) * 0.95 * intensity;

    const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
    grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
    grad.addColorStop(0.55, `rgba(249, 115, 22, ${alpha * 0.85})`);
    grad.addColorStop(1, `rgba(255, 250, 210, ${alpha})`);

    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.6 + r() * 2.4;
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(head.x, head.y);
    ctx.stroke();

    // Glowing molten tip
    ctx.fillStyle = `rgba(255, 252, 230, ${alpha})`;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 1.2 + r() * 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function renderEffectEmitter(
  ctx: CanvasRenderingContext2D,
  emitter: EffectEmitter,
  w: number,
  h: number,
  cam: CameraTransform,
  timeSec: number,
  progress: number,
  focalX: number,
  focalY: number
) {
  const envelope = getEmitterEnvelope(emitter, progress);
  if (envelope <= 0.005) return;

  const pos = frameToScreenNorm(emitter.x, emitter.y, w, h, cam);
  const px = pos.x * w;
  const py = pos.y * h;

  const focalScreen = frameToScreenNorm(focalX, focalY, w, h, cam);
  const dx = focalScreen.x * w - px;
  const dy = focalScreen.y * h - py;

  const baseRadius = Math.min(w, h) * 0.22 * emitter.scale * cam.zoom;
  const intensity = (emitter.intensity / 100) * envelope;
  const seed = hashString(emitter.id);

  const totalRot = cam.rotation + (emitter.rotation * Math.PI) / 180;
  const cosNeg = Math.cos(-totalRot);
  const sinNeg = Math.sin(-totalRot);
  const pull: FocalPull = {
    x: dx * cosNeg - dy * sinNeg,
    y: dx * sinNeg + dy * cosNeg,
    strength: Math.max(0, Math.min(1, (emitter.particleGravity ?? 0) / 100)),
  };

  ctx.save();
  ctx.translate(px, py);
  if (totalRot !== 0) {
    ctx.rotate(totalRot);
  }

  switch (emitter.type) {
    case 'thunder':
      renderThunderEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'fire':
      renderFireEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'water':
      renderWaterEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'ice':
      renderIceEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'energy':
      renderEnergyEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'slash':
      renderSlashEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'wind':
      renderWindEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'smoke':
      renderSmokeEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'lens-flare':
      renderLensFlareEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'god-rays':
      renderGodRaysEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'saber-beam':
      renderSaberBeamEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'shockwave':
      renderShockwaveEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'rgb-glitch':
      renderRgbGlitchEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'bokeh':
      renderBokehEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'light-leak':
      renderLightLeakEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'cyber-portal':
      renderCyberPortalEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'speed-lines':
      renderSpeedLinesEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
    case 'rain-sparks':
      renderRainSparksEmitter(ctx, baseRadius, timeSec, intensity, seed, pull);
      break;
  }

  ctx.restore();
}

const BRAND_LOGO_URL = '/assets/aistudio/aveslution-logo-cobalt_dd8bafcc.svg';
let cachedBrandLogo: HTMLImageElement | null = null;
let brandLogoLoaded = false;

function getBrandLogoImage(): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  if (!cachedBrandLogo) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      brandLogoLoaded = true;
    };
    img.src = BRAND_LOGO_URL;
    cachedBrandLogo = img;
  }
  return brandLogoLoaded ? cachedBrandLogo : null;
}

function drawBrandWatermark(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const unit = Math.min(w, h);
  const pad = Math.round(unit * 0.032);
  const iconSize = Math.max(24, Math.round(unit * 0.044));
  const fontSize = Math.max(13, Math.round(unit * 0.022));
  const gap = Math.round(iconSize * 0.32);

  ctx.save();
  ctx.font = `600 ${fontSize}px "Outfit", "Plus Jakarta Sans", sans-serif`;
  const brandPrefix = 'AvESLuTion ';
  const brandSuffix = 'Kinoframe';
  const prefixW = ctx.measureText(brandPrefix).width;
  const suffixW = ctx.measureText(brandSuffix).width;
  const textW = prefixW + suffixW;

  const boxPadX = Math.round(iconSize * 0.38);
  const boxPadY = Math.round(iconSize * 0.24);
  const boxW = boxPadX * 2 + iconSize + gap + textW;
  const boxH = iconSize + boxPadY * 2;
  const bx = w - pad - boxW;
  const by = h - pad - boxH;
  const radius = Math.round(boxH * 0.24);

  // Subtle dark frosted backing for guaranteed contrast on any footage
  ctx.fillStyle = 'rgba(10, 12, 18, 0.56)';
  ctx.strokeStyle = 'rgba(96, 165, 250, 0.24)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, radius);
  ctx.fill();
  ctx.stroke();

  const logoImg = getBrandLogoImage();
  const iconX = bx + boxPadX;
  const iconY = by + boxPadY;
  if (logoImg) {
    ctx.drawImage(logoImg, iconX, iconY, iconSize, iconSize);
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(iconX, iconY, iconSize, iconSize, Math.round(iconSize * 0.25));
    ctx.fill();
  }

  ctx.textBaseline = 'middle';
  const textX = iconX + iconSize + gap;
  const textY = by + boxH * 0.5 + 0.5;
  ctx.fillStyle = 'rgba(244, 244, 246, 0.92)';
  ctx.fillText(brandPrefix, textX, textY);
  ctx.fillStyle = 'rgba(96, 165, 250, 0.95)';
  ctx.fillText(brandSuffix, textX + prefixW, textY);

  ctx.restore();
}

function drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number, vignette: number) {
  const vig = vignette / 100;
  if (vig <= 0.02) return;

  ctx.save();
  const grad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(w, h) * 0.32,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.74
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, `rgba(4, 4, 8, ${0.72 * vig})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function renderCompositePass(
  ctx: CanvasRenderingContext2D,
  images: HTMLImageElement[],
  clampedTime: number,
  progress: number,
  duration: number,
  primaryCam: CameraTransform,
  settings: MotionSettings
) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const gradeFilter = getColorGradeFilter(settings.colorGrade);

  if (images.length === 1) {
    drawImageWithCamera(ctx, images[0], w, h, primaryCam, 1, gradeFilter);
  } else if (images.length > 1) {
    const segmentDur = duration / images.length;
    const rawIdx = Math.min(images.length - 1, Math.floor(clampedTime / segmentDur));
    const localTime = clampedTime - rawIdx * segmentDur;
    const localProgress = Math.min(1, localTime / segmentDur);
    const segCam = computeCameraTransform(w, h, localProgress, clampedTime, settings);

    drawImageWithCamera(ctx, images[rawIdx], w, h, segCam, 1, gradeFilter);

    const fadeDur = Math.min(0.65, segmentDur * 0.25);
    if (rawIdx < images.length - 1 && segmentDur - localTime < fadeDur) {
      const nextAlpha = 1 - (segmentDur - localTime) / fadeDur;
      const nextCam = computeCameraTransform(w, h, 0, clampedTime, settings);
      drawImageWithCamera(
        ctx,
        images[rawIdx + 1],
        w,
        h,
        nextCam,
        Math.max(0, Math.min(1, nextAlpha)),
        gradeFilter
      );
    }
  }

  drawColorGradeWash(ctx, w, h, settings.colorGrade);

  for (const emitter of settings.effects) {
    renderEffectEmitter(
      ctx,
      emitter,
      w,
      h,
      primaryCam,
      clampedTime,
      progress,
      settings.focalX,
      settings.focalY
    );
  }

  drawVignette(ctx, w, h, settings.vignette);

  if (settings.brandWatermark) {
    drawBrandWatermark(ctx, w, h);
  }
}

export function renderMotionFrame(
  ctx: CanvasRenderingContext2D,
  images: HTMLImageElement[],
  timeSec: number,
  settings: MotionSettings,
  compareSplitX: number | null = null
): CameraTransform {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const duration = Math.max(1, settings.durationSec);
  const clampedTime = Math.max(0, Math.min(duration, timeSec));
  const progress = clampedTime / duration;

  ctx.fillStyle = '#070709';
  ctx.fillRect(0, 0, w, h);

  const primaryCam = computeCameraTransform(w, h, progress, clampedTime, settings);
  if (images.length === 0) return primaryCam;

  if (compareSplitX === null) {
    renderCompositePass(ctx, images, clampedTime, progress, duration, primaryCam, settings);
    return primaryCam;
  }

  // Before / After split-screen render: Left = raw static original, Right = animated VFX composite
  const splitPx = Math.max(0, Math.min(w, compareSplitX * w));

  // Left (Original)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, splitPx, h);
  ctx.clip();
  const neutralCam: CameraTransform = { zoom: 1, offsetX: 0, offsetY: 0, rotation: 0 };
  drawImageWithCamera(ctx, images[0], w, h, neutralCam, 1, 'none');
  ctx.restore();

  // Right (Animated + Graded VFX)
  ctx.save();
  ctx.beginPath();
  ctx.rect(splitPx, 0, w - splitPx, h);
  ctx.clip();
  renderCompositePass(ctx, images, clampedTime, progress, duration, primaryCam, settings);
  ctx.restore();

  return primaryCam;
}

export function pickSupportedWebmMimeType(withAudio: boolean): { mimeType: string; supportsAudio: boolean } {
  if (withAudio) {
    const audioCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    for (const mime of audioCandidates) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
        return { mimeType: mime, supportsAudio: true };
      }
    }
  }

  const videoCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const mime of videoCandidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return { mimeType: mime, supportsAudio: false };
    }
  }
  return { mimeType: 'video/webm', supportsAudio: false };
}

export async function exportMotionVideo(
  images: HTMLImageElement[],
  settings: MotionSettings,
  onProgress: (percent: number) => void,
  signal?: AbortSignal
): Promise<{ blob: Blob; mimeType: string; thumbnailUrl: string; hasAudio: boolean }> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser does not support MediaRecorder video export.');
  }
  if (images.length === 0) {
    throw new Error('Select at least one image before rendering.');
  }

  const { width, height } = getCanvasDimensions(settings.aspectRatio);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to create 2D rendering context.');
  }

  renderMotionFrame(ctx, images, settings.durationSec * 0.35, settings);
  const thumbnailUrl = canvas.toDataURL('image/jpeg', 0.8);

  renderMotionFrame(ctx, images, 0, settings);

  const wantsAudio =
    settings.audioEnabled &&
    settings.audioVolume > 0 &&
    settings.effects.some((e) => e.enabled) &&
    typeof AudioContext !== 'undefined';

  const { mimeType, supportsAudio } = pickSupportedWebmMimeType(wantsAudio);
  const videoStream = canvas.captureStream(30);

  let audioCtx: AudioContext | null = null;
  let soundEngine: ProceduralSoundEngine | null = null;
  let combinedStream: MediaStream = videoStream;
  let hasAudio = false;

  if (wantsAudio && supportsAudio) {
    try {
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      const audioDest = audioCtx.createMediaStreamDestination();
      soundEngine = new ProceduralSoundEngine(audioCtx, audioDest);
      combinedStream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...audioDest.stream.getAudioTracks(),
      ]);
      hasAudio = true;
    } catch {
      // Gracefully fall back to video-only stream if AudioContext cannot start
      audioCtx = null;
      soundEngine = null;
      combinedStream = videoStream;
      hasAudio = false;
    }
  }

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 8_000_000,
    ...(hasAudio ? { audioBitsPerSecond: 128_000 } : {}),
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  const recordingDone = new Promise<Blob>((resolve, reject) => {
    recorder.onerror = () => reject(new Error('Video encoder failed during recording.'));
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
  });

  recorder.start(100);

  const durationMs = settings.durationSec * 1000;
  const startTime = performance.now();

  await new Promise<void>((resolve, reject) => {
    let rafId = 0;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      combinedStream.getTracks().forEach((track) => track.stop());
      soundEngine?.dispose();
      audioCtx?.close().catch(() => {});
    };

    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          cleanup();
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
          reject(new Error('Render cancelled.'));
        },
        { once: true }
      );
    }

    const tick = (now: number) => {
      const elapsedMs = now - startTime;
      const elapsedSec = Math.min(settings.durationSec, elapsedMs / 1000);
      renderMotionFrame(ctx, images, elapsedSec, settings);
      soundEngine?.update(elapsedSec, settings, true);
      onProgress(Math.min(99, Math.round((elapsedMs / durationMs) * 100)));

      if (elapsedMs >= durationMs) {
        onProgress(100);
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        cleanup();
        resolve();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });

  const blob = await recordingDone;
  return { blob, mimeType, thumbnailUrl, hasAudio };
}
