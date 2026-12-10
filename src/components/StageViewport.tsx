import { useEffect, useRef, useState } from 'react';
import type { DragEvent, PointerEvent } from 'react';
import {
  Camera,
  ChevronDown,
  Columns2,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import { getEffectCatalogItem } from '../data/effectsCatalog';
import {
  computeCameraTransform,
  frameToScreenNorm,
  getCanvasDimensions,
  renderMotionFrame,
  screenToFrameNorm,
} from '../engine/motionCanvas';
import type { CameraTransform } from '../engine/motionCanvas';
import type { SceneAnalysis } from '../engine/sceneAnalyzer';
import { ProceduralSoundEngine } from '../engine/soundEngine';
import type {
  AspectRatio,
  AutoStageStyle,
  EffectEmitter,
  MotionSettings,
  RenderedClip,
  SourceImage,
  StudioMode,
} from '../types';
import { EffectIcon } from './EffectIcon';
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
  onRotateEffect: (id: string, rotation: number) => void;
  onToggleEffectEnabled: (id: string) => void;
  onUpdateEffectTiming: (id: string, startPct: number, endPct: number) => void;
  onAutoStaggerEffects: () => void;
  onSyncAllEffects: () => void;
  onAutoStage: (style: AutoStageStyle) => SceneAnalysis | null;
  onCaptureSnapshot: (timeSec: number) => void;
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

const AUTO_STAGE_STYLES: Array<{
  id: AutoStageStyle;
  title: string;
  desc: string;
}> = [
  {
    id: 'anime-powerup',
    title: 'Anime Power-Up',
    desc: 'Super Aura → Eye Glint → Ki Wave → Impact Hit',
  },
  {
    id: 'boss-clash',
    title: 'Boss Clash',
    desc: 'Gravity Thunder → Gaze Laser Eyes → Shockwave',
  },
  {
    id: 'arcane-ritual',
    title: 'Arcane Ritual',
    desc: 'Summoning Rune → Spirit Core → Sakura Drift',
  },
  {
    id: 'cinema-trailer',
    title: 'Cinema Trailer',
    desc: 'Light Shafts → Anamorphic Flare → Ember Rain',
  },
];

function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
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
  onRotateEffect,
  onToggleEffectEnabled,
  onUpdateEffectTiming,
  onAutoStaggerEffects,
  onSyncAllEffects,
  onAutoStage,
  onCaptureSnapshot,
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
  const autoStageMenuRef = useRef<HTMLDivElement | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [showFocalPicker, setShowFocalPicker] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplitX, setCompareSplitX] = useState(0.5);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [draggingFocal, setDraggingFocal] = useState(false);
  const [draggingEffectId, setDraggingEffectId] = useState<string | null>(null);
  const [aimingEffectId, setAimingEffectId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);

  // Director Auto-Stage UI & live hotspot scan visualization
  const [autoStageMenuOpen, setAutoStageMenuOpen] = useState(false);
  const [scanOverlay, setScanOverlay] = useState<SceneAnalysis | null>(null);
  const scanTimerRef = useRef<number | null>(null);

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

  // Close Auto-Stage popover on outside click
  useEffect(() => {
    if (!autoStageMenuOpen) return;
    const onPointerDown = (e: globalThis.PointerEvent) => {
      if (autoStageMenuRef.current && !autoStageMenuRef.current.contains(e.target as Node)) {
        setAutoStageMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [autoStageMenuOpen]);

  // Dispose Web Audio engine & scan timer on unmount
  useEffect(() => {
    return () => {
      if (scanTimerRef.current !== null) {
        window.clearTimeout(scanTimerRef.current);
      }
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

  const handlePlayToggleClick = () => {
    if (!audioUnlocked && motionSettings.audioEnabled) {
      void ensureLiveSoundEngine();
    }
    onTogglePlaying();
  };

  const activeAspectRatio: AspectRatio = activeClip
    ? activeClip.aspectRatio
    : studioMode === 'browser'
      ? motionSettings.aspectRatio
      : aiAspectRatio;

  // Keep live preview canvas crisp at 720p while export honors exportResolution
  const { width: canvasW, height: canvasH } = getCanvasDimensions(motionSettings.aspectRatio, '720p');
  const exportDims = getCanvasDimensions(
    motionSettings.aspectRatio,
    motionSettings.exportResolution ?? '720p'
  );

  // Live 60fps preview animation loop + synced procedural stereo audio
  // Automatically suspends when tab is hidden or stage is scrolled off-screen (Modern Web Guidance)
  useEffect(() => {
    if (activeClip || studioMode !== 'browser') {
      soundEngineRef.current?.update(0, settingsRef.current, false);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSync = 0;
    let isTabVisible = !document.hidden;
    let isInViewport = true;

    const frame = (now: number) => {
      if (!isTabVisible || !isInViewport) {
        rafId = 0;
        if (soundEngineRef.current && audioUnlockedRef.current) {
          soundEngineRef.current.update(timeRef.current, settingsRef.current, false);
        }
        return;
      }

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

    const scheduleIfActive = () => {
      if (isTabVisible && isInViewport && rafId === 0) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(frame);
      } else if ((!isTabVisible || !isInViewport) && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        if (soundEngineRef.current && audioUnlockedRef.current) {
          soundEngineRef.current.update(timeRef.current, settingsRef.current, false);
        }
      }
    };

    const handleVisibility = () => {
      isTabVisible = !document.hidden;
      scheduleIfActive();
    };

    document.addEventListener('visibilitychange', handleVisibility);

    let observer: IntersectionObserver | null = null;
    const observedNode = stageBoxRef.current;
    if (observedNode && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            isInViewport = entry.isIntersecting;
            scheduleIfActive();
          }
        },
        { rootMargin: '120px' }
      );
      observer.observe(observedNode);
    }

    scheduleIfActive();
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      observer?.disconnect();
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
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
    if (!audioUnlocked && motionSettings.audioEnabled) {
      void ensureLiveSoundEngine();
    }
    handleScrub(0);
    if (!isPlaying) {
      onTogglePlaying();
    }
  };

  const handleRunAutoStage = (style: AutoStageStyle) => {
    setAutoStageMenuOpen(false);
    setCompareMode(false);
    setShowFocalPicker(false);
    if (!audioUnlocked && motionSettings.audioEnabled) {
      void ensureLiveSoundEngine();
    }
    const analysis = onAutoStage(style);
    handleScrub(0);
    if (!isPlaying) {
      onTogglePlaying();
    }
    if (analysis) {
      setScanOverlay(analysis);
      if (scanTimerRef.current !== null) {
        window.clearTimeout(scanTimerRef.current);
      }
      scanTimerRef.current = window.setTimeout(() => {
        setScanOverlay(null);
        scanTimerRef.current = null;
      }, 1500);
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

  const computeAimAngleFromPointer = (
    clientX: number,
    clientY: number,
    emitter: EffectEmitter
  ): number | null => {
    const box = stageBoxRef.current;
    if (!box) return null;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const pinScreen = frameToScreenNorm(emitter.x, emitter.y, canvasW, canvasH, liveCam);
    const pinPxX = rect.left + pinScreen.x * rect.width;
    const pinPxY = rect.top + pinScreen.y * rect.height;
    const rawRad = Math.atan2(clientY - pinPxY, clientX - pinPxX) - liveCam.rotation;
    let deg = Math.round((rawRad * 180) / Math.PI);
    while (deg > 180) deg -= 360;
    while (deg < -180) deg += 360;
    return deg;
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
      event.currentTarget.setPointerCapture(event.pointerId);
      setDraggingFocal(true);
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

    if (draggingFocal) {
      const coords = pointerToFrameCoords(event.clientX, event.clientY);
      if (coords) onUpdateFocalPoint(coords.x, coords.y);
      return;
    }

    if (aimingEffectId) {
      const emitter = motionSettings.effects.find((e) => e.id === aimingEffectId);
      if (!emitter) return;
      const nextAngle = computeAimAngleFromPointer(event.clientX, event.clientY, emitter);
      if (nextAngle !== null) {
        onRotateEffect(aimingEffectId, nextAngle);
      }
      return;
    }

    if (!draggingEffectId) return;
    const coords = pointerToFrameCoords(event.clientX, event.clientY);
    if (!coords) return;
    onMoveEffect(draggingEffectId, coords.x, coords.y);
  };

  const handleStagePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (draggingSplit || draggingFocal || draggingEffectId || aimingEffectId) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore
      }
    }
    setDraggingSplit(false);
    setDraggingFocal(false);
    setDraggingEffectId(null);
    setAimingEffectId(null);
  };

  const handlePinPointerDown = (event: PointerEvent<HTMLButtonElement>, emitter: EffectEmitter) => {
    event.stopPropagation();
    onSelectEffect(emitter.id);
    if (stageBoxRef.current) {
      stageBoxRef.current.setPointerCapture(event.pointerId);
    }
    setDraggingEffectId(emitter.id);
  };

  const handleAimPointerDown = (event: PointerEvent<HTMLButtonElement>, emitter: EffectEmitter) => {
    event.stopPropagation();
    onSelectEffect(emitter.id);
    if (stageBoxRef.current) {
      stageBoxRef.current.setPointerCapture(event.pointerId);
    }
    setAimingEffectId(emitter.id);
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
  const exportFps = motionSettings.exportFps ?? 30;

  const headerMeta = activeClip
    ? `${activeClip.aspectRatio} · ${activeClip.durationLabel} · ${activeClip.resolutionLabel} · ${
        activeClip.source === 'ai'
          ? 'Gemini Omni Flash'
          : activeClip.hasAudio
            ? 'Local WebM + Audio'
            : 'Local WebM'
      }`
    : studioMode === 'browser'
      ? `${motionSettings.aspectRatio} · ${motionSettings.durationSec}s · ${exportDims.width}×${exportDims.height} · ${exportFps} fps · ${enabledEffectCount} ${
          enabledEffectCount === 1 ? 'effect' : 'effects'
        }`
      : `${aiAspectRatio} · ${aiDurationLabel} · ${selectedImages.length} ${
          selectedImages.length === 1 ? 'frame' : 'frames'
        }`;

  const isLiveSoundActive = audioUnlocked && motionSettings.audioEnabled;

  // Selected emitter geometry for Aim Handle & Gravity Tether
  const selectedEmitter =
    showPins && !showFocalPicker && !compareMode
      ? motionSettings.effects.find((e) => e.id === selectedEffectId && e.enabled) ?? null
      : null;
  const selectedIsDirectional = selectedEmitter
    ? Boolean(getEffectCatalogItem(selectedEmitter.type).directional)
    : false;
  const selectedPinScreen = selectedEmitter
    ? frameToScreenNorm(selectedEmitter.x, selectedEmitter.y, canvasW, canvasH, liveCam)
    : null;
  const focalScreen = frameToScreenNorm(
    motionSettings.focalX,
    motionSettings.focalY,
    canvasW,
    canvasH,
    liveCam
  );

  // Aim handle offset in percentage of container (accounting for aspect ratio)
  let aimTipPct: { x: number; y: number } | null = null;
  if (selectedEmitter && selectedIsDirectional && selectedPinScreen) {
    const totalRot = liveCam.rotation + (selectedEmitter.rotation * Math.PI) / 180;
    const armLenPx = Math.min(canvasW, canvasH) * 0.14;
    const tipX = selectedPinScreen.x + (Math.cos(totalRot) * armLenPx) / canvasW;
    const tipY = selectedPinScreen.y + (Math.sin(totalRot) * armLenPx) / canvasH;
    aimTipPct = {
      x: Math.max(0.03, Math.min(0.97, tipX)),
      y: Math.max(0.03, Math.min(0.97, tipY)),
    };
  }

  return (
    <section
      className="flex flex-col shrink-0"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Clean unboxed monitor metadata header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#222229] shrink-0">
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#F2B705] hover:bg-[#F7C734] text-[#0A0A0C] font-semibold transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Video</span>
              </a>
              <button
                type="button"
                onClick={onExitClipPreview}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#2B2B36] text-[#D4D4DC] hover:text-[#F4F4F6] transition-colors whitespace-nowrap cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to Stage</span>
              </button>
            </>
          ) : (
            studioMode === 'browser' && (
              <>
                {/* BOLD INNOVATION: Director Auto-Stage Scene Choreographer */}
                <div ref={autoStageMenuRef} className="relative">
                  <button
                    type="button"
                    disabled={loadedElements.length === 0}
                    onClick={() => setAutoStageMenuOpen((open) => !open)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#2563EB]/20 hover:bg-[#2563EB]/30 text-[#93C5FD] border border-[#60A5FA]/45 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
                    <span>Auto-Stage</span>
                    <ChevronDown className="w-3 h-3 opacity-80" aria-hidden="true" />
                  </button>

                  {autoStageMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Director Auto-Stage choreography styles"
                      className="absolute right-0 mt-1.5 w-72 z-40 rounded-lg bg-[#14141B] border border-[#2D2D3A] shadow-2xl p-2 space-y-1"
                    >
                      <div className="px-2 py-1.5 border-b border-[#22222C]">
                        <p className="text-xs font-semibold text-[#F4F4F6]">
                          Director Auto-Stage
                        </p>
                        <p className="text-[11px] text-[#8E8E9B] mt-0.5 leading-snug">
                          Scans your image for energy hotspots &amp; gaze focus, then choreographs a 3-act sequence.
                        </p>
                      </div>
                      {AUTO_STAGE_STYLES.map((style) => (
                        <button
                          key={style.id}
                          type="button"
                          role="menuitem"
                          onClick={() => handleRunAutoStage(style.id)}
                          className="w-full text-left px-2.5 py-2 rounded-md hover:bg-[#1E1E29] transition-colors cursor-pointer group"
                        >
                          <div className="text-xs font-semibold text-[#F4F4F6] group-hover:text-[#F2B705] transition-colors">
                            {style.title}
                          </div>
                          <div className="text-[11px] text-[#8E8E9B] mt-0.5 leading-tight">
                            {style.desc}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1">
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
      <div className="relative h-[340px] sm:h-[400px] lg:h-[420px] xl:h-[450px] my-3 rounded-xl bg-[#050507] border border-[#222229] flex items-center justify-center overflow-hidden p-3 sm:p-4">
        {isDraggingFile && (
          <div className="absolute inset-3 z-20 rounded-lg border-2 border-dashed border-[#F2B705] bg-[#0A0A0C]/90 flex flex-col items-center justify-center gap-2 pointer-events-none">
            <Upload className="w-7 h-7 text-[#F2B705]" aria-hidden="true" />
            <p className="text-sm font-medium text-[#F4F4F6]">Drop images to add to filmstrip</p>
          </div>
        )}

        {activeClip ? (
          <div
            className={`relative w-full h-full flex items-center justify-center ${
              activeAspectRatio === '9:16' ? 'max-w-[260px]' : 'max-w-full'
            }`}
          >
            <video
              key={activeClip.id}
              src={activeClip.videoUrl}
              controls
              autoPlay
              loop
              playsInline
              className="max-h-full w-full rounded-lg bg-black object-contain"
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
              Upload any JPG, PNG, or WebP action photo or illustration to place effects and export video.
            </p>
          </div>
        ) : studioMode === 'ai' ? (
          <div
            className={`relative overflow-hidden rounded-lg bg-black border border-[#25252D] transition-all duration-200 ${
              aiAspectRatio === '9:16'
                ? 'h-full aspect-[9/16]'
                : 'h-full max-w-full aspect-video'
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
                ? 'h-full aspect-[9/16]'
                : 'h-full max-w-full aspect-video'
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

            {/* Director Auto-Stage Visual Hotspot Lock Overlay */}
            {scanOverlay && (
              <div className="pointer-events-none absolute inset-0 z-25">
                {[
                  scanOverlay.energyPrimary,
                  scanOverlay.energySecondary,
                  scanOverlay.eyeAnchor,
                ].map((pt) => {
                  const sPos = frameToScreenNorm(pt.x, pt.y, canvasW, canvasH, liveCam);
                  return (
                    <div
                      key={pt.label}
                      style={{ left: `${sPos.x * 100}%`, top: `${sPos.y * 100}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                    >
                      <div className="w-10 h-10 rounded-full border border-[#60A5FA] bg-[#60A5FA]/15 flex items-center justify-center">
                        <div className="w-2 h-2 rounded-full bg-[#F2B705]" />
                      </div>
                      <span className="mt-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-[#93C5FD] whitespace-nowrap">
                        {pt.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* SVG Vector Guides: Gravity Tether + Directional Aim Ray */}
            {selectedEmitter && selectedPinScreen && (
              <svg
                className="pointer-events-none absolute inset-0 w-full h-full z-10"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {(selectedEmitter.particleGravity ?? 0) > 0 && (
                  <>
                    <line
                      x1={selectedPinScreen.x * 100}
                      y1={selectedPinScreen.y * 100}
                      x2={focalScreen.x * 100}
                      y2={focalScreen.y * 100}
                      stroke="rgba(242, 183, 5, 0.55)"
                      strokeWidth="0.35"
                      strokeDasharray="1.2 1.2"
                    />
                    <circle
                      cx={focalScreen.x * 100}
                      cy={focalScreen.y * 100}
                      r="1.1"
                      fill="none"
                      stroke="rgba(242, 183, 5, 0.75)"
                      strokeWidth="0.35"
                    />
                  </>
                )}

                {aimTipPct && (
                  <line
                    x1={selectedPinScreen.x * 100}
                    y1={selectedPinScreen.y * 100}
                    x2={aimTipPct.x * 100}
                    y2={aimTipPct.y * 100}
                    stroke="rgba(96, 165, 250, 0.85)"
                    strokeWidth="0.45"
                    strokeDasharray="1.5 1"
                  />
                )}
              </svg>
            )}

            {/* Draggable On-Canvas Aim Handle for directional beams/slashes */}
            {selectedEmitter && aimTipPct && (
              <button
                type="button"
                onPointerDown={(e) => handleAimPointerDown(e, selectedEmitter)}
                aria-label={`Drag to aim ${selectedEmitter.label}`}
                title="Drag to aim direction"
                style={{
                  left: `${aimTipPct.x * 100}%`,
                  top: `${aimTipPct.y * 100}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-1 rounded-full border transition-transform cursor-grab active:cursor-grabbing ${
                  aimingEffectId === selectedEmitter.id
                    ? 'px-2 py-0.5 bg-[#2563EB] border-white text-white scale-105'
                    : 'w-5 h-5 bg-[#0A0A0C]/90 border-[#60A5FA] text-[#93C5FD] hover:scale-110 justify-center'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                {aimingEffectId === selectedEmitter.id && (
                  <span className="text-[10px] font-mono tabular-nums whitespace-nowrap">
                    {selectedEmitter.rotation}°
                  </span>
                )}
              </button>
            )}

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
                        isDragging
                          ? 'cursor-grabbing z-40'
                          : isSelected
                            ? 'cursor-grab z-30'
                            : 'cursor-grab z-10'
                      } ${
                        isSelected
                          ? 'px-2.5 py-1 bg-[#0A0A0C]/92 border border-[#F2B705] text-[#F4F4F6] shadow-[0_0_0_3px_rgba(242,183,5,0.18)]'
                          : 'p-1.5 bg-[#0A0A0C]/75 hover:bg-[#0A0A0C]/90 border border-white/25 hover:border-white/60 text-[#D4D4DC]'
                      }`}
                    >
                      <EffectIcon type={emitter.type} />
                      {isSelected && (
                        <span className="text-[11px] font-medium whitespace-nowrap pr-0.5">
                          {emitter.label}
                        </span>
                      )}
                    </button>
                  );
                })}

            {/* Camera Focal Point Reticle (supports click & drag) */}
            {showFocalPicker && (
              <div
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-30"
                style={{
                  left: `${focalScreen.x * 100}%`,
                  top: `${focalScreen.y * 100}%`,
                }}
              >
                <div className="w-10 h-10 rounded-full border border-[#F2B705] flex items-center justify-center bg-[#F2B705]/12">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#F2B705]" />
                </div>
                <span className="block text-center mt-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-[#F2B705] whitespace-nowrap">
                  Focal &amp; Gravity
                </span>
              </div>
            )}
          </div>
        )}

        {/* Quiet darkroom mat placement hint (outside the video frame so 9:16 never wraps or covers art) */}
        {!activeClip &&
          studioMode === 'browser' &&
          showPins &&
          !showFocalPicker &&
          !compareMode &&
          motionSettings.effects.length > 0 && (
            <div className="pointer-events-none absolute bottom-2 left-3 z-20 px-2 py-0.5 rounded bg-black/75 text-[10px] text-[#A1A1AF] whitespace-nowrap">
              {selectedIsDirectional
                ? 'Drag pin to move · Drag blue tip to aim · Space to play · H to hide'
                : 'Drag pin or click frame to place · Space to play · H to hide pins'}
            </div>
          )}

        {/* Local Render Overlay */}
        {isRenderingLocal && (
          <div className="absolute inset-0 z-30 bg-[#0A0A0C]/85 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center">
            <Loader2 className="w-7 h-7 text-[#F2B705] animate-spin mb-3" aria-hidden="true" />
            <p className="text-sm font-medium text-[#F4F4F6]">
              Rendering local WebM video ({exportDims.width}×{exportDims.height})
              {motionSettings.audioEnabled ? ' with stereo VFX audio' : ''}
            </p>
            <p className="text-xs font-mono tabular-nums text-[#A1A1AF] mt-1">
              {localRenderProgress}% complete · {motionSettings.durationSec}s at {exportFps} fps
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
          <div className="flex items-center gap-3 pb-2.5 border-b border-[#222229] shrink-0">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handlePlayToggleClick}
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
              <button
                type="button"
                onClick={() => onCaptureSnapshot(timeRef.current)}
                title="Download current frame as high-res PNG"
                aria-label="Save frame as PNG"
                className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-md bg-[#141419] hover:bg-[#1E1E26] border border-[#24242E] text-xs font-medium text-[#A1A1AF] hover:text-[#F4F4F6] transition-colors whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">PNG</span>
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
            beatSyncImpact={Boolean(motionSettings.beatSyncImpact)}
            onSelectEffect={onSelectEffect}
            onToggleEffectEnabled={onToggleEffectEnabled}
            onUpdateTiming={onUpdateEffectTiming}
            onAutoStagger={onAutoStaggerEffects}
            onSyncAll={onSyncAllEffects}
            onScrub={handleScrub}
          />
        </>
      )}
    </section>
  );
}
