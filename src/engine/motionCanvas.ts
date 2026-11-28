import type { AspectRatio, ColorGradePreset, EffectEmitter, MotionSettings } from '../types';
import { getEmitterEnvelope, ProceduralSoundEngine } from './soundEngine';

export function getCanvasDimensions(aspectRatio: AspectRatio): { width: number; height: number } {
  return aspectRatio === '16:9'
    ? { width: 1280, height: 720 }
    : { width: 720, height: 1280 };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
  const eased = easeInOutCubic(Math.min(1, Math.max(0, progress)));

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
      const angle = progress * Math.PI * 2;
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
  }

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
