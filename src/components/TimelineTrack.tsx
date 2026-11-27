import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { EffectEmitter, EffectType } from '../types';

interface TimelineTrackProps {
  effects: EffectEmitter[];
  durationSec: number;
  currentTime: number;
  selectedEffectId: string | null;
  onSelectEffect: (id: string) => void;
  onUpdateTiming: (id: string, startPct: number, endPct: number) => void;
  onScrub: (timeSec: number) => void;
}

type DragMode = 'move' | 'trim-start' | 'trim-end';

interface DragState {
  effectId: string;
  mode: DragMode;
  originClientX: number;
  originStart: number;
  originEnd: number;
  trackWidth: number;
}

function getBarColors(type: EffectType, selected: boolean): string {
  const ring = selected ? 'ring-1 ring-[#F2B705]' : '';
  switch (type) {
    case 'thunder':
      return `bg-purple-500/30 border-purple-400/60 text-purple-100 ${ring}`;
    case 'fire':
      return `bg-orange-500/30 border-orange-400/60 text-orange-100 ${ring}`;
    case 'water':
      return `bg-sky-500/30 border-sky-400/60 text-sky-100 ${ring}`;
    case 'ice':
      return `bg-cyan-400/25 border-cyan-300/60 text-cyan-100 ${ring}`;
    case 'energy':
      return `bg-amber-400/25 border-amber-300/60 text-amber-100 ${ring}`;
    case 'slash':
      return `bg-yellow-500/30 border-yellow-300/60 text-yellow-100 ${ring}`;
    case 'wind':
      return `bg-emerald-400/25 border-emerald-300/55 text-emerald-100 ${ring}`;
    case 'smoke':
      return `bg-slate-400/25 border-slate-300/50 text-slate-100 ${ring}`;
  }
}

export function TimelineTrack({
  effects,
  durationSec,
  currentTime,
  selectedEffectId,
  onSelectEffect,
  onUpdateTiming,
  onScrub,
}: TimelineTrackProps) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  if (effects.length === 0) return null;

  const playheadPct = Math.max(0, Math.min(100, (currentTime / Math.max(1, durationSec)) * 100));

  const startBarDrag = (
    event: PointerEvent<HTMLElement>,
    emitter: EffectEmitter,
    mode: DragMode
  ) => {
    event.stopPropagation();
    const trackEl = event.currentTarget.closest('[data-timeline-lane]') as HTMLElement | null;
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    if (rect.width <= 0) return;

    onSelectEffect(emitter.id);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragState({
      effectId: emitter.id,
      mode,
      originClientX: event.clientX,
      originStart: emitter.startPct,
      originEnd: emitter.endPct,
      trackWidth: rect.width,
    });
  };

  const handleBarMove = (event: PointerEvent<HTMLElement>) => {
    if (!dragState) return;
    const deltaPct = (event.clientX - dragState.originClientX) / dragState.trackWidth;
    const minSpan = 0.08;

    let nextStart = dragState.originStart;
    let nextEnd = dragState.originEnd;

    if (dragState.mode === 'move') {
      const span = dragState.originEnd - dragState.originStart;
      nextStart = Math.max(0, Math.min(1 - span, dragState.originStart + deltaPct));
      nextEnd = nextStart + span;
    } else if (dragState.mode === 'trim-start') {
      nextStart = Math.max(0, Math.min(dragState.originEnd - minSpan, dragState.originStart + deltaPct));
    } else if (dragState.mode === 'trim-end') {
      nextEnd = Math.min(1, Math.max(dragState.originStart + minSpan, dragState.originEnd + deltaPct));
    }

    onUpdateTiming(dragState.effectId, nextStart, nextEnd);
  };

  const handleBarEnd = (event: PointerEvent<HTMLElement>) => {
    if (!dragState) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if already released
    }
    setDragState(null);
  };

  const handleRulerClick = (event: PointerEvent<HTMLDivElement>) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    onScrub(frac * durationSec);
  };

  return (
    <div className="pt-3 pb-4 border-b border-[#222229] select-none">
      <div className="flex items-center justify-between gap-4 mb-2">
        <div className="flex items-center gap-2 text-xs text-[#8E8E9B]">
          <span className="font-medium text-[#D4D4DC]">Action Timing Tracks</span>
          <span aria-hidden="true">·</span>
          <span>Drag bars or edges to sequence hits &amp; elemental bursts</span>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-[#7D7D8A]">
          0.0s — {durationSec.toFixed(1)}s
        </span>
      </div>

      {/* Clickable time ruler */}
      <div
        ref={rulerRef}
        onPointerDown={handleRulerClick}
        className="relative h-5 mb-1.5 flex items-center justify-between text-[10px] font-mono tabular-nums text-[#6D6D7A] cursor-pointer border-b border-[#1E1E26]"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((mark) => (
          <span key={mark}>{(mark * durationSec).toFixed(1)}s</span>
        ))}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[#F2B705]"
          style={{ left: `${playheadPct}%` }}
        />
      </div>

      {/* Effect track rows */}
      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
        {effects.map((emitter) => {
          const isSelected = emitter.id === selectedEffectId;
          const leftPct = emitter.startPct * 100;
          const widthPct = Math.max(8, (emitter.endPct - emitter.startPct) * 100);
          const startSec = (emitter.startPct * durationSec).toFixed(1);
          const endSec = (emitter.endPct * durationSec).toFixed(1);

          return (
            <div
              key={emitter.id}
              data-timeline-lane
              className="relative h-7 rounded bg-[#101015] border border-[#1E1E26] overflow-hidden"
            >
              {/* Playhead indicator */}
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[#F2B705]/70 z-20"
                style={{ left: `${playheadPct}%` }}
              />

              {/* Draggable clip bar */}
              <div
                onPointerDown={(e) => startBarDrag(e, emitter, 'move')}
                onPointerMove={handleBarMove}
                onPointerUp={handleBarEnd}
                onPointerCancel={handleBarEnd}
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                }}
                className={`absolute top-0.5 bottom-0.5 rounded border flex items-center justify-between px-2 cursor-grab active:cursor-grabbing transition-opacity ${getBarColors(
                  emitter.type,
                  isSelected
                )} ${emitter.enabled ? 'opacity-100' : 'opacity-35'}`}
              >
                {/* Left trim handle */}
                <span
                  onPointerDown={(e) => startBarDrag(e, emitter, 'trim-start')}
                  onPointerMove={handleBarMove}
                  onPointerUp={handleBarEnd}
                  onPointerCancel={handleBarEnd}
                  title="Drag to adjust start time"
                  className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/30 rounded-l"
                />

                <span className="text-[11px] font-medium truncate pl-1">{emitter.label}</span>
                <span className="text-[10px] font-mono tabular-nums opacity-80 shrink-0 pl-2 pr-1">
                  {startSec}–{endSec}s
                </span>

                {/* Right trim handle */}
                <span
                  onPointerDown={(e) => startBarDrag(e, emitter, 'trim-end')}
                  onPointerMove={handleBarMove}
                  onPointerUp={handleBarEnd}
                  onPointerCancel={handleBarEnd}
                  title="Drag to adjust end time"
                  className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/30 rounded-r"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
