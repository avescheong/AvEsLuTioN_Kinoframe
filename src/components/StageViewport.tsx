import { useEffect, useRef, useState } from 'react';
import type { DragEvent, PointerEvent } from 'react';
import {
  Cloud,
  Columns2,
  Crosshair,
  Download,
  Droplets,
  Eye,
  EyeOff,
  Flame,
  Loader2,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Snowflake,
  Sparkles,
  Swords,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  computeCameraTransform,
  frameToScreenNorm,
  getCanvasDimensions,
  renderMotionFrame,
  screenToFrameNorm,
} from '../engine/motionCanvas';
import type { CameraTransform } from '../engine/motionCanvas';
import { ProceduralSoundEngine } from '../engine/soundEngine';
import type {
  AspectRatio,
  EffectEmitter,
  EffectType,
  MotionSettings,
  RenderedClip,
  SourceImage,
  StudioMode,
} from '../types';
import { TimelineTrack } from './TimelineTrack';

interface StageViewportProps {
  selectedImages: SourceImage[];
  loadedElements: HTMLImageElement[];
  studioMode: StudioMode;
  motionSettings: MotionSettings;
  isPlaying: boolean;
  onTogglePlaying: () => void;
  showPins: boolean;
  onTogglePins: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  selectedEffectId: string | null;
  onSelectEffect: (id: string) => void;
  onMoveEffect: (id: string, x: number, y: number) => void;
  onUpdateEffectTiming: (id: string, startPct: number, endPct: number) => void;
  onToggleAudio: () => void;
  aiAspectRatio: AspectRatio;
  aiDurationLabel: string;
  activeClip: RenderedClip | null;
  onExitClipPreview: () => void;
  onUpdateFocalPoint: (x: number, y: number) => void;
  onFilesDropped: (files: FileList) => void;
  isRenderingLocal: boolean;
  localRenderProgress: number;
  onCancelLocalRender: () => void;
  isGeneratingAi: boolean;
}

function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function EffectPinIcon({ type }: { type: EffectType }) {
  const cls = 'w-3.5 h-3.5 shrink-0';
  switch (type) {
    case 'thunder':
      return <Zap className={`${cls} text-purple-300`} aria-hidden="true" />;
    case 'fire':
      return <Flame className={`${cls} text-orange-300`} aria-hidden="true" />;
    case 'water':
      return <Droplets className={`${cls} text-sky-300`} aria-hidden="true" />;
    case 'ice':
      return <Snowflake className={`${cls} text-cyan-200`} aria-hidden="true" />;
    case 'energy':
      return <Sparkles className={`${cls} text-amber-300`} aria-hidden="true" />;
    case 'slash':
      return <Swords className={`${cls} text-amber-200`} aria-hidden="true" />;
    case 'wind':
      return <Wind className={`${cls} text-emerald-200`} aria-hidden="true" />;
    case 'smoke':
      return <Cloud className={`${cls} text-slate-300`} aria-hidden="true" />;
  }
}

