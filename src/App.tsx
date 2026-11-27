import { useEffect, useMemo, useRef, useState } from 'react';
import { ExportsPanel } from './components/ExportsPanel';
import { EFFECT_CATALOG, InspectorPanel } from './components/InspectorPanel';
import { MediaBin } from './components/MediaBin';
import { StageViewport } from './components/StageViewport';
import { TopBar } from './components/TopBar';
import { exportMotionVideo, getCanvasDimensions } from './engine/motionCanvas';
import type {
  AiVideoSettings,
  EffectEmitter,
  EffectType,
  MotionSettings,
  NavSection,
  RenderedClip,
  SourceImage,
  StudioMode,
} from './types';

const INITIAL_USER_ARTWORK: SourceImage = {
  id: 'initial-kai-blade',
  name: 'CH12_EN01_KAI_BRACES_BLADE_v2_RAW.jpg',
  url: '/assets/aistudio/CH12_EN01_KAI_BRACES_BLADE_v2_RAW_c1ea771b.jpg',
  mimeType: 'image/jpeg',
  selected: true,
};

const INITIAL_EFFECTS: EffectEmitter[] = [
  {
    id: 'fx-kai-thunder-left',
    type: 'thunder',
    label: 'Thunder 1',
    x: 0.24,
    y: 0.5,
    scale: 0.95,
    intensity: 85,
    rotation: 0,
    enabled: true,
  },
  {
    id: 'fx-kai-thunder-top',
    type: 'thunder',
    label: 'Thunder 2',
    x: 0.51,
    y: 0.36,
    scale: 0.85,
    intensity: 78,
    rotation: 0,
    enabled: true,
  },
  {
    id: 'fx-kai-energy-hands',
    type: 'energy',
    label: 'Energy 1',
    x: 0.69,
    y: 0.58,
    scale: 1.15,
    intensity: 88,
    rotation: 0,
    enabled: true,
  },
];

const INITIAL_MOTION_SETTINGS: MotionSettings = {
  aspectRatio: '16:9',
  durationSec: 6,
  cameraPreset: 'push-in',
  motionIntensity: 62,
  focalX: 0.64,
  focalY: 0.56,
  effects: INITIAL_EFFECTS,
  vignette: 42,
};

const INITIAL_AI_SETTINGS: AiVideoSettings = {
  prompt:
    'Violet lightning arcs violently across the knight’s armor while golden-cyan energy spirals outward from his hands; cloak and spiky blond hair whip in the cavern wind with a dramatic slow push-in camera.',
  aspectRatio: '16:9',
  duration: '8s',
  resolution: '720p',
};

