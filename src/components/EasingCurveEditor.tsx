import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import {
  bezierPointsEqual,
  clampBezierPoints,
  DEFAULT_BEZIER,
  EASING_CURVE_PRESETS,
  evaluateBezierSpeed,
  evaluateCubicBezier,
  resolveMotionBezier,
} from '../engine/easing';
import type { CubicBezierPoints, MotionEase, MotionSettings } from '../types';

export type CurveTarget = 'both' | 'camera' | 'effects';

interface EasingCurveEditorProps {
  motionEase: MotionEase;
  motionBezier?: CubicBezierPoints;
  effectsBezier?: CubicBezierPoints;
  target: CurveTarget;
  onChangeTarget: (target: CurveTarget) => void;
  onChange: (patch: Partial<MotionSettings>) => void;
}

const SVG_W = 280;
const SVG_H = 196;
const PAD_LEFT = 24;
const PAD_RIGHT = 18;
const PAD_TOP = 30;
const PAD_BOTTOM = 28;
const PLOT_W = SVG_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = SVG_H - PAD_TOP - PAD_BOTTOM;

// Vertical plotting window supports overshoot (>1) and anticipation (<0)
const Y_MIN = -0.35;
const Y_MAX = 1.35;
const Y_SPAN = Y_MAX - Y_MIN;

function normXToSvg(x: number): number {
  return PAD_LEFT + x * PLOT_W;
}

function normYToSvg(y: number): number {
  return PAD_TOP + ((Y_MAX - y) / Y_SPAN) * PLOT_H;
}

function svgToNormX(px: number): number {
  return (px - PAD_LEFT) / PLOT_W;
}

function svgToNormY(py: number): number {
  return Y_MAX - ((py - PAD_TOP) / PLOT_H) * Y_SPAN;
}

function buildPresetMiniPath(points: CubicBezierPoints): string {
  const [x1, y1, x2, y2] = points;
  const mapX = (x: number) => 2 + x * 16;
  const mapY = (y: number) => 12 - Math.max(-0.2, Math.min(1.25, y)) * 8.5;
  return `M ${mapX(0)} ${mapY(0)} C ${mapX(x1)} ${mapY(y1)}, ${mapX(x2)} ${mapY(y2)}, ${mapX(1)} ${mapY(1)}`;
}

