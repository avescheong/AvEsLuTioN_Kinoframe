import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { X } from 'lucide-react';
import { DriveVaultPanel } from './components/DriveVaultPanel';
import { ExportsPanel } from './components/ExportsPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { MediaBin } from './components/MediaBin';
import { OfflineIndicator } from './components/OfflineIndicator';
import { StageViewport } from './components/StageViewport';
import { TopBar } from './components/TopBar';
import { getEffectCatalogItem } from './data/effectsCatalog';
import {
  BUILT_IN_PRESETS,
  cloneEffectsWithFreshIds,
  extractPresetSettings,
  loadCustomPresets,
  saveCustomPresets,
} from './data/presets';
import {
  captureStillSnapshot,
  exportMotionVideo,
  getCanvasDimensions,
} from './engine/motionCanvas';
import { buildAutoStageChoreography } from './engine/sceneAnalyzer';
import type { SceneAnalysis } from './engine/sceneAnalyzer';
import {
  clearDriveAccessToken,
  getDriveAccessToken,
  initGoogleAuth,
  signInWithGoogleDrive,
  signOutGoogleDrive,
} from './services/googleAuth';
import {
  buildStandaloneSelfHostedHtml,
  deleteDriveFile,
  downloadDriveFileBlob,
  downloadDrivePresets,
  downloadDriveProjectBundle,
  DriveAuthExpiredError,
  ensureDriveVault,
  listDriveVaultFiles,
  uploadDriveFile,
  type DriveVaultFolders,
} from './services/googleDrive';
import type {
  AiVideoSettings,
  AutoStageStyle,
  BrowserInspectorTab,
  DriveVaultFile,
  EffectEmitter,
  EffectType,
  EmbeddedSourceAsset,
  KinoframeProjectBundle,
  MotionPreset,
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
    id: 'fx-kai-energy-hands',
    type: 'energy',
    label: 'Energy 1',
    x: 0.69,
    y: 0.58,
    scale: 1.15,
    intensity: 88,
    rotation: 0,
    hueShift: 0,
    particleGravity: 0,
    startPct: 0,
    endPct: 1,
    enabled: true,
  },
  {
    id: 'fx-kai-thunder-left',
    type: 'thunder',
    label: 'Thunder 1',
    x: 0.24,
    y: 0.5,
    scale: 0.95,
    intensity: 85,
    rotation: 0,
    hueShift: 0,
    particleGravity: 40,
    startPct: 0.12,
    endPct: 0.96,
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
    hueShift: 0,
    particleGravity: 35,
    startPct: 0.28,
    endPct: 1,
    enabled: true,
  },
];

const INITIAL_MOTION_SETTINGS: MotionSettings = {
  aspectRatio: '16:9',
  durationSec: 6,
  cameraPreset: 'push-in',
  motionEase: 'ease-in-out',
  motionBezier: [0.42, 0, 0.58, 1],
  motionIntensity: 62,
  focalX: 0.64,
  focalY: 0.56,
  effects: INITIAL_EFFECTS,
  vignette: 42,
  colorGrade: 'dark-cavern',
  audioEnabled: true,
  audioVolume: 75,
  brandWatermark: false,
  beatSyncImpact: true,
  exportResolution: '720p',
  exportFps: 30,
};

const INITIAL_AI_SETTINGS: AiVideoSettings = {
  prompt:
    'Violet lightning arcs violently across the knight’s armor while golden-cyan energy spirals outward from his hands; cloak and spiky blond hair whip in the cavern wind with a dramatic slow push-in camera.',
  aspectRatio: '16:9',
  duration: '8s',
  resolution: '720p',
};