async function urlToBase64Payload(
  url: string,
  fallbackMime: string
): Promise<{ data: string; mimeType: string }> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not read image source (${response.status}).`);
  }
  const blob = await response.blob();
  const mimeType = blob.type || fallbackMime || 'image/jpeg';

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode image as base64.'));
    reader.readAsDataURL(blob);
  });

  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return { data: base64, mimeType };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to decode image: ${src}`));
    img.src = src;
  });
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('stage');
  const [studioMode, setStudioMode] = useState<StudioMode>('browser');
  const [images, setImages] = useState<SourceImage[]>([INITIAL_USER_ARTWORK]);
  const [loadedElements, setLoadedElements] = useState<HTMLImageElement[]>([]);

  const [motionSettings, setMotionSettings] = useState<MotionSettings>(INITIAL_MOTION_SETTINGS);
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(
    INITIAL_EFFECTS[2]?.id ?? null
  );
  const [aiSettings, setAiSettings] = useState<AiVideoSettings>(INITIAL_AI_SETTINGS);

  const [clips, setClips] = useState<RenderedClip[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

  const [isRenderingLocal, setIsRenderingLocal] = useState(false);
  const [localRenderProgress, setLocalRenderProgress] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const localAbortRef = useRef<AbortController | null>(null);

  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const selectedImages = useMemo(
    () => images.filter((img) => img.selected),
    [images]
  );

  const activeClip = useMemo(
    () => clips.find((clip) => clip.id === activeClipId) ?? null,
    [clips, activeClipId]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      selectedImages.map((img) =>
        loadImageElement(img.url).catch(() => null)
      )
    ).then((results) => {
      if (cancelled) return;
      setLoadedElements(results.filter((el): el is HTMLImageElement => el !== null));
    });
    return () => {
      cancelled = true;
    };
  }, [selectedImages]);

  const handleSelectNav = (nav: NavSection) => {
    setActiveNav(nav);
    if (nav === 'motion') {
      setStudioMode('browser');
      setActiveClipId(null);
    } else if (nav === 'ai') {
      setStudioMode('ai');
    } else if (nav === 'stage') {
      setActiveClipId(null);
    }
  };

  const handleChangeMode = (mode: StudioMode) => {
    setStudioMode(mode);
    setActiveNav(mode === 'ai' ? 'ai' : 'motion');
    if (mode === 'browser') {
      setActiveClipId(null);
    }
  };

  const handleAddEffect = (type: EffectType) => {
    const baseName = EFFECT_CATALOG.find((c) => c.type === type)?.label || type;
    const id = `fx-${type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    setMotionSettings((prev) => {
      const sameTypeCount = prev.effects.filter((e) => e.type === type).length;
      const offsetStep = (prev.effects.length % 5) * 0.06;
      const newEmitter: EffectEmitter = {
        id,
        type,
        label: `${baseName} ${sameTypeCount + 1}`,
        x: Math.min(0.82, Math.max(0.18, 0.44 + offsetStep)),
        y: Math.min(0.8, Math.max(0.2, 0.44 + (prev.effects.length % 3) * 0.07)),
        scale: 1.0,
        intensity: 85,
        rotation: type === 'slash' ? -22 : 0,
        enabled: true,
      };
      return {
        ...prev,
        effects: [...prev.effects, newEmitter],
      };
    });
    setSelectedEffectId(id);
    setActiveClipId(null);
  };

  const handleUpdateEffect = (id: string, patch: Partial<EffectEmitter>) => {
    setMotionSettings((prev) => ({
      ...prev,
      effects: prev.effects.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleMoveEffect = (id: string, x: number, y: number) => {
    setMotionSettings((prev) => ({
      ...prev,
      effects: prev.effects.map((item) =>
        item.id === id ? { ...item, x, y } : item
      ),
    }));
  };

  const handleDuplicateEffect = (id: string) => {
    const newId = `fx-dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setMotionSettings((prev) => {
      const source = prev.effects.find((e) => e.id === id);
      if (!source) return prev;
      const baseName = EFFECT_CATALOG.find((c) => c.type === source.type)?.label || source.type;
      const sameTypeCount = prev.effects.filter((e) => e.type === source.type).length;
      const copy: EffectEmitter = {
        ...source,
        id: newId,
        label: `${baseName} ${sameTypeCount + 1}`,
        x: Math.min(0.9, source.x + 0.08),
        y: Math.min(0.9, source.y + 0.06),
      };
      return {
        ...prev,
        effects: [...prev.effects, copy],
      };
    });
    setSelectedEffectId(newId);
  };

  const handleDeleteEffect = (id: string) => {
    setMotionSettings((prev) => {
      const remaining = prev.effects.filter((e) => e.id !== id);
      if (selectedEffectId === id) {
        setSelectedEffectId(remaining[remaining.length - 1]?.id ?? null);
      }
      return { ...prev, effects: remaining };
    });
  };

  const handleClearEffects = () => {
    setMotionSettings((prev) => ({ ...prev, effects: [] }));
    setSelectedEffectId(null);
  };

  const handleUploadFiles = (fileList: FileList) => {
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) return;

    const created: SourceImage[] = incoming.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      url: URL.createObjectURL(file),
      mimeType: file.type || 'image/jpeg',
      selected: false,
    }));

    setImages((prev) => {
      const next = prev.map((item) => ({ ...item, selected: false }));
      const selectedIncoming = created.map((item, idx) => ({
        ...item,
        selected: idx < 6,
      }));
      return [...selectedIncoming, ...next];
    });
    setActiveClipId(null);
    setMotionSettings((prev) => ({ ...prev, focalX: 0.5, focalY: 0.5 }));
  };

  const handleToggleSelectImage = (id: string) => {
    setActiveClipId(null);
    setImages((prev) => {
      const target = prev.find((img) => img.id === id);
      if (!target) return prev;
      const currentSelectedCount = prev.filter((img) => img.selected).length;

      if (target.selected) {
        if (currentSelectedCount <= 1) return prev;
        return prev.map((img) => (img.id === id ? { ...img, selected: false } : img));
      }

      if (currentSelectedCount >= 6) {
        return prev;
      }
      return prev.map((img) => (img.id === id ? { ...img, selected: true } : img));
    });
  };

  const handleRemoveImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((img) => img.id === id);
      if (target && target.url.startsWith('blob:')) {
        URL.revokeObjectURL(target.url);
      }
      const remaining = prev.filter((img) => img.id !== id);
      if (remaining.length > 0 && !remaining.some((img) => img.selected)) {
        remaining[0] = { ...remaining[0], selected: true };
      }
      return remaining;
    });
  };

  const handleRenderLocal = async () => {
    if (loadedElements.length === 0 || isRenderingLocal) return;

    setLocalError(null);
    setIsRenderingLocal(true);
    setLocalRenderProgress(0);
    setActiveClipId(null);
    setActiveNav('stage');

    const controller = new AbortController();
    localAbortRef.current = controller;

    try {
      const { blob, mimeType, thumbnailUrl } = await exportMotionVideo(
        loadedElements,
        motionSettings,
        (percent) => setLocalRenderProgress(percent),
        controller.signal
      );

      const videoUrl = URL.createObjectURL(blob);
      const { width, height } = getCanvasDimensions(motionSettings.aspectRatio);
      const baseTitle = selectedImages[0]?.name.replace(/\.[^.]+$/, '') || 'Animation';
      const newClip: RenderedClip = {
        id: `local-${Date.now()}`,
        title: `${baseTitle} (${motionSettings.cameraPreset})`,
        source: 'browser',
        videoUrl,
        mimeType,
        aspectRatio: motionSettings.aspectRatio,
        durationLabel: `${motionSettings.durationSec}s`,
        resolutionLabel: `${width}×${height}`,
        createdAt: Date.now(),
        thumbnailUrl,
      };

      setClips((prev) => [newClip, ...prev]);
      setActiveClipId(newClip.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Local video render failed.';
      if (msg !== 'Render cancelled.') {
        setLocalError(msg);
      }
    } finally {
      setIsRenderingLocal(false);
      localAbortRef.current = null;
    }
  };

  const handleCancelLocalRender = () => {
    localAbortRef.current?.abort();
  };

  const handleGenerateAi = async () => {
    if (selectedImages.length === 0 || isGeneratingAi) return;

    setAiError(null);
    setIsGeneratingAi(true);
    setActiveNav('ai');

    try {
      const encodedImages = await Promise.all(
        selectedImages.slice(0, 6).map((img) => urlToBase64Payload(img.url, img.mimeType))
      );

      const res = await fetch('/api/video/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: aiSettings.prompt,
          images: encodedImages,
          aspectRatio: aiSettings.aspectRatio,
          duration: aiSettings.duration,
          resolution: aiSettings.resolution,
        }),
      });

      const payload = (await res.json()) as {
        error?: string;
        clipId?: string;
        interactionId?: string;
        videoUrl?: string;
        mimeType?: string;
        aspectRatio?: '16:9' | '9:16';
        duration?: string;
        resolution?: string;
      };

      if (!res.ok || !payload.videoUrl) {
        throw new Error(payload.error || `AI video generation failed (${res.status}).`);
      }

      const baseTitle = selectedImages[0]?.name.replace(/\.[^.]+$/, '') || 'AI Clip';
      const newClip: RenderedClip = {
        id: payload.clipId || `ai-${Date.now()}`,
        title: `${baseTitle} — Omni Flash`,
        source: 'ai',
        videoUrl: payload.videoUrl,
        mimeType: payload.mimeType || 'video/mp4',
        aspectRatio: payload.aspectRatio || aiSettings.aspectRatio,
        durationLabel: payload.duration || aiSettings.duration,
        resolutionLabel: payload.resolution || aiSettings.resolution,
        createdAt: Date.now(),
        prompt: aiSettings.prompt,
        interactionId: payload.interactionId,
      };

      setClips((prev) => [newClip, ...prev]);
      setActiveClipId(newClip.id);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI video.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleEditAiClip = async (instruction: string) => {
    if (!activeClip?.interactionId || !instruction.trim() || isGeneratingAi) return;
    setAiError(null);
    setIsGeneratingAi(true);

    try {
      const res = await fetch('/api/video/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previousInteractionId: activeClip.interactionId,
          prompt: instruction,
          aspectRatio: activeClip.aspectRatio,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        clipId?: string;
        interactionId?: string;
        videoUrl?: string;
        mimeType?: string;
      };

      if (!res.ok || !payload.videoUrl) {
        throw new Error(payload.error || `Edit failed (${res.status}).`);
      }

      const editedClip: RenderedClip = {
        id: payload.clipId || `ai-edit-${Date.now()}`,
        title: `${activeClip.title} (Edited)`,
        source: 'ai',
        videoUrl: payload.videoUrl,
        mimeType: payload.mimeType || 'video/mp4',
        aspectRatio: activeClip.aspectRatio,
        durationLabel: activeClip.durationLabel,
        resolutionLabel: activeClip.resolutionLabel,
        createdAt: Date.now(),
        prompt: instruction,
        interactionId: payload.interactionId,
      };

      setClips((prev) => [editedClip, ...prev]);
      setActiveClipId(editedClip.id);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to edit clip.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleExtendAiClip = async (instruction: string, duration: '5s' | '10s') => {
    if (!activeClip?.interactionId || isGeneratingAi) return;
    setAiError(null);
    setIsGeneratingAi(true);

    try {
      const res = await fetch('/api/video/extend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previousInteractionId: activeClip.interactionId,
          prompt: instruction,
          duration,
          aspectRatio: activeClip.aspectRatio,
        }),
      });
      const payload = (await res.json()) as {
        error?: string;
        clipId?: string;
        interactionId?: string;
        videoUrl?: string;
        mimeType?: string;
      };

      if (!res.ok || !payload.videoUrl) {
        throw new Error(payload.error || `Extension failed (${res.status}).`);
      }

      const extendedClip: RenderedClip = {
        id: payload.clipId || `ai-ext-${Date.now()}`,
        title: `${activeClip.title} (+${duration})`,
        source: 'ai',
        videoUrl: payload.videoUrl,
        mimeType: payload.mimeType || 'video/mp4',
        aspectRatio: activeClip.aspectRatio,
        durationLabel: `+${duration}`,
        resolutionLabel: activeClip.resolutionLabel,
        createdAt: Date.now(),
        prompt: instruction,
        interactionId: payload.interactionId,
      };

      setClips((prev) => [extendedClip, ...prev]);
      setActiveClipId(extendedClip.id);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to extend clip.');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handlePlayClipFromExports = (clip: RenderedClip) => {
    setActiveClipId(clip.id);
    setStudioMode(clip.source === 'ai' ? 'ai' : 'browser');
    setActiveNav('stage');
  };

  const handleDeleteClip = (id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target && target.videoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.videoUrl);
      }
      return prev.filter((c) => c.id !== id);
    });
    if (activeClipId === id) {
      setActiveClipId(null);
    }
  };

  const isBusy = isRenderingLocal || isGeneratingAi;
  const busyLabel = isRenderingLocal
    ? `Rendering ${localRenderProgress}%`
    : 'Generating...';

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F4F4F6] flex flex-col">
      <TopBar
        activeNav={activeNav}
        onSelectNav={handleSelectNav}
        studioMode={studioMode}
        exportsCount={clips.length}
        isBusy={isBusy}
        busyLabel={busyLabel}
        canRunPrimaryAction={selectedImages.length > 0}
        onPrimaryAction={() => {
          if (studioMode === 'browser') {
            handleRenderLocal();
          } else {
            handleGenerateAi();
          }
        }}
      />

      {activeNav === 'exports' ? (
        <ExportsPanel
          clips={clips}
          activeClipId={activeClipId}
          onPlayClip={handlePlayClipFromExports}
          onDeleteClip={handleDeleteClip}
          onReturnToStage={() => setActiveNav('stage')}
        />
      ) : (
        <main className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Left/Center Main Cinema Stage + Filmstrip */}
          <div className="flex-1 min-w-0 flex flex-col p-6">
            {localError && (
              <div
                role="alert"
                className="mb-4 px-4 py-2.5 rounded-lg bg-red-950/40 border border-red-500/35 text-xs text-red-200 flex items-center justify-between gap-4"
              >
                <span>{localError}</span>
                <button
                  type="button"
                  onClick={() => setLocalError(null)}
                  className="text-red-300 hover:text-white underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            <StageViewport
              selectedImages={selectedImages}
              loadedElements={loadedElements}
              studioMode={studioMode}
              motionSettings={motionSettings}
              selectedEffectId={selectedEffectId}
              onSelectEffect={setSelectedEffectId}
              onMoveEffect={handleMoveEffect}
              aiAspectRatio={aiSettings.aspectRatio}
              aiDurationLabel={aiSettings.duration}
              activeClip={activeClip}
              onExitClipPreview={() => setActiveClipId(null)}
              onUpdateFocalPoint={(x, y) =>
                setMotionSettings((prev) => ({ ...prev, focalX: x, focalY: y }))
              }
              onFilesDropped={handleUploadFiles}
              isRenderingLocal={isRenderingLocal}
              localRenderProgress={localRenderProgress}
              onCancelLocalRender={handleCancelLocalRender}
              isGeneratingAi={isGeneratingAi}
            />

            <MediaBin
              images={images}
              onUploadFiles={handleUploadFiles}
              onToggleSelect={handleToggleSelectImage}
              onRemoveImage={handleRemoveImage}
            />
          </div>

          {/* Right Studio Inspector */}
          <InspectorPanel
            studioMode={studioMode}
            onChangeMode={handleChangeMode}
            motionSettings={motionSettings}
            onChangeMotion={(patch) =>
              setMotionSettings((prev) => ({ ...prev, ...patch }))
            }
            selectedEffectId={selectedEffectId}
            onSelectEffect={setSelectedEffectId}
            onAddEffect={handleAddEffect}
            onUpdateEffect={handleUpdateEffect}
            onDuplicateEffect={handleDuplicateEffect}
            onDeleteEffect={handleDeleteEffect}
            onClearEffects={handleClearEffects}
            aiSettings={aiSettings}
            onChangeAi={(patch) =>
              setAiSettings((prev) => ({ ...prev, ...patch }))
            }
            selectedCount={selectedImages.length}
            isRenderingLocal={isRenderingLocal}
            onRenderLocal={handleRenderLocal}
            isGeneratingAi={isGeneratingAi}
            aiError={aiError}
            onGenerateAi={handleGenerateAi}
            activeAiClip={activeClip?.source === 'ai' ? activeClip : null}
            onEditAiClip={handleEditAiClip}
            onExtendAiClip={handleExtendAiClip}
          />
        </main>
      )}
    </div>
  );
}