export function StageViewport({
  selectedImages,
  loadedElements,
  studioMode,
  motionSettings,
  isPlaying,
  onTogglePlaying,
  showPins,
  onTogglePins,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  selectedEffectId,
  onSelectEffect,
  onMoveEffect,
  onUpdateEffectTiming,
  onToggleAudio,
  aiAspectRatio,
  aiDurationLabel,
  activeClip,
  onExitClipPreview,
  onUpdateFocalPoint,
  onFilesDropped,
  isRenderingLocal,
  localRenderProgress,
  onCancelLocalRender,
  isGeneratingAi,
}: StageViewportProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [showFocalPicker, setShowFocalPicker] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplitX, setCompareSplitX] = useState(0.5);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [draggingEffectId, setDraggingEffectId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);

  const timeRef = useRef(0);
  const settingsRef = useRef(motionSettings);
  const elementsRef = useRef(loadedElements);
  const compareRef = useRef<number | null>(null);
  const isPlayingRef = useRef(isPlaying);
  const audioUnlockedRef = useRef(audioUnlocked);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const soundEngineRef = useRef<ProceduralSoundEngine | null>(null);

  const [liveCam, setLiveCam] = useState<CameraTransform>({
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
  });

  useEffect(() => {
    settingsRef.current = motionSettings;
  }, [motionSettings]);

  useEffect(() => {
    elementsRef.current = loadedElements;
  }, [loadedElements]);

  useEffect(() => {
    compareRef.current = compareMode ? compareSplitX : null;
  }, [compareMode, compareSplitX]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    audioUnlockedRef.current = audioUnlocked;
  }, [audioUnlocked]);

  // Dispose Web Audio engine on unmount
  useEffect(() => {
    return () => {
      soundEngineRef.current?.dispose();
      soundEngineRef.current = null;
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
    };
  }, []);

  const ensureLiveSoundEngine = async () => {
    if (typeof AudioContext === 'undefined') return;
    if (!audioCtxRef.current) {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      soundEngineRef.current = new ProceduralSoundEngine(ctx, ctx.destination);
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume().catch(() => {});
    }
    setAudioUnlocked(true);
  };

  const handleSoundButtonClick = async () => {
    if (!audioUnlocked) {
      await ensureLiveSoundEngine();
      if (!motionSettings.audioEnabled) {
        onToggleAudio();
      }
      return;
    }
    onToggleAudio();
  };

  const activeAspectRatio: AspectRatio = activeClip
    ? activeClip.aspectRatio
    : studioMode === 'browser'
      ? motionSettings.aspectRatio
      : aiAspectRatio;

  const { width: canvasW, height: canvasH } = getCanvasDimensions(motionSettings.aspectRatio);

  // Live 60fps preview animation loop + synced procedural stereo audio
  useEffect(() => {
    if (activeClip || studioMode !== 'browser') {
      soundEngineRef.current?.update(0, settingsRef.current, false);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSync = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const s = settingsRef.current;
      const imgs = elementsRef.current;
      const playing = isPlayingRef.current && !isRenderingLocal && imgs.length > 0;

      if (playing) {
        timeRef.current = (timeRef.current + dt) % Math.max(1, s.durationSec);
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const cam = renderMotionFrame(ctx, imgs, timeRef.current, s, compareRef.current);
          if (now - lastUiSync > 50) {
            setCurrentTime(timeRef.current);
            setLiveCam(cam);
            lastUiSync = now;
          }
        }
      }

      if (soundEngineRef.current && audioUnlockedRef.current) {
        soundEngineRef.current.update(timeRef.current, s, playing);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [activeClip, studioMode, isRenderingLocal, canvasW, canvasH]);

  // Immediate redraw when paused and settings/images/compare split change
  useEffect(() => {
    if (activeClip || studioMode !== 'browser') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cam = renderMotionFrame(
      ctx,
      loadedElements,
      timeRef.current,
      motionSettings,
      compareMode ? compareSplitX : null
    );
    setLiveCam(cam);
  }, [activeClip, studioMode, loadedElements, motionSettings, compareMode, compareSplitX]);

  const handleScrub = (nextSec: number) => {
    timeRef.current = nextSec;
    setCurrentTime(nextSec);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const cam = renderMotionFrame(
          ctx,
          loadedElements,
          nextSec,
          motionSettings,
          compareMode ? compareSplitX : null
        );
        setLiveCam(cam);
      }
    }
  };

  const handleRestart = () => {
    handleScrub(0);
    if (!isPlaying) {
      onTogglePlaying();
    }
  };

  const pointerToFrameCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const box = stageBoxRef.current;
    if (!box) return null;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const sx = (clientX - rect.left) / rect.width;
    const sy = (clientY - rect.top) / rect.height;
    const cam = computeCameraTransform(
      canvasW,
      canvasH,
      Math.max(0, Math.min(1, timeRef.current / Math.max(1, motionSettings.durationSec))),
      timeRef.current,
      motionSettings
    );
    return screenToFrameNorm(sx, sy, canvasW, canvasH, cam);
  };

  const handleStagePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const box = stageBoxRef.current;
    if (!box) return;

    if (compareMode) {
      const rect = box.getBoundingClientRect();
      const sx = Math.max(0.05, Math.min(0.95, (event.clientX - rect.left) / rect.width));
      event.currentTarget.setPointerCapture(event.pointerId);
      setDraggingSplit(true);
      setCompareSplitX(sx);
      return;
    }

    const coords = pointerToFrameCoords(event.clientX, event.clientY);
    if (!coords) return;

    if (showFocalPicker) {
      onUpdateFocalPoint(coords.x, coords.y);
      return;
    }

    if (showPins && selectedEffectId) {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDraggingEffectId(selectedEffectId);
      onMoveEffect(selectedEffectId, coords.x, coords.y);
    }
  };

  const handleStagePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingSplit) {
      const box = stageBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      const sx = Math.max(0.05, Math.min(0.95, (event.clientX - rect.left) / rect.width));
      setCompareSplitX(sx);
      return;
    }

    if (!draggingEffectId) return;
    const coords = pointerToFrameCoords(event.clientX, event.clientY);
    if (!coords) return;
    onMoveEffect(draggingEffectId, coords.x, coords.y);
  };

  const handleStagePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingSplit) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore
      }
      setDraggingSplit(false);
    }
    if (draggingEffectId) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore
      }
      setDraggingEffectId(null);
    }
  };

  const handlePinPointerDown = (event: PointerEvent<HTMLButtonElement>, emitter: EffectEmitter) => {
    event.stopPropagation();
    onSelectEffect(emitter.id);
    if (stageBoxRef.current) {
      stageBoxRef.current.setPointerCapture(event.pointerId);
    }
    setDraggingEffectId(emitter.id);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      onFilesDropped(event.dataTransfer.files);
    }
  };

  const primaryImage = selectedImages[0];
  const headerTitle = activeClip
    ? activeClip.title
    : primaryImage
      ? primaryImage.name
      : 'No image selected';

  const enabledEffectCount = motionSettings.effects.filter((e) => e.enabled).length;

  const headerMeta = activeClip
    ? `${activeClip.aspectRatio} · ${activeClip.durationLabel} · ${activeClip.resolutionLabel} · ${
        activeClip.source === 'ai'
          ? 'Gemini Omni Flash'
          : activeClip.hasAudio
            ? 'Local WebM + Audio'
            : 'Local WebM'
      }`
    : studioMode === 'browser'
      ? `${motionSettings.aspectRatio} · ${motionSettings.durationSec}s · ${canvasW}×${canvasH} · ${enabledEffectCount} ${
          enabledEffectCount === 1 ? 'effect' : 'effects'
        }`
      : `${aiAspectRatio} · ${aiDurationLabel} · ${selectedImages.length} ${
          selectedImages.length === 1 ? 'frame' : 'frames'
        }`;

  const isLiveSoundActive = audioUnlocked && motionSettings.audioEnabled;

  return (
    <section
      className="flex flex-col flex-1 min-h-0"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Clean unboxed monitor metadata header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#222229]">
        <div className="min-w-0">
          <h1 className="text-base font-semibold tracking-tight text-[#F4F4F6] truncate">
            {headerTitle}
          </h1>
          <p className="text-xs font-mono tabular-nums text-[#8E8E9B] mt-0.5">{headerMeta}</p>
        </div>

        <div className="flex items-center gap-2 text-xs shrink-0 flex-wrap">
          {activeClip ? (
            <>
              <a
                href={activeClip.videoUrl}
                download={`${activeClip.title.replace(/\.[^.]+$/, '')}_${activeClip.aspectRatio.replace(':', 'x')}.${
                  activeClip.mimeType.includes('mp4') ? 'mp4' : 'webm'
                }`}
                className="inline-flex items-center gap-1.5 text-[#F2B705] hover:text-[#F7C734] font-medium transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Video</span>
              </a>
              <button
                type="button"
                onClick={onExitClipPreview}
                className="inline-flex items-center gap-1.5 text-[#A1A1AF] hover:text-[#F4F4F6] transition-colors whitespace-nowrap cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to Stage</span>
              </button>
            </>
          ) : (
            studioMode === 'browser' && (
              <>
                <div className="flex items-center gap-1 mr-1">
                  <button
                    type="button"
                    onClick={onUndo}
                    disabled={!canUndo}
                    title="Undo (Ctrl/Cmd+Z)"
                    aria-label="Undo"
                    className="p-1.5 rounded-md border border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={onRedo}
                    disabled={!canRedo}
                    title="Redo (Ctrl/Cmd+Shift+Z)"
                    aria-label="Redo"
                    className="p-1.5 rounded-md border border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCompareMode((prev) => !prev);
                    setShowFocalPicker(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    compareMode
                      ? 'bg-[#F2B705]/15 text-[#F2B705] border border-[#F2B705]/40'
                      : 'text-[#A1A1AF] hover:text-[#F4F4F6] border border-[#27272F]'
                  }`}
                >
                  <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Compare</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onTogglePins();
                    setShowFocalPicker(false);
                    setCompareMode(false);
                  }}
                  title="Toggle effect pins (H)"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    showPins && !showFocalPicker && !compareMode
                      ? 'bg-[#1D1D25] text-[#F4F4F6] border border-[#32323E]'
                      : 'text-[#A1A1AF] hover:text-[#F4F4F6] border border-[#27272F]'
                  }`}
                >
                  {showPins ? (
                    <Eye className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{showPins ? 'Pins' : 'Hidden'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowFocalPicker((prev) => !prev);
                    setCompareMode(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    showFocalPicker
                      ? 'bg-[#F2B705]/15 text-[#F2B705] border border-[#F2B705]/40'
                      : 'text-[#A1A1AF] hover:text-[#F4F4F6] border border-[#27272F]'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{showFocalPicker ? 'Aiming' : 'Camera Aim'}</span>
                </button>
              </>
            )
          )}
        </div>
      </div>

      {/* Main Darkroom Viewport */}
      <div className="relative flex-1 min-h-[320px] lg:min-h-[420px] my-3.5 rounded-xl bg-[#050507] border border-[#222229] flex items-center justify-center overflow-hidden p-4">
        {isDraggingFile && (
          <div className="absolute inset-3 z-20 rounded-lg border-2 border-dashed border-[#F2B705] bg-[#0A0A0C]/90 flex flex-col items-center justify-center gap-2 pointer-events-none">
            <Upload className="w-7 h-7 text-[#F2B705]" aria-hidden="true" />
            <p className="text-sm font-medium text-[#F4F4F6]">Drop images to add to filmstrip</p>
          </div>
        )}

        {activeClip ? (
          <div
            className={`relative w-full h-full flex items-center justify-center ${
              activeAspectRatio === '9:16' ? 'max-w-[340px]' : 'max-w-full'
            }`}
          >
            <video
              key={activeClip.id}
              src={activeClip.videoUrl}
              controls
              autoPlay
              loop
              playsInline
              className="max-h-[480px] w-full rounded-lg bg-black object-contain"
              style={{
                aspectRatio: activeAspectRatio === '16:9' ? '16 / 9' : '9 / 16',
              }}
            />
          </div>
        ) : selectedImages.length === 0 ? (
          <div className="text-center max-w-sm px-6">
            <Upload className="w-8 h-8 text-[#636370] mx-auto mb-3" aria-hidden="true" />
            <p className="text-sm font-medium text-[#F4F4F6]">Drop an image here to start animating</p>
            <p className="text-xs text-[#8E8E9B] mt-1.5 leading-relaxed">
              Upload any JPG, PNG, or WebP action photo or illustration to place elemental effects and export video.
            </p>
          </div>
        ) : studioMode === 'ai' ? (
          <div
            className={`relative overflow-hidden rounded-lg bg-black border border-[#25252D] transition-all duration-200 ${
              aiAspectRatio === '9:16' ? 'h-full max-h-[480px] aspect-[9/16]' : 'w-full max-w-[820px] aspect-video'
            }`}
          >
            {primaryImage && (
              <img
                src={primaryImage.url}
                alt={primaryImage.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#F4F4F6] truncate">
                  Starting frame · {primaryImage?.name}
                </p>
                <p className="text-xs text-[#C2C2CE] mt-0.5">
                  {selectedImages.length > 1
                    ? `${selectedImages.length} storyboard reference frames selected`
                    : 'Ready to animate with Gemini Omni Flash'}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#F2B705] shrink-0">
                {aiAspectRatio}
              </span>
            </div>
          </div>
        ) : (
          <div
            ref={stageBoxRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
            className={`relative overflow-hidden rounded-lg bg-black border border-[#25252D] select-none touch-none ${
              motionSettings.aspectRatio === '9:16'
                ? 'h-full max-h-[480px] aspect-[9/16]'
                : 'w-full max-w-[840px] aspect-video'
            } ${
              compareMode
                ? 'cursor-ew-resize'
                : showFocalPicker || (showPins && selectedEffectId)
                  ? 'cursor-crosshair'
                  : 'cursor-default'
            }`}
          >
            <canvas
              ref={canvasRef}
              width={canvasW}
              height={canvasH}
              className="w-full h-full block pointer-events-none"
            />

            {/* Before / After Wipe Handle */}
            {compareMode && (
              <div
                className="pointer-events-none absolute top-0 bottom-0 z-20"
                style={{ left: `${compareSplitX * 100}%` }}
              >
                <div className="absolute inset-y-0 -left-[1px] w-[2px] bg-[#F2B705]" />
                <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-[#0A0A0C]/90 border border-[#F2B705] flex items-center justify-center text-[#F2B705]">
                  <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
                <span className="absolute top-3 right-3 px-2 py-0.5 rounded bg-black/75 text-[11px] font-medium text-[#D4D4DC] whitespace-nowrap">
                  Original
                </span>
                <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-black/75 text-[11px] font-medium text-[#F2B705] whitespace-nowrap">
                  Animated VFX
                </span>
              </div>
            )}

            {/* Draggable Effect Placement Pins */}
            {showPins &&
              !showFocalPicker &&
              !compareMode &&
              motionSettings.effects
                .filter((emitter) => emitter.enabled)
                .map((emitter) => {
                  const pos = frameToScreenNorm(emitter.x, emitter.y, canvasW, canvasH, liveCam);
                  const isSelected = emitter.id === selectedEffectId;
                  const isDragging = emitter.id === draggingEffectId;

                  return (
                    <button
                      key={emitter.id}
                      type="button"
                      onPointerDown={(e) => handlePinPointerDown(e, emitter)}
                      aria-label={`Drag to move ${emitter.label}`}
                      title={`Drag to move ${emitter.label}`}
                      style={{
                        left: `${pos.x * 100}%`,
                        top: `${pos.y * 100}%`,
                      }}
                      className={`group absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 rounded-full transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705] ${
                        isDragging ? 'cursor-grabbing z-20' : 'cursor-grab z-10'
                      } ${
                        isSelected
                          ? 'px-2.5 py-1 bg-[#0A0A0C]/90 border border-[#F2B705] text-[#F4F4F6] shadow-[0_0_0_3px_rgba(242,183,5,0.18)]'
                          : 'p-1.5 bg-[#0A0A0C]/75 hover:bg-[#0A0A0C]/90 border border-white/25 hover:border-white/60 text-[#D4D4DC]'
                      }`}
                    >
                      <EffectPinIcon type={emitter.type} />
                      {isSelected && (
                        <span className="text-[11px] font-medium whitespace-nowrap pr-0.5">
                          {emitter.label}
                        </span>
                      )}
                    </button>
                  );
                })}

            {/* Camera Focal Point Reticle */}
            {showFocalPicker && (
              <div
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${motionSettings.focalX * 100}%`,
                  top: `${motionSettings.focalY * 100}%`,
                }}
              >
                <div className="w-9 h-9 rounded-full border border-[#F2B705] flex items-center justify-center bg-[#F2B705]/10">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#F2B705]" />
                </div>
              </div>
            )}

            {/* Quiet placement hint */}
            {showPins && !showFocalPicker && !compareMode && motionSettings.effects.length > 0 && (
              <div className="pointer-events-none absolute bottom-2.5 left-3 px-2.5 py-1 rounded bg-black/65 text-[11px] text-[#D4D4DC]">
                Drag any pin or click frame to place · Space to play · H to hide pins
              </div>
            )}
          </div>
        )}

        {/* Local Render Overlay */}
        {isRenderingLocal && (
          <div className="absolute inset-0 z-30 bg-[#0A0A0C]/85 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center">
            <Loader2 className="w-7 h-7 text-[#F2B705] animate-spin mb-3" aria-hidden="true" />
            <p className="text-sm font-medium text-[#F4F4F6]">
              Rendering local WebM video ({canvasW}×{canvasH})
              {motionSettings.audioEnabled ? ' with stereo VFX audio' : ''}
            </p>
            <p className="text-xs font-mono tabular-nums text-[#A1A1AF] mt-1">
              {localRenderProgress}% complete · {motionSettings.durationSec}s at 30 fps
            </p>
            <div className="w-60 h-1.5 bg-[#222229] rounded-full overflow-hidden mt-4">
              <div
                className="h-full bg-[#F2B705] transition-all duration-100"
                style={{ width: `${localRenderProgress}%` }}
              />
            </div>
            <button
              type="button"
              onClick={onCancelLocalRender}
              className="mt-4 text-xs text-[#A1A1AF] hover:text-[#F4F4F6] underline underline-offset-4 cursor-pointer"
            >
              Cancel render
            </button>
          </div>
        )}

        {/* AI Generation Overlay */}
        {isGeneratingAi && (
          <div className="absolute inset-0 z-30 bg-[#0A0A0C]/85 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center">
            <Loader2 className="w-7 h-7 text-[#F2B705] animate-spin mb-3" aria-hidden="true" />
            <p className="text-sm font-medium text-[#F4F4F6]">
              Generating video with gemini-omni-1.2-flash
            </p>
            <p className="text-xs text-[#A1A1AF] mt-1 max-w-xs">
              This typically takes 30–90 seconds depending on duration and resolution.
            </p>
          </div>
        )}
      </div>

      {/* Live Timeline Transport Controls + Multi-Track Action Timeline */}
      {!activeClip && studioMode === 'browser' && selectedImages.length > 0 && (
        <>
          <div className="flex items-center gap-3 pb-3 border-b border-[#222229]">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onTogglePlaying}
                title="Play / Pause (Space)"
                aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
                className="w-9 h-9 rounded-md bg-[#18181E] hover:bg-[#23232C] border border-[#2A2A34] flex items-center justify-center text-[#F4F4F6] transition-colors cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                title="Restart timeline"
                aria-label="Restart preview"
                className="w-9 h-9 rounded-md bg-[#141419] hover:bg-[#1E1E26] border border-[#24242E] flex items-center justify-center text-[#A1A1AF] hover:text-[#F4F4F6] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleSoundButtonClick}
                title={
                  isLiveSoundActive
                    ? 'Mute live VFX sound'
                    : 'Enable live stereo VFX sound (also baked into export)'
                }
                aria-label={isLiveSoundActive ? 'Mute live VFX sound' : 'Enable live VFX sound'}
                className={`inline-flex items-center gap-1.5 h-9 px-2.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isLiveSoundActive
                    ? 'bg-[#F2B705]/15 border-[#F2B705]/45 text-[#F2B705]'
                    : 'bg-[#141419] hover:bg-[#1E1E26] border-[#24242E] text-[#A1A1AF] hover:text-[#F4F4F6]'
                }`}
              >
                {isLiveSoundActive ? (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {isLiveSoundActive ? 'SFX Live' : 'Hear SFX'}
                </span>
              </button>
            </div>

            <input
              type="range"
              min={0}
              max={motionSettings.durationSec}
              step={0.05}
              value={Math.min(currentTime, motionSettings.durationSec)}
              onChange={(e) => handleScrub(Number(e.target.value))}
              aria-label="Timeline scrubber"
              className="studio-slider flex-1"
            />

            <div className="text-xs font-mono tabular-nums text-[#A1A1AF] whitespace-nowrap shrink-0">
              <span className="text-[#F4F4F6]">{formatTimecode(currentTime)}</span>
              <span className="mx-1 text-[#52525E]">/</span>
              <span>{formatTimecode(motionSettings.durationSec)}</span>
            </div>
          </div>

          <TimelineTrack
            effects={motionSettings.effects}
            durationSec={motionSettings.durationSec}
            currentTime={currentTime}
            selectedEffectId={selectedEffectId}
            onSelectEffect={onSelectEffect}
            onUpdateTiming={onUpdateEffectTiming}
            onScrub={handleScrub}
          />
        </>
      )}
    </section>
  );
}
