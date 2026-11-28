import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { Eye, EyeOff, Layers, ListOrdered } from 'lucide-react';
import { getEffectCatalogItem } from '../data/effectsCatalog';
import type { EffectEmitter, EffectType } from '../types';

interface TimelineTrackProps {
  effects: EffectEmitter[];
  durationSec: number;
  currentTime: number;
  selectedEffectId: string | null;
  beatSyncImpact: boolean;
  onSelectEffect: (id: string) => void;
  onToggleEffectEnabled: (id: string) => void;
  onUpdateTiming: (id: string, startPct: number, endPct: number) => void;
  onAutoStagger: () => void;
  onSyncAll: () => void;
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
  snapped: boolean;
}

function getBarColors(type: EffectType, selected: boolean): string {
  const ring = selected ? 'ring-1 ring-[#F2B705]' : '';
  const base = getEffectCatalogItem(type).timelineColors;
  return `${base} ${ring}`;
}

export function TimelineTrack({
  effects,
  durationSec,
  currentTime,
  selectedEffectId,
  beatSyncImpact,
  onSelectEffect,
  onToggleEffectEnabled,
  onUpdateTiming,
  onAutoStagger,
  onSyncAll,
  onScrub,
}: TimelineTrackProps) {
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  if (effects.length === 0) return null;

  const playheadFrac = Math.max(0, Math.min(1, currentTime / Math.max(1, durationSec)));
  const playheadPct = playheadFrac * 100;

  const snapToPlayhead = (val: number): { value: number; snapped: boolean } => {
    if (Math.abs(val - playheadFrac) < 0.018) {
      return { value: playheadFrac, snapped: true };
    }
    return { value: val, snapped: false };
  };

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
      snapped: false,
    });
  };

  const handleBarMove = (event: PointerEvent<HTMLElement>) => {
    if (!dragState) return;
    const deltaPct = (event.clientX - dragState.originClientX) / dragState.trackWidth;
    const minSpan = 0.08;

    let nextStart = dragState.originStart;
    let nextEnd = dragState.originEnd;
    let snapped = false;

    if (dragState.mode === 'move') {
      const span = dragState.originEnd - dragState.originStart;
      let rawStart = Math.max(0, Math.min(1 - span, dragState.originStart + deltaPct));
      const snapStart = snapToPlayhead(rawStart);
      if (snapStart.snapped && snapStart.value <= 1 - span) {
        rawStart = snapStart.value;
        snapped = true;
      }
      nextStart = rawStart;
      nextEnd = nextStart + span;
    } else if (dragState.mode === 'trim-start') {
      const rawStart = Math.max(
        0,
        Math.min(dragState.originEnd - minSpan, dragState.originStart + deltaPct)
      );
      const snapStart = snapToPlayhead(rawStart);
      nextStart =
        snapStart.snapped && snapStart.value <= dragState.originEnd - minSpan
          ? snapStart.value
          : rawStart;
      snapped = snapStart.snapped;
    } else if (dragState.mode === 'trim-end') {
      const rawEnd = Math.min(
        1,
        Math.max(dragState.originStart + minSpan, dragState.originEnd + deltaPct)
      );
      const snapEnd = snapToPlayhead(rawEnd);
      nextEnd =
        snapEnd.snapped && snapEnd.value >= dragState.originStart + minSpan
          ? snapEnd.value
          : rawEnd;
      snapped = snapEnd.snapped;
    }

    if (snapped !== dragState.snapped) {
      setDragState((prev) => (prev ? { ...prev, snapped } : null));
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

  // Cue marks for Beat-Sync impact entrances
  const beatCueFracs = beatSyncImpact
    ? effects
        .filter((e) => e.enabled && e.startPct > 0.015)
        .map((e) => ({ id: e.id, pct: e.startPct * 100 }))
    : [];

  return (
    <div className="pt-2.5 pb-3 border-b border-[#222229] select-none shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 text-xs text-[#8E8E9B]">
          <span className="font-medium text-[#D4D4DC]">Action Timing Tracks</span>
          <span aria-hidden="true">·</span>
          <span className="hidden sm:inline">
            Drag bars or edges to sequence hits (snaps to playhead)
          </span>
        </div>

        <div className="flex items-center gap-2">
          {effects.length > 1 && (
            <>
              <button
                type="button"
                onClick={onAutoStagger}
                title="Stagger effects into a dramatic 3-act sequence"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#181820] hover:bg-[#22222D] border border-[#2B2B36] text-[11px] font-medium text-[#D4D4DC] hover:text-[#F2B705] transition-colors whitespace-nowrap cursor-pointer"
              >
                <ListOrdered className="w-3 h-3" aria-hidden="true" />
                <span>Auto-Stagger</span>
              </button>
              <button
                type="button"
                onClick={onSyncAll}
                title="Reset all effects to full clip length"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#14141A] hover:bg-[#1E1E28] border border-[#24242F] text-[11px] text-[#8E8E9B] hover:text-[#F4F4F6] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Layers className="w-3 h-3" aria-hidden="true" />
                <span>Sync Full</span>
              </button>
            </>
          )}
          <span className="text-[11px] font-mono tabular-nums text-[#7D7D8A]">
            0.0s — {durationSec.toFixed(1)}s
          </span>
        </div>
      </div>

      {/* Clickable time ruler (aligned with lane offset for eye toggle) */}
      <div className="flex items-center gap-1.5 mb-1.5">
        <div className="w-6 shrink-0" aria-hidden="true" />
        <div
          ref={rulerRef}
          onPointerDown={handleRulerClick}
          className="relative flex-1 h-5 flex items-center justify-between text-[10px] font-mono tabular-nums text-[#6D6D7A] cursor-pointer border-b border-[#1E1E26]"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((mark) => (
            <span key={mark}>{(mark * durationSec).toFixed(1)}s</span>
          ))}
          {beatCueFracs.map((cue) => (
            <span
              key={cue.id}
              title="Beat-Sync Camera Punch cue"
              className="pointer-events-none absolute bottom-0 -translate-x-1/2 w-1.5 h-1.5 rotate-45 bg-[#F2B705]"
              style={{ left: `${cue.pct}%` }}
            />
          ))}
          <div
            className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-[#F2B705]"
            style={{ left: `${playheadPct}%` }}
          />
        </div>
      </div>

      {/* Effect track rows */}
      <div className="space-y-1.5 max-h-32 overflow-y-auto pr-0.5">
        {effects.map((emitter) => {
          const isSelected = emitter.id === selectedEffectId;
          const isDraggingThis = dragState?.effectId === emitter.id;
          const leftPct = emitter.startPct * 100;
          const widthPct = Math.max(8, (emitter.endPct - emitter.startPct) * 100);
          const startSec = (emitter.startPct * durationSec).toFixed(1);
          const endSec = (emitter.endPct * durationSec).toFixed(1);

          return (
            <div key={emitter.id} className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleEffectEnabled(emitter.id)}
                aria-label={emitter.enabled ? `Mute ${emitter.label}` : `Enable ${emitter.label}`}
                title={emitter.enabled ? `Hide ${emitter.label}` : `Show ${emitter.label}`}
                className={`w-6 h-7 shrink-0 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                  emitter.enabled
                    ? 'bg-[#14141A] border-[#24242F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                    : 'bg-[#0E0E12] border-[#1E1E26] text-[#52525E] hover:text-[#A1A1AF]'
                }`}
              >
                {emitter.enabled ? (
                  <Eye className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-3 h-3" aria-hidden="true" />
                )}
              </button>

              <div
                data-timeline-lane
                className="relative flex-1 h-7 rounded bg-[#101015] border border-[#1E1E26] overflow-hidden"
              >
                {/* Playhead indicator */}
                <div
                  className={`pointer-events-none absolute top-0 bottom-0 w-[1.5px] z-20 ${
                    isDraggingThis && dragState?.snapped ? 'bg-white' : 'bg-[#F2B705]/70'
                  }`}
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
                    className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/30 rounded-l"
                  />

                  <span className="text-[11px] font-medium truncate pl-1">{emitter.label}</span>
                  <span className="text-[10px] font-mono tabular-nums opacity-85 shrink-0 pl-2 pr-1">
                    {startSec}–{endSec}s
                  </span>

                  {/* Right trim handle */}
                  <span
                    onPointerDown={(e) => startBarDrag(e, emitter, 'trim-end')}
                    onPointerMove={handleBarMove}
                    onPointerUp={handleBarEnd}
                    onPointerCancel={handleBarEnd}
                    title="Drag to adjust end time"
                    className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/30 rounded-r"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