const MAX_HISTORY = 35;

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
  const [browserTab, setBrowserTab] = useState<BrowserInspectorTab>('effects');
  const [images, setImages] = useState<SourceImage[]>([INITIAL_USER_ARTWORK]);
  const [loadedElements, setLoadedElements] = useState<HTMLImageElement[]>([]);

  const [motionSettings, setMotionSettings] = useState<MotionSettings>(INITIAL_MOTION_SETTINGS);
  const [historyPast, setHistoryPast] = useState<MotionSettings[]>([]);
  const [historyFuture, setHistoryFuture] = useState<MotionSettings[]>([]);
  const lastHistoryPushRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(true);
  const [showPins, setShowPins] = useState(true);
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(
    INITIAL_EFFECTS[0]?.id ?? null
  );
  const [customPresets, setCustomPresets] = useState<MotionPreset[]>(() => loadCustomPresets());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [aiSettings, setAiSettings] = useState<AiVideoSettings>(INITIAL_AI_SETTINGS);
  const [clips, setClips] = useState<RenderedClip[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);

  const [isRenderingLocal, setIsRenderingLocal] = useState(false);
  const [localRenderProgress, setLocalRenderProgress] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const localAbortRef = useRef<AbortController | null>(null);

  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Google Drive closed-loop self-hosting vault state (token strictly in memory via googleAuth.ts)
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [isDriveSigningIn, setIsDriveSigningIn] = useState(false);
  const [isDriveSyncing, setIsDriveSyncing] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveFolders, setDriveFolders] = useState<DriveVaultFolders | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveVaultFile[]>([]);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  const updateMotionWithHistory = useCallback(
    (updater: (prev: MotionSettings) => MotionSettings, coalesceMs = 0) => {
      setMotionSettings((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        const now = Date.now();
        if (coalesceMs === 0 || now - lastHistoryPushRef.current > coalesceMs) {
          setHistoryPast((past) => [...past.slice(-(MAX_HISTORY - 1)), prev]);
          setHistoryFuture([]);
          lastHistoryPushRef.current = now;
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setMotionSettings((current) => {
        setHistoryFuture((future) => [current, ...future.slice(0, MAX_HISTORY - 1)]);
        return previous;
      });
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setMotionSettings((current) => {
        setHistoryPast((past) => [...past.slice(-(MAX_HISTORY - 1)), current]);
        return next;
      });
      return future.slice(1);
    });
  }, []);

  // Persist custom presets to localStorage whenever they change
  useEffect(() => {
    saveCustomPresets(customPresets);
  }, [customPresets]);

  // Monitor Firebase Auth state for Google Drive sign-in / sign-out lifecycle
  useEffect(() => {
    const unsub = initGoogleAuth(
      (user) => {
        setDriveUser(user);
        setDriveConnected(true);
      },
      (user) => {
        setDriveUser(user);
        setDriveConnected(false);
      }
    );
    return () => unsub();
  }, []);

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
      selectedImages.map((img) => loadImageElement(img.url).catch(() => null))
    ).then((results) => {
      if (cancelled) return;
      setLoadedElements(results.filter((el): el is HTMLImageElement => el !== null));
    });
    return () => {
      cancelled = true;
    };
  }, [selectedImages]);

  const handleDeleteEffect = useCallback(
    (id: string) => {
      updateMotionWithHistory((prev) => {
        const remaining = prev.effects.filter((e) => e.id !== id);
        if (selectedEffectId === id) {
          setSelectedEffectId(remaining[remaining.length - 1]?.id ?? null);
        }
        return { ...prev, effects: remaining };
      });
    },
    [selectedEffectId, updateMotionWithHistory]
  );

  // Studio keyboard shortcuts (Space, Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, H, Delete)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isTyping) return;

      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        handleRedo();
        return;
      }

      if (studioMode !== 'browser' || activeNav === 'exports' || activeNav === 'drive' || activeClipId) return;

      if (event.code === 'Space') {
        event.preventDefault();
        setIsPlaying((p) => !p);
      } else if (event.key.toLowerCase() === 'h') {
        event.preventDefault();
        setShowPins((p) => !p);
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedEffectId) {
        event.preventDefault();
        handleDeleteEffect(selectedEffectId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studioMode, activeNav, activeClipId, selectedEffectId, handleUndo, handleRedo, handleDeleteEffect]);

  const handleSelectNav = (nav: NavSection) => {
    setActiveNav(nav);
    if (nav === 'motion') {
      setStudioMode('browser');
      setBrowserTab('camera');
      setActiveClipId(null);
    } else if (nav === 'ai') {
      setStudioMode('ai');
    } else if (nav === 'stage') {
      setStudioMode('browser');
      setBrowserTab('effects');
      setActiveClipId(null);
    }
  };

  const handleChangeMode = (mode: StudioMode) => {
    setStudioMode(mode);
    setActiveNav(mode === 'ai' ? 'ai' : browserTab === 'camera' ? 'motion' : 'stage');
    if (mode === 'browser') {
      setActiveClipId(null);
    }
  };

  const handleChangeBrowserTab = (tab: BrowserInspectorTab) => {
    setBrowserTab(tab);
    if (studioMode === 'browser' && activeNav !== 'exports' && activeNav !== 'drive') {
      setActiveNav(tab === 'camera' ? 'motion' : 'stage');
    }
  };

  const handleAddEffect = (type: EffectType) => {
    const meta = getEffectCatalogItem(type);
    const id = `fx-${type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    updateMotionWithHistory((prev) => {
      const sameTypeCount = prev.effects.filter((e) => e.type === type).length;
      const offsetStep = (prev.effects.length % 5) * 0.06;
      const newEmitter: EffectEmitter = {
        id,
        type,
        label: `${meta.label} ${sameTypeCount + 1}`,
        x: Math.min(0.82, Math.max(0.18, 0.44 + offsetStep)),
        y: Math.min(0.8, Math.max(0.2, 0.44 + (prev.effects.length % 3) * 0.07)),
        scale: meta.defaultScale ?? 1.0,
        intensity: meta.defaultIntensity ?? 85,
        rotation: meta.defaultRotation ?? 0,
        hueShift: 0,
        particleGravity: meta.defaultGravity ?? 0,
        startPct: 0,
        endPct: 1,
        enabled: true,
      };
      return {
        ...prev,
        effects: [...prev.effects, newEmitter],
      };
    });
    setSelectedEffectId(id);
    setShowPins(true);
    setActiveClipId(null);
  };

  const handleUpdateEffect = (id: string, patch: Partial<EffectEmitter>) => {
    updateMotionWithHistory(
      (prev) => ({
        ...prev,
        effects: prev.effects.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      }),
      450
    );
  };

  const handleMoveEffect = (id: string, x: number, y: number) => {
    updateMotionWithHistory(
      (prev) => ({
        ...prev,
        effects: prev.effects.map((item) => (item.id === id ? { ...item, x, y } : item)),
      }),
      450
    );
  };

  const handleRotateEffect = (id: string, rotation: number) => {
    updateMotionWithHistory(
      (prev) => ({
        ...prev,
        effects: prev.effects.map((item) => (item.id === id ? { ...item, rotation } : item)),
      }),
      450
    );
  };

  const handleToggleEffectEnabled = (id: string) => {
    updateMotionWithHistory((prev) => ({
      ...prev,
      effects: prev.effects.map((item) =>
        item.id === id ? { ...item, enabled: !item.enabled } : item
      ),
    }));
  };

  const handleReorderEffect = (id: string, direction: 'up' | 'down') => {
    updateMotionWithHistory((prev) => {
      const idx = prev.effects.findIndex((e) => e.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.effects.length) return prev;
      const next = [...prev.effects];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return { ...prev, effects: next };
    });
  };

  const handleUpdateEffectTiming = (id: string, startPct: number, endPct: number) => {
    updateMotionWithHistory(
      (prev) => ({
        ...prev,
        effects: prev.effects.map((item) =>
          item.id === id ? { ...item, startPct, endPct } : item
        ),
      }),
      450
    );
  };

  const handleAutoStaggerEffects = () => {
    updateMotionWithHistory((prev) => {
      const count = prev.effects.length;
      if (count <= 1) return prev;
      const maxStart = Math.min(0.45, (count - 1) * 0.14);
      const step = maxStart / (count - 1);
      return {
        ...prev,
        beatSyncImpact: true,
        effects: prev.effects.map((item, idx) => ({
          ...item,
          startPct: Number((idx * step).toFixed(2)),
          endPct: 1,
        })),
      };
    });
    showToast('Staggered layers into a Beat-Sync build-up');
  };

  const handleSyncAllEffects = () => {
    updateMotionWithHistory((prev) => ({
      ...prev,
      effects: prev.effects.map((item) => ({
        ...item,
        startPct: 0,
        endPct: 1,
      })),
    }));
    showToast('Synced all effects to full duration');
  };

  const handleAutoStage = (style: AutoStageStyle): SceneAnalysis | null => {
    const primaryEl = loadedElements[0];
    if (!primaryEl) return null;
    const { analysis, patch, summary } = buildAutoStageChoreography(
      primaryEl,
      motionSettings.aspectRatio,
      style
    );
    updateMotionWithHistory((prev) => ({
      ...prev,
      ...patch,
    }));
    const firstId = patch.effects?.[0]?.id ?? null;
    setSelectedEffectId(firstId);
    setShowPins(true);
    setActiveClipId(null);
    showToast(summary);
    return analysis;
  };

  const handleCaptureSnapshot = async (timeSec: number) => {
    if (loadedElements.length === 0) return;
    try {
      const dataUrl = await captureStillSnapshot(loadedElements, timeSec, motionSettings);
      const baseTitle = selectedImages[0]?.name.replace(/\.[^.]+$/, '') || 'kinoframe';
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${baseTitle}_frame_${timeSec.toFixed(1)}s.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast('Saved high-res PNG frame snapshot');
    } catch {
      showToast('Unable to capture frame snapshot');
    }
  };

  const handleDuplicateEffect = (id: string) => {
    const newId = `fx-dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    updateMotionWithHistory((prev) => {
      const source = prev.effects.find((e) => e.id === id);
      if (!source) return prev;
      const baseName = getEffectCatalogItem(source.type).label;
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

  const handleClearEffects = () => {
    updateMotionWithHistory((prev) => ({ ...prev, effects: [] }));
    setSelectedEffectId(null);
  };

  // Custom Presets CRUD
  const handleSavePreset = (name: string) => {
    const preset: MotionPreset = {
      id: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      createdAt: Date.now(),
      settings: extractPresetSettings(motionSettings),
    };
    setCustomPresets((prev) => [preset, ...prev]);
    showToast(`Saved preset "${name}"`);
  };

  const handleApplyPreset = (preset: MotionPreset) => {
    const clonedEffects = cloneEffectsWithFreshIds(preset.settings.effects);
    updateMotionWithHistory((prev) => ({
      ...prev,
      aspectRatio: preset.settings.aspectRatio,
      durationSec: preset.settings.durationSec,
      cameraPreset: preset.settings.cameraPreset,
      motionEase: preset.settings.motionEase ?? 'ease-in-out',
      motionBezier: preset.settings.motionBezier,
      effectsBezier: preset.settings.effectsBezier,
      motionIntensity: preset.settings.motionIntensity,
      vignette: preset.settings.vignette,
      colorGrade: preset.settings.colorGrade || 'original',
      audioEnabled: preset.settings.audioEnabled ?? prev.audioEnabled,
      audioVolume: preset.settings.audioVolume ?? prev.audioVolume,
      brandWatermark: preset.settings.brandWatermark ?? prev.brandWatermark,
      beatSyncImpact: preset.settings.beatSyncImpact ?? prev.beatSyncImpact,
      exportResolution: preset.settings.exportResolution ?? prev.exportResolution,
      exportFps: preset.settings.exportFps ?? prev.exportFps,
      effects: clonedEffects,
    }));
    setSelectedEffectId(clonedEffects[0]?.id ?? null);
    setActiveClipId(null);
    showToast(`Applied "${preset.name}"`);
  };

  const handleUpdatePreset = (id: string) => {
    setCustomPresets((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, settings: extractPresetSettings(motionSettings) } : p
      )
    );
    const target = customPresets.find((p) => p.id === id);
    showToast(`Updated "${target?.name || 'preset'}"`);
  };

  const handleRenamePreset = (id: string, nextName: string) => {
    setCustomPresets((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name: nextName } : p))
    );
    showToast(`Renamed preset to "${nextName}"`);
  };

  const handleDeletePreset = (id: string) => {
    const target = customPresets.find((p) => p.id === id);
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
    if (target) {
      showToast(`Deleted "${target.name}"`);
    }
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
    showToast(`Loaded ${created.length} ${created.length === 1 ? 'image' : 'images'} — try Auto-Stage`);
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
        showToast('Maximum 6 frames per sequence');
        return prev;
      }
      return prev.map((img) => (img.id === id ? { ...img, selected: true } : img));
    });
  };

  const handleReorderImage = (id: string, direction: 'left' | 'right') => {
    setImages((prev) => {
      const idx = prev.findIndex((img) => img.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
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
      const { blob, mimeType, thumbnailUrl, hasAudio } = await exportMotionVideo(
        loadedElements,
        motionSettings,
        (percent) => setLocalRenderProgress(percent),
        controller.signal
      );

      const videoUrl = URL.createObjectURL(blob);
      const { width, height } = getCanvasDimensions(
        motionSettings.aspectRatio,
        motionSettings.exportResolution ?? '720p'
      );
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
        hasAudio,
        createdAt: Date.now(),
        thumbnailUrl,
      };

      setClips((prev) => [newClip, ...prev]);
      setActiveClipId(newClip.id);
      showToast(
        hasAudio
          ? `Rendered ${motionSettings.exportResolution ?? '720p'} WebM with stereo audio`
          : `Rendered ${motionSettings.exportResolution ?? '720p'} WebM video`
      );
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

  // --- Google Drive Closed-Loop Self-Hosting Handlers ---
  const handleDriveError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof DriveAuthExpiredError) {
      clearDriveAccessToken();
      setDriveConnected(false);
      setDriveError(err.message);
      return;
    }
    setDriveError(err instanceof Error ? err.message : fallback);
  }, []);

  const refreshDriveVaultWithToken = useCallback(
    async (token: string, existingFolders?: DriveVaultFolders | null) => {
      const folders = existingFolders ?? (await ensureDriveVault(token));
      setDriveFolders(folders);
      const files = await listDriveVaultFiles(token, folders);
      setDriveFiles(files);
      return folders;
    },
    []
  );

  const handleDriveSignIn = async () => {
    setDriveError(null);
    setIsDriveSigningIn(true);
    try {
      const { user, accessToken } = await signInWithGoogleDrive();
      setDriveUser(user);
      setDriveConnected(true);
      setIsDriveSyncing(true);
      await refreshDriveVaultWithToken(accessToken);
      showToast('Connected to AvESLuTion Kinoframe Drive Vault');
    } catch (err) {
      handleDriveError(err, 'Unable to sign in to Google Drive.');
    } finally {
      setIsDriveSigningIn(false);
      setIsDriveSyncing(false);
    }
  };

  const handleDriveSignOut = async () => {
    await signOutGoogleDrive();
    setDriveUser(null);
    setDriveConnected(false);
    setDriveFolders(null);
    setDriveFiles([]);
    setDriveError(null);
    showToast('Disconnected from Google Drive');
  };

  const handleRefreshDriveVault = async () => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }
    setDriveError(null);
    setIsDriveSyncing(true);
    try {
      await refreshDriveVaultWithToken(token, driveFolders);
      showToast('Synced Google Drive Vault');
    } catch (err) {
      handleDriveError(err, 'Failed to sync Google Drive Vault.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const buildCurrentProjectBundle = async (projectName: string): Promise<KinoframeProjectBundle> => {
    const assets: EmbeddedSourceAsset[] = await Promise.all(
      images.slice(0, 6).map(async (img) => {
        const { data, mimeType } = await urlToBase64Payload(img.url, img.mimeType);
        return {
          id: img.id,
          name: img.name,
          mimeType,
          dataUrl: `data:${mimeType};base64,${data}`,
          selected: img.selected,
        };
      })
    );
    return {
      schemaVersion: '1.0',
      app: 'AvESLuTion Kinoframe',
      projectName,
      savedAt: Date.now(),
      motionSettings,
      customPresets,
      assets,
    };
  };

  const handleSaveProjectToDrive = async (projectName: string, overwriteFileId?: string) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }
    setDriveError(null);
    setIsDriveSyncing(true);
    try {
      const folders = driveFolders ?? (await ensureDriveVault(token));
      setDriveFolders(folders);
      const bundle = await buildCurrentProjectBundle(projectName);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const fileName = `${projectName.replace(/[^a-z0-9_-]+/gi, '_')}.kinoframe.json`;
      await uploadDriveFile(token, {
        name: fileName,
        mimeType: 'application/json',
        blob,
        folderId: folders.subfolders.projects,
        category: 'projects',
        existingFileId: overwriteFileId,
      });
      await refreshDriveVaultWithToken(token, folders);
      showToast(overwriteFileId ? `Updated "${fileName}" in Google Drive` : `Saved "${fileName}" to Google Drive`);
    } catch (err) {
      handleDriveError(err, 'Failed to save project bundle to Google Drive.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const handleLoadProjectFromDrive = async (file: DriveVaultFile) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }
    setDriveError(null);
    setIsDriveSyncing(true);
    try {
      const bundle = await downloadDriveProjectBundle(token, file.id);
      if (bundle.assets.length > 0) {
        const restoredImages: SourceImage[] = bundle.assets.map((asset, idx) => ({
          id: asset.id || `drive-img-${Date.now()}-${idx}`,
          name: asset.name,
          url: asset.dataUrl,
          mimeType: asset.mimeType,
          selected: asset.selected,
        }));
        if (!restoredImages.some((i) => i.selected)) {
          restoredImages[0].selected = true;
        }
        setImages(restoredImages);
      }
      updateMotionWithHistory(() => ({
        ...INITIAL_MOTION_SETTINGS,
        ...bundle.motionSettings,
        effects: cloneEffectsWithFreshIds(bundle.motionSettings.effects || []),
      }));
      if (Array.isArray(bundle.customPresets) && bundle.customPresets.length > 0) {
        setCustomPresets((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const merged = [...prev];
          for (const preset of bundle.customPresets) {
            if (!existingIds.has(preset.id)) merged.push(preset);
          }
          return merged;
        });
      }
      setActiveClipId(null);
      setStudioMode('browser');
      setActiveNav('stage');
      showToast(`Loaded "${bundle.projectName || file.name}" from Google Drive`);
    } catch (err) {
      handleDriveError(err, 'Failed to load project bundle from Google Drive.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const handleSyncPresetsToDrive = async (overwriteFileId?: string) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }
    setDriveError(null);
    setIsDriveSyncing(true);
    try {
      const folders = driveFolders ?? (await ensureDriveVault(token));
      setDriveFolders(folders);
      const payload = {
        schemaVersion: '1.0',
        app: 'AvESLuTion Kinoframe',
        updatedAt: Date.now(),
        presets: customPresets,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      await uploadDriveFile(token, {
        name: 'kinoframe-presets.json',
        mimeType: 'application/json',
        blob,
        folderId: folders.subfolders.presets,
        category: 'presets',
        existingFileId: overwriteFileId,
      });
      await refreshDriveVaultWithToken(token, folders);
      showToast('Backed up custom presets to Google Drive');
    } catch (err) {
      handleDriveError(err, 'Failed to back up presets to Google Drive.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const handleImportPresetsFromDrive = async (file: DriveVaultFile) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }
    setDriveError(null);
    setIsDriveSyncing(true);
    try {
      const incoming = await downloadDrivePresets(token, file.id);
      setCustomPresets((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const next = [...prev];
        for (const preset of incoming) {
          if (!seen.has(preset.id)) next.push(preset);
        }
        return next;
      });
      showToast(`Imported ${incoming.length} preset(s) from Google Drive`);
    } catch (err) {
      handleDriveError(err, 'Failed to import presets from Google Drive.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const handleUploadClipToDrive = async (clip: RenderedClip) => {
    const token = getDriveAccessToken();
    if (!token) {
      setActiveNav('drive');
      showToast('Sign in to Google Drive to host your exported video');
      return;
    }
    setDriveError(null);
    setIsDriveSyncing(true);
    try {
      const folders = driveFolders ?? (await ensureDriveVault(token));
      setDriveFolders(folders);
      const res = await fetch(clip.videoUrl);
      if (!res.ok) throw new Error('Unable to read rendered video blob for upload.');
      const blob = await res.blob();
      const ext = clip.mimeType.includes('mp4') ? 'mp4' : 'webm';
      const safeName = `${clip.title.replace(/[^a-z0-9_-]+/gi, '_')}.${ext}`;
      const uploaded = await uploadDriveFile(token, {
        name: safeName,
        mimeType: clip.mimeType || 'video/webm',
        blob,
        folderId: folders.subfolders.exports,
        category: 'exports',
      });
      setClips((prev) =>
        prev.map((c) =>
          c.id === clip.id
            ? { ...c, driveFileId: uploaded.id, driveWebViewLink: uploaded.webViewLink }
            : c
        )
      );
      await refreshDriveVaultWithToken(token, folders);
      showToast(`Hosted "${safeName}" in Google Drive`);
    } catch (err) {
      handleDriveError(err, 'Failed to upload clip to Google Drive.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const handlePlayDriveVideo = async (file: DriveVaultFile) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }
    setDriveError(null);
    setIsDriveSyncing(true);
    try {
      const blob = await downloadDriveFileBlob(token, file.id);
      const url = URL.createObjectURL(blob);
      const streamedClip: RenderedClip = {
        id: `drive-${file.id}`,
        title: file.name,
        source: 'browser',
        videoUrl: url,
        mimeType: file.mimeType || 'video/webm',
        aspectRatio: motionSettings.aspectRatio,
        durationLabel: 'Drive',
        resolutionLabel: 'Hosted',
        hasAudio: true,
        createdAt: Date.now(),
        driveFileId: file.id,
        driveWebViewLink: file.webViewLink,
      };
      setClips((prev) => [streamedClip, ...prev.filter((c) => c.id !== streamedClip.id)]);
      setActiveClipId(streamedClip.id);
      setStudioMode('browser');
      setActiveNav('stage');
      showToast(`Streaming "${file.name}" from Google Drive`);
    } catch (err) {
      handleDriveError(err, 'Failed to stream video from Google Drive.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const generateStandalonePlayerHtmlBlob = async (
    clip?: RenderedClip
  ): Promise<{ fileName: string; blob: Blob }> => {
    const baseTitle =
      clip?.title || selectedImages[0]?.name.replace(/\.[^.]+$/, '') || 'AvESLuTion_Kinoframe_Scene';
    let mediaDataUrl = '';
    let mediaKind: 'video' | 'image' = 'image';
    let mediaMimeType = 'image/png';
    let aspectRatio = motionSettings.aspectRatio;
    let durationLabel = `${motionSettings.durationSec}s`;
    const dims = getCanvasDimensions(motionSettings.aspectRatio, motionSettings.exportResolution ?? '720p');
    let resolutionLabel = `${dims.width}×${dims.height}`;

    if (clip) {
      const payload = await urlToBase64Payload(clip.videoUrl, clip.mimeType);
      mediaDataUrl = `data:${payload.mimeType};base64,${payload.data}`;
      mediaKind = 'video';
      mediaMimeType = payload.mimeType;
      aspectRatio = clip.aspectRatio;
      durationLabel = clip.durationLabel;
      resolutionLabel = clip.resolutionLabel;
    } else if (loadedElements.length > 0) {
      mediaDataUrl = await captureStillSnapshot(loadedElements, 0, motionSettings);
      mediaKind = 'image';
      mediaMimeType = 'image/png';
    } else if (selectedImages[0]) {
      const payload = await urlToBase64Payload(selectedImages[0].url, selectedImages[0].mimeType);
      mediaDataUrl = `data:${payload.mimeType};base64,${payload.data}`;
      mediaKind = 'image';
      mediaMimeType = payload.mimeType;
    }

    const summaryPayload = {
      schemaVersion: '1.0',
      app: 'AvESLuTion Kinoframe',
      projectName: baseTitle,
      savedAt: Date.now(),
      motionSettings,
    };

    const html = buildStandaloneSelfHostedHtml({
      title: baseTitle,
      aspectRatio,
      durationLabel,
      resolutionLabel,
      mediaDataUrl,
      mediaKind,
      mediaMimeType,
      projectSummaryJson: JSON.stringify(summaryPayload, null, 2),
    });

    const safeFileName = `${baseTitle.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 60)}_player.html`;
    return {
      fileName: safeFileName,
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
    };
  };

  const handlePublishStandalonePlayerToDrive = async (
    clip?: RenderedClip,
    overwriteFileId?: string
  ) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }
    setDriveError(null);
    setIsDriveSyncing(true);
    try {
      const folders = driveFolders ?? (await ensureDriveVault(token));
      setDriveFolders(folders);
      const { fileName, blob } = await generateStandalonePlayerHtmlBlob(clip);
      await uploadDriveFile(token, {
        name: fileName,
        mimeType: 'text/html',
        blob,
        folderId: folders.subfolders.players,
        category: 'players',
        existingFileId: overwriteFileId,
      });
      await refreshDriveVaultWithToken(token, folders);
      showToast(`Published standalone player "${fileName}" to Google Drive`);
    } catch (err) {
      handleDriveError(err, 'Failed to publish standalone player to Google Drive.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const handleDownloadStandalonePlayerLocal = async (clip?: RenderedClip) => {
    try {
      const { fileName, blob } = await generateStandalonePlayerHtmlBlob(clip);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Downloaded standalone HTML player "${fileName}"`);
    } catch {
      showToast('Unable to build standalone HTML player');
    }
  };

  const handleDeleteDriveFile = async (file: DriveVaultFile) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      return;
    }
    setDriveError(null);
    setIsDriveSyncing(true);
    try {
      await deleteDriveFile(token, file.id);
      setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
      showToast(`Deleted "${file.name}" from Google Drive`);
    } catch (err) {
      handleDriveError(err, 'Failed to delete file from Google Drive.');
    } finally {
      setIsDriveSyncing(false);
    }
  };

  const isBusy = isRenderingLocal || isGeneratingAi;
  const busyLabel = isRenderingLocal
    ? `Rendering ${localRenderProgress}%`
    : 'Generating...';
  const defaultProjectName =
    selectedImages[0]?.name.replace(/\.[^.]+$/, '') || 'AvESLuTion_Kinoframe_Scene';

  return (
    <div className="min-h-screen bg-[#0A0A0C] text-[#F4F4F6] flex flex-col">
      <TopBar
        activeNav={activeNav}
        onSelectNav={handleSelectNav}
        studioMode={studioMode}
        exportsCount={clips.length}
        driveConnected={driveConnected}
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
          driveConnected={driveConnected}
          isSyncingDrive={isDriveSyncing}
          onPlayClip={handlePlayClipFromExports}
          onUploadClipToDrive={handleUploadClipToDrive}
          onDeleteClip={handleDeleteClip}
          onReturnToStage={() => setActiveNav('stage')}
        />
      ) : activeNav === 'drive' ? (
        <DriveVaultPanel
          user={driveUser}
          isConnected={driveConnected}
          isSigningIn={isDriveSigningIn}
          isSyncing={isDriveSyncing}
          driveError={driveError}
          vaultFolderUrl={driveFolders?.rootWebViewLink ?? null}
          vaultFiles={driveFiles}
          defaultProjectName={defaultProjectName}
          customPresetsCount={customPresets.length}
          clips={clips}
          onSignIn={handleDriveSignIn}
          onSignOut={handleDriveSignOut}
          onRefreshVault={handleRefreshDriveVault}
          onSaveProjectToDrive={handleSaveProjectToDrive}
          onLoadProjectFromDrive={handleLoadProjectFromDrive}
          onSyncPresetsToDrive={handleSyncPresetsToDrive}
          onImportPresetsFromDrive={handleImportPresetsFromDrive}
          onUploadClipToDrive={handleUploadClipToDrive}
          onPlayDriveVideo={handlePlayDriveVideo}
          onPublishStandalonePlayer={handlePublishStandalonePlayerToDrive}
          onDownloadStandalonePlayerLocal={handleDownloadStandalonePlayerLocal}
          onDeleteDriveFile={handleDeleteDriveFile}
          onReturnToStage={() => setActiveNav('stage')}
        />
      ) : (
        <main id="main-stage" className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Left/Center Main Cinema Stage + Multi-Track Timeline + Filmstrip */}
          <div className="flex-1 min-w-0 flex flex-col p-4 sm:p-5 lg:h-[calc(100vh-3.5rem)] lg:overflow-y-auto">
            {localError && (
              <div
                role="alert"
                className="mb-3 px-4 py-2.5 rounded-lg bg-red-950/40 border border-red-500/35 text-xs text-red-200 flex items-center justify-between gap-4 shrink-0"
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
              isPlaying={isPlaying}
              onTogglePlaying={() => setIsPlaying((p) => !p)}
              showPins={showPins}
              onTogglePins={() => setShowPins((p) => !p)}
              canUndo={historyPast.length > 0}
              canRedo={historyFuture.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              selectedEffectId={selectedEffectId}
              onSelectEffect={setSelectedEffectId}
              onMoveEffect={handleMoveEffect}
              onRotateEffect={handleRotateEffect}
              onToggleEffectEnabled={handleToggleEffectEnabled}
              onUpdateEffectTiming={handleUpdateEffectTiming}
              onAutoStaggerEffects={handleAutoStaggerEffects}
              onSyncAllEffects={handleSyncAllEffects}
              onAutoStage={handleAutoStage}
              onCaptureSnapshot={handleCaptureSnapshot}
              onToggleAudio={() =>
                updateMotionWithHistory((prev) => ({
                  ...prev,
                  audioEnabled: !prev.audioEnabled,
                }))
              }
              aiAspectRatio={aiSettings.aspectRatio}
              aiDurationLabel={aiSettings.duration}
              activeClip={activeClip}
              onExitClipPreview={() => setActiveClipId(null)}
              onUpdateFocalPoint={(x, y) =>
                updateMotionWithHistory((prev) => ({ ...prev, focalX: x, focalY: y }), 450)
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
              onReorderImage={handleReorderImage}
              onRemoveImage={handleRemoveImage}
            />
          </div>

          {/* Right Studio Inspector */}
          <InspectorPanel
            studioMode={studioMode}
            onChangeMode={handleChangeMode}
            browserTab={browserTab}
            onChangeBrowserTab={handleChangeBrowserTab}
            motionSettings={motionSettings}
            onChangeMotion={(patch) =>
              updateMotionWithHistory((prev) => ({ ...prev, ...patch }), 450)
            }
            selectedEffectId={selectedEffectId}
            onSelectEffect={setSelectedEffectId}
            onAddEffect={handleAddEffect}
            onUpdateEffect={handleUpdateEffect}
            onReorderEffect={handleReorderEffect}
            onDuplicateEffect={handleDuplicateEffect}
            onDeleteEffect={handleDeleteEffect}
            onClearEffects={handleClearEffects}
            customPresets={customPresets}
            builtInPresets={BUILT_IN_PRESETS}
            onSavePreset={handleSavePreset}
            onApplyPreset={handleApplyPreset}
            onUpdatePreset={handleUpdatePreset}
            onRenamePreset={handleRenamePreset}
            onDeletePreset={handleDeletePreset}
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

      <OfflineIndicator />

      {/* Quiet dismissible studio feedback toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-md bg-[#181820] border border-[#32323F] text-xs font-medium text-[#F4F4F6] shadow-lg inline-flex items-center gap-3"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="text-[#8E8E9B] hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