export function EasingCurveEditor({
  motionEase,
  motionBezier,
  effectsBezier,
  target,
  onChangeTarget,
  onChange,
}: EasingCurveEditorProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(() => {
    if (typeof window === 'undefined') return true;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [previewT, setPreviewT] = useState(0);

  const cameraCurve = useMemo(
    () => resolveMotionBezier(motionEase, motionBezier),
    [motionEase, motionBezier]
  );
  const effectsCurve = useMemo(
    () => resolveMotionBezier(motionEase, effectsBezier ?? motionBezier),
    [motionEase, effectsBezier, motionBezier]
  );
  const isSplit = Boolean(effectsBezier && !bezierPointsEqual(cameraCurve, effectsCurve, 0.005));

  const activeCurve: CubicBezierPoints = target === 'effects' ? effectsCurve : cameraCurve;
  const ghostCurve: CubicBezierPoints | null =
    isSplit && target === 'camera'
      ? effectsCurve
      : isSplit && target === 'effects'
      ? cameraCurve
      : null;

  const [x1, y1, x2, y2] = activeCurve;

  // Live looping motion preview dot (pauses automatically when tab is hidden)
  useEffect(() => {
    if (!previewPlaying) return;
    let rafId = 0;
    const startMs = performance.now();
    const cycleMs = 2650;
    const activeMs = 2200;

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const elapsed = (now - startMs) % cycleMs;
      const t = elapsed <= activeMs ? elapsed / activeMs : 1;
      setPreviewT(t);
      rafId = requestAnimationFrame(tick);
    };

    const onVis = () => {
      if (!document.hidden && rafId === 0) {
        rafId = requestAnimationFrame(tick);
      } else if (document.hidden && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    document.addEventListener('visibilitychange', onVis);
    if (!document.hidden) {
      rafId = requestAnimationFrame(tick);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
  }, [previewPlaying]);

  const matchedPreset = useMemo(
    () => EASING_CURVE_PRESETS.find((p) => bezierPointsEqual(p.points, activeCurve, 0.015)) ?? null,
    [activeCurve]
  );

  const commitCurve = (nextRaw: CubicBezierPoints, explicitEase?: MotionEase) => {
    const clamped = clampBezierPoints(nextRaw);
    const matching = EASING_CURVE_PRESETS.find((p) => bezierPointsEqual(p.points, clamped, 0.01));
    const resolvedEase: MotionEase = explicitEase ?? (matching ? matching.ease : 'custom');

    if (target === 'both') {
      onChange({
        motionEase: resolvedEase,
        motionBezier: clamped,
        effectsBezier: undefined,
      });
    } else if (target === 'camera') {
      onChange({
        motionEase: resolvedEase,
        motionBezier: clamped,
        effectsBezier: effectsBezier ?? cameraCurve,
      });
    } else {
      onChange({
        effectsBezier: clamped,
      });
    }
  };

  const updateHandleFromClient = (clientX: number, clientY: number, handle: 'p1' | 'p2') => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const svgX = ((clientX - rect.left) / rect.width) * SVG_W;
    const svgY = ((clientY - rect.top) / rect.height) * SVG_H;

    const nx = Math.max(0, Math.min(1, svgToNormX(svgX)));
    const ny = Math.max(Y_MIN, Math.min(Y_MAX, svgToNormY(svgY)));

    if (handle === 'p1') {
      commitCurve([nx, ny, x2, y2]);
    } else {
      commitCurve([x1, y1, nx, ny]);
    }
  };

  const handlePointerDown = (handle: 'p1' | 'p2') => (e: React.PointerEvent<SVGGElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDraggingHandle(handle);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateHandleFromClient(e.clientX, e.clientY, handle);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle) return;
    updateHandleFromClient(e.clientX, e.clientY, draggingHandle);
  };

  const handlePointerUp = () => {
    if (draggingHandle) setDraggingHandle(null);
  };

  // Build exact sampled SVG curve path & After Effects-style velocity area profile
  const { curvePath, ghostPath, speedAreaPath } = useMemo(() => {
    const steps = 48;
    const pts: string[] = [];
    const speedPts: string[] = [];
    const baseY = normYToSvg(0);
    const maxSpeedH = (normYToSvg(0) - normYToSvg(1)) * 0.42;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const val = evaluateCubicBezier(t, activeCurve);
      const sx = normXToSvg(t);
      const sy = normYToSvg(val);
      pts.push(`${i === 0 ? 'M' : 'L'} ${sx.toFixed(1)} ${sy.toFixed(1)}`);

      const spd = evaluateBezierSpeed(t, activeCurve);
      const normSpd = Math.min(1, spd / 3.2);
      const spdY = baseY - normSpd * maxSpeedH;
      speedPts.push(`${i === 0 ? 'M' : 'L'} ${sx.toFixed(1)} ${spdY.toFixed(1)}`);
    }

    const speedArea = `${speedPts.join(' ')} L ${normXToSvg(1).toFixed(1)} ${baseY.toFixed(1)} L ${normXToSvg(0).toFixed(1)} ${baseY.toFixed(1)} Z`;

    let gPath = '';
    if (ghostCurve) {
      const gPts: string[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const val = evaluateCubicBezier(t, ghostCurve);
        gPts.push(`${i === 0 ? 'M' : 'L'} ${normXToSvg(t).toFixed(1)} ${normYToSvg(val).toFixed(1)}`);
      }
      gPath = gPts.join(' ');
    }

    return {
      curvePath: pts.join(' '),
      ghostPath: gPath,
      speedAreaPath: speedArea,
    };
  }, [activeCurve, ghostCurve]);

  const previewVal = evaluateCubicBezier(previewT, activeCurve);
  const dotX = normXToSvg(previewT);
  const dotY = normYToSvg(previewVal);

  const p0x = normXToSvg(0);
  const p0y = normYToSvg(0);
  const p3x = normXToSvg(1);
  const p3y = normYToSvg(1);
  const h1x = normXToSvg(x1);
  const h1y = normYToSvg(y1);
  const h2x = normXToSvg(x2);
  const h2y = normYToSvg(y2);

  const accentStroke = target === 'effects' ? '#60A5FA' : '#F2B705';
  const previewTrackPct = Math.max(-8, Math.min(108, previewVal * 100));

  const handleNumericChange = (idx: 0 | 1 | 2 | 3, rawValue: string) => {
    const parsed = Number.parseFloat(rawValue);
    if (!Number.isFinite(parsed)) return;
    const next: CubicBezierPoints = [...activeCurve] as CubicBezierPoints;
    next[idx] = parsed;
    commitCurve(next);
  };

  return (
    <div className="space-y-3">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-[#D4D4DC]">Easing Curve</span>
          <span className="text-[11px] font-mono tabular-nums text-[#8E8E9B] truncate">
            {matchedPreset ? matchedPreset.label : 'Custom'}
            {isSplit ? ' · Split' : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            onChange({
              motionEase: 'ease-in-out',
              motionBezier: DEFAULT_BEZIER,
              effectsBezier: undefined,
            });
            onChangeTarget('both');
          }}
          title="Reset easing curve to default Ease-InOut"
          className="inline-flex items-center gap-1 text-[11px] text-[#8E8E9B] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Target Scope Selector: Both | Camera | Effects */}
      <div
        role="tablist"
        aria-label="Easing curve target"
        className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#0A0A0C] border border-[#222229]"
      >
        {(
          [
            { id: 'both', label: 'Camera + VFX' },
            { id: 'camera', label: 'Camera' },
            { id: 'effects', label: 'Effects' },
          ] as const
        ).map((tab) => {
          const active = target === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                if (tab.id === 'both' && isSplit) {
                  // Sync effects back to camera when returning to unified mode
                  onChange({ effectsBezier: undefined });
                }
                onChangeTarget(tab.id);
              }}
              className={`py-1 px-1.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? tab.id === 'effects'
                    ? 'bg-[#2563EB]/20 text-[#60A5FA]'
                    : 'bg-[#1F1F27] text-[#F2B705]'
                  : 'text-[#8E8E9B] hover:text-[#E4E4EC]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Interactive Cubic-Bézier Graph */}
      <div className="rounded-lg bg-[#0B0B0F] border border-[#24242E] p-2.5 select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block touch-none overflow-visible"
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          role="img"
          aria-label={`Cubic bezier easing curve (${x1.toFixed(2)}, ${y1.toFixed(2)}, ${x2.toFixed(2)}, ${y2.toFixed(2)})`}
        >
          <defs>
            <linearGradient id="kinoSpeedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentStroke} stopOpacity="0.18" />
              <stop offset="100%" stopColor={accentStroke} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Outer overshoot frame */}
          <rect
            x={PAD_LEFT}
            y={PAD_TOP}
            width={PLOT_W}
            height={PLOT_H}
            rx={4}
            fill="#0E0E14"
            stroke="#1C1C25"
            strokeWidth={1}
          />

          {/* 4x4 internal grid inside [0, 1] unit box */}
          {[0.25, 0.5, 0.75].map((step) => (
            <g key={step}>
              <line
                x1={normXToSvg(step)}
                y1={normYToSvg(0)}
                x2={normXToSvg(step)}
                y2={normYToSvg(1)}
                stroke="#1B1B24"
                strokeWidth={1}
              />
              <line
                x1={normXToSvg(0)}
                y1={normYToSvg(step)}
                x2={normXToSvg(1)}
                y2={normYToSvg(step)}
                stroke="#1B1B24"
                strokeWidth={1}
              />
            </g>
          ))}

          {/* Unit [0..1] safe box */}
          <rect
            x={p0x}
            y={p3y}
            width={p3x - p0x}
            height={p0y - p3y}
            fill="none"
            stroke="#2B2B38"
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* Axis Labels */}
          <text
            x={PAD_LEFT - 5}
            y={p3y + 3}
            textAnchor="end"
            fill="#6E6E7D"
            fontSize="8.5"
            fontFamily="ui-monospace, monospace"
          >
            1
          </text>
          <text
            x={PAD_LEFT - 5}
            y={p0y + 3}
            textAnchor="end"
            fill="#6E6E7D"
            fontSize="8.5"
            fontFamily="ui-monospace, monospace"
          >
            0
          </text>
          <text
            x={p0x + 2}
            y={SVG_H - 7}
            textAnchor="start"
            fill="#636373"
            fontSize="8.5"
            fontFamily="ui-monospace, monospace"
          >
            Start
          </text>
          <text
            x={p3x}
            y={SVG_H - 7}
            textAnchor="end"
            fill="#636373"
            fontSize="8.5"
            fontFamily="ui-monospace, monospace"
          >
            End
          </text>
          <text
            x={p3x}
            y={PAD_TOP - 8}
            textAnchor="end"
            fill="#5C5C6C"
            fontSize="8"
            fontFamily="ui-monospace, monospace"
          >
            {`cubic-bezier(${x1.toFixed(2)}, ${y1.toFixed(2)}, ${x2.toFixed(2)}, ${y2.toFixed(2)})`}
          </text>

          {/* Linear diagonal baseline */}
          <line
            x1={p0x}
            y1={p0y}
            x2={p3x}
            y2={p3y}
            stroke="#262632"
            strokeWidth={1}
            strokeDasharray="2 4"
          />

          {/* Velocity / Speed Profile Shading */}
          <path d={speedAreaPath} fill="url(#kinoSpeedFill)" />

          {/* Ghost comparison curve when Camera and Effects are split */}
          {ghostPath && (
            <path
              d={ghostPath}
              fill="none"
              stroke={target === 'effects' ? '#F2B705' : '#60A5FA'}
              strokeOpacity="0.38"
              strokeWidth={1.4}
              strokeDasharray="4 3"
            />
          )}

          {/* Tangent Handle Arms */}
          <line
            x1={p0x}
            y1={p0y}
            x2={h1x}
            y2={h1y}
            stroke="#60A5FA"
            strokeOpacity="0.65"
            strokeWidth={1.35}
          />
          <line
            x1={p3x}
            y1={p3y}
            x2={h2x}
            y2={h2y}
            stroke="#F2B705"
            strokeOpacity="0.65"
            strokeWidth={1.35}
          />

          {/* Main Cubic-Bézier Curve */}
          <path
            d={curvePath}
            fill="none"
            stroke={accentStroke}
            strokeWidth={2.4}
            strokeLinecap="round"
          />

          {/* Fixed Endpoints P0 and P3 */}
          <circle cx={p0x} cy={p0y} r={3.2} fill="#14141A" stroke="#9C9CAB" strokeWidth={1.5} />
          <circle cx={p3x} cy={p3y} r={3.2} fill="#14141A" stroke="#9C9CAB" strokeWidth={1.5} />

          {/* Live Looping Playhead Dot on Curve */}
          <circle
            cx={dotX}
            cy={dotY}
            r={3.5}
            fill="#FFFFFF"
            stroke={accentStroke}
            strokeWidth={1.75}
            className="pointer-events-none"
          />

          {/* Draggable Control Point P1 (Ease-Out tangent / Acceleration) */}
          <g
            onPointerDown={handlePointerDown('p1')}
            onDoubleClick={() => commitCurve([0.42, 0, x2, y2])}
            className="cursor-grab active:cursor-grabbing"
            role="slider"
            aria-label="Start curve handle P1"
            aria-valuetext={`X1 ${x1.toFixed(2)}, Y1 ${y1.toFixed(2)}`}
          >
            <circle cx={h1x} cy={h1y} r={14} fill="transparent" />
            <circle
              cx={h1x}
              cy={h1y}
              r={draggingHandle === 'p1' ? 6.5 : 5.5}
              fill="#0B0B0F"
              stroke="#60A5FA"
              strokeWidth={2.2}
            />
            <circle cx={h1x} cy={h1y} r={2} fill="#60A5FA" />
          </g>

          {/* Draggable Control Point P2 (Ease-In tangent / Deceleration) */}
          <g
            onPointerDown={handlePointerDown('p2')}
            onDoubleClick={() => commitCurve([x1, y1, 0.58, 1])}
            className="cursor-grab active:cursor-grabbing"
            role="slider"
            aria-label="End curve handle P2"
            aria-valuetext={`X2 ${x2.toFixed(2)}, Y2 ${y2.toFixed(2)}`}
          >
            <circle cx={h2x} cy={h2y} r={14} fill="transparent" />
            <circle
              cx={h2x}
              cy={h2y}
              r={draggingHandle === 'p2' ? 6.5 : 5.5}
              fill="#0B0B0F"
              stroke="#F2B705"
              strokeWidth={2.2}
            />
            <circle cx={h2x} cy={h2y} r={2} fill="#F2B705" />
          </g>
        </svg>

        {/* Live Linear Motion Preview Track */}
        <div className="mt-2 pt-2 border-t border-[#1A1A23] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewPlaying((v) => !v)}
            aria-label={previewPlaying ? 'Pause curve preview' : 'Play curve preview'}
            title={previewPlaying ? 'Pause curve preview' : 'Play curve preview'}
            className="p-1 rounded bg-[#16161D] border border-[#252530] text-[#A1A1AF] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
          >
            {previewPlaying ? (
              <Pause className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Play className="w-3 h-3" aria-hidden="true" />
            )}
          </button>
          <div className="relative flex-1 h-4 flex items-center px-1.5">
            <div className="w-full h-1 rounded-full bg-[#1C1C26]" />
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full shadow-sm transition-none"
              style={{
                left: `calc(6px + (100% - 12px) * ${Math.max(0, Math.min(1, previewTrackPct / 100))})`,
                backgroundColor: accentStroke,
              }}
            />
          </div>
          <span className="text-[10px] font-mono tabular-nums text-[#7D7D8A] w-8 text-right shrink-0">
            {Math.round(previewVal * 100)}%
          </span>
        </div>
      </div>

      {/* Quick Curve Presets */}
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Easing curve presets">
        {EASING_CURVE_PRESETS.map((preset) => {
          const active = bezierPointsEqual(activeCurve, preset.points, 0.015);
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => commitCurve(preset.points, preset.ease)}
              title={preset.hint}
              className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? target === 'effects'
                    ? 'bg-[#2563EB]/15 border-[#60A5FA] text-[#F4F4F6]'
                    : 'bg-[#1E1E26] border-[#F2B705] text-[#F4F4F6]'
                  : 'bg-[#17171D] border-[#26262F] text-[#A1A1AF] hover:text-[#F4F4F6]'
              }`}
            >
              <span className="truncate">{preset.label}</span>
              <svg
                width="16"
                height="12"
                viewBox="0 0 20 14"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d={buildPresetMiniPath(preset.points)}
                  stroke={active ? accentStroke : '#7E7E8D'}
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          );
        })}
      </div>

      {/* Numeric Handle Coordinates (X1, Y1, X2, Y2) */}
      <div className="grid grid-cols-4 gap-1.5">
        {(
          [
            { idx: 0 as const, label: 'X1', val: x1, min: 0, max: 1, color: 'text-[#60A5FA]' },
            { idx: 1 as const, label: 'Y1', val: y1, min: Y_MIN, max: Y_MAX, color: 'text-[#60A5FA]' },
            { idx: 2 as const, label: 'X2', val: x2, min: 0, max: 1, color: 'text-[#F2B705]' },
            { idx: 3 as const, label: 'Y2', val: y2, min: Y_MIN, max: Y_MAX, color: 'text-[#F2B705]' },
          ] as const
        ).map((field) => (
          <label
            key={field.label}
            className="flex flex-col gap-0.5 rounded bg-[#14141A] border border-[#24242E] px-1.5 py-1 focus-within:border-[#F2B705]/70"
          >
            <span className={`text-[10px] font-mono font-medium ${field.color}`}>
              {field.label}
            </span>
            <input
              type="number"
              step={0.05}
              min={field.min}
              max={field.max}
              value={Number(field.val.toFixed(2))}
              onChange={(e) => handleNumericChange(field.idx, e.target.value)}
              aria-label={`Curve handle ${field.label}`}
              className="w-full bg-transparent text-[11px] font-mono tabular-nums text-[#F4F4F6] focus:outline-none"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
