import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Film,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { EFFECT_CATALOG, EFFECT_CATEGORIES } from '../data/effectsCatalog';
import type {
  AiVideoSettings,
  AspectRatio,
  BrowserInspectorTab,
  CameraPreset,
  ColorGradePreset,
  EffectCategory,
  EffectEmitter,
  EffectType,
  ExportFps,
  ExportResolution,
  MotionEase,
  MotionPreset,
  MotionSettings,
  RenderedClip,
  StudioMode,
} from '../types';
import { EffectIcon } from './EffectIcon';

interface InspectorPanelProps {
  studioMode: StudioMode;
  onChangeMode: (mode: StudioMode) => void;
  browserTab: BrowserInspectorTab;
  onChangeBrowserTab: (tab: BrowserInspectorTab) => void;
  motionSettings: MotionSettings;
  onChangeMotion: (patch: Partial<MotionSettings>) => void;
  selectedEffectId: string | null;
  onSelectEffect: (id: string) => void;
  onAddEffect: (type: EffectType) => void;
  onUpdateEffect: (id: string, patch: Partial<EffectEmitter>) => void;
  onReorderEffect: (id: string, direction: 'up' | 'down') => void;
  onDuplicateEffect: (id: string) => void;
  onDeleteEffect: (id: string) => void;
  onClearEffects: () => void;
  customPresets: MotionPreset[];
  builtInPresets: MotionPreset[];
  onSavePreset: (name: string) => void;
  onApplyPreset: (preset: MotionPreset) => void;
  onUpdatePreset: (id: string) => void;
  onRenamePreset: (id: string, nextName: string) => void;
  onDeletePreset: (id: string) => void;
  aiSettings: AiVideoSettings;
  onChangeAi: (patch: Partial<AiVideoSettings>) => void;
  selectedCount: number;
  isRenderingLocal: boolean;
  onRenderLocal: () => void;
  isGeneratingAi: boolean;
  aiError: string | null;
  onGenerateAi: () => void;
  activeAiClip: RenderedClip | null;
  onEditAiClip: (instruction: string) => void;
  onExtendAiClip: (instruction: string, duration: '5s' | '10s') => void;
}

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'push-in', label: 'Push In' },
  { id: 'pull-out', label: 'Pull Out' },
  { id: 'pan-right', label: 'Pan Right' },
  { id: 'pan-left', label: 'Pan Left' },
  { id: 'orbit', label: 'Arc Orbit' },
  { id: 'impact-shake', label: 'Impact Shake' },
];

const MOTION_EASES: Array<{ id: MotionEase; label: string; hint: string }> = [
  { id: 'linear', label: 'Linear', hint: 'Constant speed' },
  { id: 'ease-in', label: 'Ease-In', hint: 'Accelerates in' },
  { id: 'ease-out', label: 'Ease-Out', hint: 'Smooth landing' },
  { id: 'ease-in-out', label: 'Ease-InOut', hint: 'Cinema S-curve' },
];

const COLOR_GRADES: Array<{ id: ColorGradePreset; label: string }> = [
  { id: 'original', label: 'Original' },
  { id: 'dark-cavern', label: 'Dark Cavern' },
  { id: 'ember-cinema', label: 'Ember Cinema' },
  { id: 'frost-steel', label: 'Frost Steel' },
  { id: 'anime-pop', label: 'High-Contrast' },
];

const HUE_SWATCHES: Array<{ label: string; deg: number; swatch: string }> = [
  { label: 'Orig', deg: 0, swatch: 'bg-gradient-to-tr from-[#A1A1AF] to-white' },
  { label: '+45°', deg: 45, swatch: 'bg-emerald-400' },
  { label: '+110°', deg: 110, swatch: 'bg-cyan-400' },
  { label: '+165°', deg: 165, swatch: 'bg-blue-500' },
  { label: '-115°', deg: -115, swatch: 'bg-fuchsia-500' },
  { label: '-45°', deg: -45, swatch: 'bg-rose-500' },
];

const AI_PROMPT_PRESETS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Lightning Surge',
    prompt:
      'Violet lightning arcs violently across the knight’s armor while golden-cyan energy spirals outward from his hands; cloak and spiky blond hair whip in the cavern wind with a dramatic slow push-in camera.',
  },
  {
    label: 'Fire & Embers',
    prompt:
      'Roaring flames erupt around the subject as glowing sparks spiral upward, dynamic heat shimmer and dramatic camera push-in.',
  },
  {
    label: 'Ice & Frost',
    prompt:
      'Crystalline frost spreads across the ground with swirling glacial mist, shimmering ice shards orbiting the action pose in slow motion.',
  },
];

function EaseCurveGlyph({ ease, active }: { ease: MotionEase; active: boolean }) {
  const stroke = active ? '#F2B705' : '#8E8E9B';
  let path = 'M2 11 L16 2';
  if (ease === 'ease-in') {
    path = 'M2 11 C10 11, 14 8, 16 2';
  } else if (ease === 'ease-out') {
    path = 'M2 11 C4 5, 8 2, 16 2';
  } else if (ease === 'ease-in-out') {
    path = 'M2 11 C8 11, 10 2, 16 2';
  }

  return (
    <svg
      width="18"
      height="13"
      viewBox="0 0 18 13"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d={path} stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function InspectorPanel({
  studioMode,
  onChangeMode,
  browserTab,
  onChangeBrowserTab,
  motionSettings,
  onChangeMotion,
  selectedEffectId,
  onSelectEffect,
  onAddEffect,
  onUpdateEffect,
  onReorderEffect,
  onDuplicateEffect,
  onDeleteEffect,
  onClearEffects,
  customPresets,
  builtInPresets,
  onSavePreset,
  onApplyPreset,
  onUpdatePreset,
  onRenamePreset,
  onDeletePreset,
  aiSettings,
  onChangeAi,
  selectedCount,
  isRenderingLocal,
  onRenderLocal,
  isGeneratingAi,
  aiError,
  onGenerateAi,
  activeAiClip,
  onEditAiClip,
  onExtendAiClip,
}: InspectorPanelProps) {
  const [libraryExpanded, setLibraryExpanded] = useState(true);
  const [effectCategory, setEffectCategory] = useState<'all' | EffectCategory>('anime');
  const [effectSearch, setEffectSearch] = useState('');
  const [editingEffectId, setEditingEffectId] = useState<string | null>(null);
  const [editingEffectName, setEditingEffectName] = useState('');
  const [newPresetName, setNewPresetName] = useState('');
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [editingPresetName, setEditingPresetName] = useState('');
  const [followUpPrompt, setFollowUpPrompt] = useState('');
  const [extendDuration, setExtendDuration] = useState<'5s' | '10s'>('5s');

  const aspectOptions: Array<{ value: AspectRatio; label: string }> = [
    { value: '16:9', label: '16:9 Landscape' },
    { value: '9:16', label: '9:16 Portrait' },
  ];

  const filteredEffects = useMemo(() => {
    const query = effectSearch.trim().toLowerCase();
    return EFFECT_CATALOG.filter((item) => {
      if (effectCategory !== 'all' && item.category !== effectCategory) return false;
      if (!query) return true;
      return (
        item.label.toLowerCase().includes(query) ||
        item.subtitle.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query)
      );
    });
  }, [effectCategory, effectSearch]);

  const selectedEffect =
    motionSettings.effects.find((item) => item.id === selectedEffectId) ?? null;

  const handleSavePresetSubmit = () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setNewPresetName('');
  };

  const commitPresetRename = (id: string) => {
    const trimmed = editingPresetName.trim();
    if (trimmed) {
      onRenamePreset(id, trimmed);
    }
    setEditingPresetId(null);
    setEditingPresetName('');
  };

  const commitEffectRename = (id: string) => {
    const trimmed = editingEffectName.trim();
    if (trimmed) {
      onUpdateEffect(id, { label: trimmed });
    }
    setEditingEffectId(null);
    setEditingEffectName('');
  };

  const exportRes: ExportResolution = motionSettings.exportResolution ?? '720p';
  const exportFps: ExportFps = motionSettings.exportFps ?? 30;

  return (
    <aside className="w-full lg:w-[410px] xl:w-[430px] shrink-0 bg-[#121216] border-t lg:border-t-0 lg:border-l border-[#222229] flex flex-col lg:h-[calc(100vh-3.5rem)] lg:sticky lg:top-14">
      {/* Mode Switcher & Sub-Tabs */}
      <div className="p-4 pb-3.5 border-b border-[#222229] shrink-0">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0A0A0C] border border-[#222229]">
          <button
            type="button"
            onClick={() => onChangeMode('browser')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              studioMode === 'browser'
                ? 'bg-[#1F1F27] text-[#F4F4F6]'
                : 'text-[#8E8E9B] hover:text-[#D4D4DC]'
            }`}
          >
            Browser Motion
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('ai')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              studioMode === 'ai'
                ? 'bg-[#1F1F27] text-[#F4F4F6]'
                : 'text-[#8E8E9B] hover:text-[#D4D4DC]'
            }`}
          >
            AI Video
          </button>
        </div>

        {studioMode === 'browser' ? (
          <div className="grid grid-cols-3 gap-1 mt-3 pt-3 border-t border-[#1D1D25]">
            {(
              [
                { id: 'effects', label: 'Effects' },
                { id: 'camera', label: 'Camera & Look' },
                {
                  id: 'presets',
                  label: customPresets.length > 0 ? `Presets (${customPresets.length})` : 'Presets',
                },
              ] as const
            ).map((tab) => {
              const active = browserTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeBrowserTab(tab.id)}
                  className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#F2B705]/15 text-[#F2B705]'
                      : 'text-[#8E8E9B] hover:text-[#E4E4EC] hover:bg-[#191920]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-[#8E8E9B] mt-2.5 leading-relaxed">
            Generative image-to-video powered by gemini-omni-1.2-flash via the Gemini Interactions API.
          </p>
        )}
      </div>

      {/* Inspector Scroll Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
        {studioMode === 'browser' ? (
          browserTab === 'effects' ? (
            <>
              {/* Collapsible Effects Library (eliminates cramped nested scrollbar trap) */}
              <div>
                <button
                  type="button"
                  onClick={() => setLibraryExpanded((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 mb-2 text-left group cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-[#D4D4DC] group-hover:text-white transition-colors">
                      Effects Library
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#8E8E9B]">
                      {filteredEffects.length} / {EFFECT_CATALOG.length} VFX
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#8E8E9B] group-hover:text-[#F2B705] transition-colors">
                    <span>{libraryExpanded ? 'Collapse' : 'Browse'}</span>
                    {libraryExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </span>
                </button>

                {libraryExpanded && (
                  <>
                    {/* Search Input */}
                    <div className="relative mb-2">
                      <Search
                        className="w-3.5 h-3.5 text-[#7D7D8A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={effectSearch}
                        onChange={(e) => setEffectSearch(e.target.value)}
                        placeholder="Search laser, kamehameha, rune, flare..."
                        aria-label="Search effects library"
                        className="w-full rounded-md bg-[#0A0A0C] border border-[#25252E] focus:border-[#F2B705] focus:outline-none pl-8 pr-7 py-1.5 text-xs text-[#F4F4F6] placeholder:text-[#636370]"
                      />
                      {effectSearch && (
                        <button
                          type="button"
                          onClick={() => setEffectSearch('')}
                          aria-label="Clear effect search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7D7D8A] hover:text-[#F4F4F6] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {/* Category Filter Tabs */}
                    <div
                      role="tablist"
                      aria-label="Effect categories"
                      className="flex flex-wrap items-center gap-1 pb-2.5"
                    >
                      {EFFECT_CATEGORIES.map((cat) => {
                        const active = effectCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setEffectCategory(cat.id)}
                            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-[#F2B705]/15 text-[#F2B705]'
                                : 'bg-[#17171D] text-[#8E8E9B] hover:text-[#E4E4EC]'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Library Grid */}
                    {filteredEffects.length === 0 ? (
                      <p className="text-xs text-[#7D7D8A] py-4 text-center">
                        No matching effects. Try clearing the search filter.
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        {filteredEffects.map((item) => (
                          <button
                            key={item.type}
                            type="button"
                            onClick={() => onAddEffect(item.type)}
                            className="flex items-start gap-2 px-2.5 py-2 rounded-md text-left bg-[#17171D] hover:bg-[#20202A] border border-[#26262F] hover:border-[#F2B705]/60 transition-colors cursor-pointer"
                          >
                            <EffectIcon type={item.type} className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-[#E4E4EC] truncate leading-tight">
                                {item.label}
                              </div>
                              <div className="text-[10px] text-[#848493] truncate mt-0.5 leading-tight">
                                {item.subtitle}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Active Effect Layers List (with z-order & rename) */}
              <div className="pt-4 border-t border-[#222229]">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-medium text-[#D4D4DC]">
                    Placed Layers ({motionSettings.effects.length})
                  </span>
                  {motionSettings.effects.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearEffects}
                      className="text-[11px] text-[#8E8E9B] hover:text-red-400 transition-colors cursor-pointer"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {motionSettings.effects.length === 0 ? (
                  <p className="text-xs text-[#7D7D8A] py-2">
                    No effects placed yet. Pick any effect above or run Auto-Stage on the canvas.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {motionSettings.effects.map((emitter, index) => {
                      const isSelected = emitter.id === selectedEffectId;
                      const isRenaming = editingEffectId === emitter.id;
                      return (
                        <div
                          key={emitter.id}
                          className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-md border transition-colors ${
                            isSelected
                              ? 'bg-[#1D1D26] border-[#F2B705]'
                              : 'bg-[#15151B] border-[#24242C] hover:border-[#343440]'
                          }`}
                        >
                          {isRenaming ? (
                            <div className="flex items-center gap-1.5 flex-1 min-w-0">
                              <input
                                type="text"
                                value={editingEffectName}
                                onChange={(e) => setEditingEffectName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitEffectRename(emitter.id);
                                  if (e.key === 'Escape') setEditingEffectId(null);
                                }}
                                autoFocus
                                className="flex-1 min-w-0 rounded bg-[#0A0A0C] border border-[#F2B705] px-2 py-0.5 text-xs text-[#F4F4F6] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => commitEffectRename(emitter.id)}
                                aria-label="Save layer name"
                                className="p-1 text-[#F2B705] hover:text-[#F7C734] cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectEffect(emitter.id)}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer py-0.5"
                            >
                              <EffectIcon type={emitter.type} />
                              <span
                                className={`text-xs font-medium truncate ${
                                  emitter.enabled ? 'text-[#F4F4F6]' : 'text-[#6D6D7A] line-through'
                                }`}
                              >
                                {emitter.label}
                              </span>
                            </button>
                          )}

                          {!isRenaming && (
                            <div className="flex items-center gap-0.5 shrink-0">
                              {motionSettings.effects.length > 1 && (
                                <>
                                  <button
                                    type="button"
                                    disabled={index === 0}
                                    onClick={() => onReorderEffect(emitter.id, 'up')}
                                    aria-label={`Move ${emitter.label} behind`}
                                    title="Move behind (lower layer)"
                                    className="p-1 text-[#7D7D8A] hover:text-[#F4F4F6] disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowUp className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={index === motionSettings.effects.length - 1}
                                    onClick={() => onReorderEffect(emitter.id, 'down')}
                                    aria-label={`Move ${emitter.label} forward`}
                                    title="Move forward (top layer)"
                                    className="p-1 text-[#7D7D8A] hover:text-[#F4F4F6] disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowDown className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingEffectId(emitter.id);
                                  setEditingEffectName(emitter.label);
                                }}
                                aria-label={`Rename ${emitter.label}`}
                                title="Rename layer"
                                className="p-1 text-[#8E8E9B] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateEffect(emitter.id, { enabled: !emitter.enabled })
                                }
                                aria-label={emitter.enabled ? `Hide ${emitter.label}` : `Show ${emitter.label}`}
                                title={emitter.enabled ? 'Hide layer' : 'Show layer'}
                                className="p-1 text-[#8E8E9B] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                              >
                                {emitter.enabled ? (
                                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onDuplicateEffect(emitter.id)}
                                aria-label={`Duplicate ${emitter.label}`}
                                title="Duplicate layer"
                                className="p-1 text-[#8E8E9B] hover:text-[#F4F4F6] transition-colors cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteEffect(emitter.id)}
                                aria-label={`Remove ${emitter.label}`}
                                title="Delete layer"
                                className="p-1 text-[#8E8E9B] hover:text-red-400 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Selected Effect Fine-Tuning */}
                {selectedEffect && (
                  <div className="mt-4 pt-4 border-t border-[#222229] space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-medium text-[#F4F4F6]">
                        <EffectIcon type={selectedEffect.type} />
                        <span className="truncate">{selectedEffect.label} Controls</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateEffect(selectedEffect.id, {
                            x: 0.5,
                            y: 0.5,
                            rotation: 0,
                            hueShift: 0,
                            particleGravity: 0,
                            startPct: 0,
                            endPct: 1,
                          })
                        }
                        className="text-[11px] text-[#8E8E9B] hover:text-[#F4F4F6] transition-colors cursor-pointer shrink-0"
                      >
                        Reset
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-[#A1A1AF]">Position X</span>
                          <span className="font-mono tabular-nums text-[#F4F4F6]">
                            {Math.round(selectedEffect.x * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          value={Math.round(selectedEffect.x * 100)}
                          onChange={(e) =>
                            onUpdateEffect(selectedEffect.id, { x: Number(e.target.value) / 100 })
                          }
                          className="studio-slider w-full"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-[#A1A1AF]">Position Y</span>
                          <span className="font-mono tabular-nums text-[#F4F4F6]">
                            {Math.round(selectedEffect.y * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          value={Math.round(selectedEffect.y * 100)}
                          onChange={(e) =>
                            onUpdateEffect(selectedEffect.id, { y: Number(e.target.value) / 100 })
                          }
                          className="studio-slider w-full"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-[#A1A1AF]">Effect Size</span>
                        <span className="font-mono tabular-nums text-[#F4F4F6]">
                          {Math.round(selectedEffect.scale * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={40}
                        max={200}
                        value={Math.round(selectedEffect.scale * 100)}
                        onChange={(e) =>
                          onUpdateEffect(selectedEffect.id, { scale: Number(e.target.value) / 100 })
                        }
                        className="studio-slider w-full"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-[#A1A1AF]">Intensity</span>
                        <span className="font-mono tabular-nums text-[#F4F4F6]">
                          {selectedEffect.intensity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={selectedEffect.intensity}
                        onChange={(e) =>
                          onUpdateEffect(selectedEffect.id, { intensity: Number(e.target.value) })
                        }
                        className="studio-slider w-full"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-[#A1A1AF]">Angle</span>
                        <span className="font-mono tabular-nums text-[#F4F4F6]">
                          {selectedEffect.rotation}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={selectedEffect.rotation}
                        onChange={(e) =>
                          onUpdateEffect(selectedEffect.id, { rotation: Number(e.target.value) })
                        }
                        className="studio-slider w-full"
                      />
                    </div>

                    {/* Color Hue Shift + Quick Tint Swatches */}
                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-[#A1A1AF]">Color Hue Shift</span>
                        <span className="font-mono tabular-nums text-[#F4F4F6]">
                          {(selectedEffect.hueShift ?? 0) > 0
                            ? `+${selectedEffect.hueShift}°`
                            : `${selectedEffect.hueShift ?? 0}°`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={selectedEffect.hueShift ?? 0}
                        onChange={(e) =>
                          onUpdateEffect(selectedEffect.id, { hueShift: Number(e.target.value) })
                        }
                        aria-label="Color Hue Shift"
                        className="studio-slider w-full"
                      />
                      <div className="grid grid-cols-6 gap-1.5 mt-2">
                        {HUE_SWATCHES.map((sw) => {
                          const active = (selectedEffect.hueShift ?? 0) === sw.deg;
                          return (
                            <button
                              key={sw.label}
                              type="button"
                              onClick={() => onUpdateEffect(selectedEffect.id, { hueShift: sw.deg })}
                              title={`Shift hue ${sw.label}`}
                              className={`flex items-center justify-center gap-1 py-1 rounded border text-[10px] font-mono tabular-nums transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#1F1F29] border-[#F2B705] text-[#F4F4F6]'
                                  : 'bg-[#15151B] border-[#25252E] text-[#8E8E9B] hover:text-[#F4F4F6]'
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full shrink-0 ${sw.swatch}`} />
                              <span>{sw.label === 'Orig' ? '0°' : sw.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-[#A1A1AF]">Particle Gravity</span>
                        <span className="font-mono tabular-nums text-[#F4F4F6]">
                          {selectedEffect.particleGravity ?? 0}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={selectedEffect.particleGravity ?? 0}
                        onChange={(e) =>
                          onUpdateEffect(selectedEffect.id, {
                            particleGravity: Number(e.target.value),
                          })
                        }
                        aria-label="Particle Gravity"
                        className="studio-slider w-full"
                      />
                      <p className="text-[11px] text-[#7D7D8A] mt-1">
                        Pulls particles and arcs toward the Camera Aim focal point (shown as a dotted line).
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : browserTab === 'camera' ? (
            <>
              {/* Aspect Ratio & Duration */}
              <div>
                <label className="block text-xs font-medium text-[#D4D4DC] mb-2">
                  Aspect Ratio
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {aspectOptions.map((opt) => {
                    const active = motionSettings.aspectRatio === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangeMotion({ aspectRatio: opt.value })}
                        className={`px-3 py-2 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#F2B705]/12 border-[#F2B705] text-[#F4F4F6]'
                            : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-[#D4D4DC]">Duration</label>
                  <span className="text-xs font-mono tabular-nums text-[#8E8E9B]">
                    {motionSettings.durationSec}s · {exportFps} fps
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[4, 6, 8, 12].map((sec) => {
                    const active = motionSettings.durationSec === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onChangeMotion({ durationSec: sec })}
                        className={`py-2 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#F2B705]/12 border-[#F2B705] text-[#F4F4F6]'
                            : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {sec}s
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Export Quality & Frame Rate */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#D4D4DC] mb-1.5">
                    Export Quality
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['720p', '1080p'] as const).map((res) => {
                      const active = exportRes === res;
                      return (
                        <button
                          key={res}
                          type="button"
                          onClick={() => onChangeMotion({ exportResolution: res })}
                          className={`py-1.5 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#F2B705]/12 border-[#F2B705] text-[#F4F4F6]'
                              : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                          }`}
                        >
                          {res}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D4D4DC] mb-1.5">
                    Frame Rate
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([30, 60] as const).map((fps) => {
                      const active = exportFps === fps;
                      return (
                        <button
                          key={fps}
                          type="button"
                          onClick={() => onChangeMotion({ exportFps: fps })}
                          className={`py-1.5 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#F2B705]/12 border-[#F2B705] text-[#F4F4F6]'
                              : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                          }`}
                        >
                          {fps} fps
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Camera Motion */}
              <div className="pt-4 border-t border-[#222229]">
                <label className="block text-xs font-medium text-[#D4D4DC] mb-2">
                  Camera Motion
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {CAMERA_PRESETS.map((preset) => {
                    const active = motionSettings.cameraPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onChangeMotion({ cameraPreset: preset.id })}
                        className={`px-3 py-2 rounded-md text-xs font-medium border text-left transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#1E1E26] border-[#F2B705] text-[#F4F4F6]'
                            : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3.5">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-[#A1A1AF]">Motion Intensity</span>
                    <span className="font-mono tabular-nums text-[#F4F4F6]">
                      {motionSettings.motionIntensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={motionSettings.motionIntensity}
                    onChange={(e) => onChangeMotion({ motionIntensity: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>

                {/* Motion Ease Selector */}
                <div className="mt-4 pt-3.5 border-t border-[#1D1D25]">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-medium text-[#D4D4DC]">Motion Ease</label>
                    <span className="text-[11px] text-[#8E8E9B]">
                      {MOTION_EASES.find((m) => m.id === (motionSettings.motionEase ?? 'ease-in-out'))?.hint}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Motion Ease"
                    className="grid grid-cols-2 gap-2"
                  >
                    {MOTION_EASES.map((ease) => {
                      const active = (motionSettings.motionEase ?? 'ease-in-out') === ease.id;
                      return (
                        <button
                          key={ease.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => onChangeMotion({ motionEase: ease.id })}
                          className={`inline-flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-[#1E1E26] border-[#F2B705] text-[#F4F4F6]'
                              : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                          }`}
                        >
                          <span>{ease.label}</span>
                          <EaseCurveGlyph ease={ease.id} active={active} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Beat-Sync Impact Camera Punch */}
                <div className="mt-4 pt-3.5 border-t border-[#1D1D25] space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-[#D4D4DC]">
                      <Zap className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
                      <span>Beat-Sync Impact Punch</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeMotion({ beatSyncImpact: !(motionSettings.beatSyncImpact ?? true) })
                      }
                      className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                        motionSettings.beatSyncImpact
                          ? 'bg-[#F2B705]/15 border-[#F2B705]/45 text-[#F2B705]'
                          : 'bg-[#17171D] border-[#27272F] text-[#8E8E9B]'
                      }`}
                    >
                      {motionSettings.beatSyncImpact ? 'Active' : 'Off'}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#8E8E9B] leading-relaxed">
                    Triggers a kinetic camera zoom-kick and flash right when staggered effects cue in on the timeline.
                  </p>
                </div>
              </div>

              {/* Cinema Color Grade & Vignette */}
              <div className="pt-4 border-t border-[#222229] space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[#D4D4DC] mb-2">
                    Cinema Color Grade
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {COLOR_GRADES.map((grade) => {
                      const active = motionSettings.colorGrade === grade.id;
                      return (
                        <button
                          key={grade.id}
                          type="button"
                          onClick={() => onChangeMotion({ colorGrade: grade.id })}
                          className={`px-3 py-2 rounded-md text-xs font-medium border text-left transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-[#1E1E26] border-[#F2B705] text-[#F4F4F6]'
                              : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                          }`}
                        >
                          {grade.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-[#A1A1AF]">Cinema Vignette</span>
                    <span className="font-mono tabular-nums text-[#F4F4F6]">
                      {motionSettings.vignette}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={motionSettings.vignette}
                    onChange={(e) => onChangeMotion({ vignette: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </div>
              </div>

              {/* Procedural Soundscape Settings */}
              <div className="pt-4 border-t border-[#222229] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#D4D4DC]">
                    <Volume2 className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
                    <span>Procedural VFX Audio</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeMotion({ audioEnabled: !motionSettings.audioEnabled })}
                    className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                      motionSettings.audioEnabled
                        ? 'bg-[#F2B705]/15 border-[#F2B705]/45 text-[#F2B705]'
                        : 'bg-[#17171D] border-[#27272F] text-[#8E8E9B]'
                    }`}
                  >
                    {motionSettings.audioEnabled ? 'Enabled' : 'Muted'}
                  </button>
                </div>
                <p className="text-[11px] text-[#8E8E9B] leading-relaxed">
                  Synthesizes stereo thunder, ki beams, summoning chimes, fire, water, and blade audio baked into exported WebM videos.
                </p>
                {motionSettings.audioEnabled && (
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-[#A1A1AF]">Master Volume</span>
                      <span className="font-mono tabular-nums text-[#F4F4F6]">
                        {motionSettings.audioVolume}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={motionSettings.audioVolume}
                      onChange={(e) => onChangeMotion({ audioVolume: Number(e.target.value) })}
                      className="studio-slider w-full"
                    />
                  </div>
                )}
              </div>

              {/* Personal Brand Watermark Stamp */}
              <div className="pt-4 border-t border-[#222229] space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-[#D4D4DC]">
                    <img
                      src="/assets/aistudio/aveslution-logo-cobalt_dd8bafcc.svg"
                      alt="AvESLuTion mark"
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 rounded-[4px] shrink-0"
                    />
                    <span>Brand Watermark</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeMotion({ brandWatermark: !(motionSettings.brandWatermark ?? false) })
                    }
                    className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                      motionSettings.brandWatermark
                        ? 'bg-[#60A5FA]/15 border-[#60A5FA]/50 text-[#93C5FD]'
                        : 'bg-[#17171D] border-[#27272F] text-[#8E8E9B]'
                    }`}
                  >
                    {motionSettings.brandWatermark ? 'Shown' : 'Off'}
                  </button>
                </div>
                <p className="text-[11px] text-[#8E8E9B] leading-relaxed">
                  Adds a subtle AvESLuTion Kinoframe corner mark onto live previews, PNG snapshots, and exported WebM videos.
                </p>
              </div>
            </>
          ) : (
            /* Presets Tab */
            <>
              {/* Save Current Setup */}
              <div>
                <label htmlFor="preset-name-input" className="block text-xs font-medium text-[#D4D4DC] mb-1.5">
                  Save Current Setup
                </label>
                <p className="text-[11px] text-[#8E8E9B] mb-2.5 leading-relaxed">
                  Saves your camera motion, easing, color grade, vignette, audio, and all {motionSettings.effects.length} placed effects for reuse on any photo.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    id="preset-name-input"
                    type="text"
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSavePresetSubmit();
                    }}
                    placeholder="e.g. Boss Fight Thunder"
                    className="flex-1 min-w-0 rounded-md bg-[#0A0A0C] border border-[#27272F] focus:border-[#F2B705] focus:outline-none px-3 py-2 text-xs text-[#F4F4F6] placeholder:text-[#636370]"
                  />
                  <button
                    type="button"
                    disabled={!newPresetName.trim()}
                    onClick={handleSavePresetSubmit}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#F2B705] hover:bg-[#F7C734] disabled:opacity-40 text-[#0A0A0C] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save</span>
                  </button>
                </div>
              </div>

              {/* Saved Custom Presets */}
              <div className="pt-4 border-t border-[#222229]">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-medium text-[#D4D4DC]">
                    Saved Presets ({customPresets.length})
                  </span>
                  <span className="text-[11px] text-[#7D7D8A]">Stored locally</span>
                </div>

                {customPresets.length === 0 ? (
                  <p className="text-xs text-[#7D7D8A] py-2 leading-relaxed">
                    No custom presets saved yet. Name your current animation setup above to reuse it across photos.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {customPresets.map((preset) => {
                      const isEditing = editingPresetId === preset.id;
                      return (
                        <div
                          key={preset.id}
                          className="p-3 rounded-lg bg-[#16161C] border border-[#25252E] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                <input
                                  type="text"
                                  value={editingPresetName}
                                  onChange={(e) => setEditingPresetName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitPresetRename(preset.id);
                                    if (e.key === 'Escape') setEditingPresetId(null);
                                  }}
                                  autoFocus
                                  className="flex-1 min-w-0 rounded bg-[#0A0A0C] border border-[#F2B705] px-2 py-1 text-xs text-[#F4F4F6] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => commitPresetRename(preset.id)}
                                  aria-label="Confirm rename"
                                  className="p-1 text-[#F2B705] hover:text-[#F7C734] cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            ) : (
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#F4F4F6] truncate">
                                  {preset.name}
                                </p>
                                <p className="text-[11px] font-mono tabular-nums text-[#8E8E9B] mt-0.5">
                                  {preset.settings.cameraPreset} · {preset.settings.motionEase ?? 'ease-in-out'} ·{' '}
                                  {preset.settings.effects.length} fx
                                </p>
                              </div>
                            )}

                            {!isEditing && (
                              <button
                                type="button"
                                onClick={() => onApplyPreset(preset)}
                                className="px-2.5 py-1 rounded bg-[#22222C] hover:bg-[#F2B705] text-[#F4F4F6] hover:text-[#0A0A0C] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Apply
                              </button>
                            )}
                          </div>

                          {!isEditing && (
                            <div className="flex items-center gap-3 pt-1.5 border-t border-[#222229] text-[11px] text-[#8E8E9B]">
                              <button
                                type="button"
                                onClick={() => onUpdatePreset(preset.id)}
                                className="inline-flex items-center gap-1 hover:text-[#F4F4F6] transition-colors cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                                <span>Overwrite</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPresetId(preset.id);
                                  setEditingPresetName(preset.name);
                                }}
                                className="inline-flex items-center gap-1 hover:text-[#F4F4F6] transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>Rename</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeletePreset(preset.id)}
                                className="inline-flex items-center gap-1 hover:text-red-400 transition-colors ml-auto cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Built-In Director Starter Presets */}
              <div className="pt-4 border-t border-[#222229]">
                <span className="block text-xs font-medium text-[#D4D4DC] mb-2.5">
                  Starter Action Presets
                </span>
                <div className="space-y-2">
                  {builtInPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#15151B] border border-[#24242C]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F4F4F6] truncate">
                          {preset.name}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-[#8E8E9B] mt-0.5">
                          {preset.settings.cameraPreset} · {preset.settings.motionEase ?? 'ease-in-out'} ·{' '}
                          {preset.settings.effects.length} fx
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onApplyPreset(preset)}
                        className="px-2.5 py-1 rounded bg-[#22222C] hover:bg-[#F2B705] text-[#F4F4F6] hover:text-[#0A0A0C] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )
        ) : (
          /* AI Video Tab */
          <>
            <div className="p-3.5 rounded-lg bg-[#17171D] border border-[#27272F] text-xs text-[#B5B5C3] space-y-2">
              <p className="leading-relaxed">
                AI video generation uses <span className="font-mono text-[#F4F4F6]">gemini-omni-1.2-flash</span>, which requires a billing-enabled API key in AI Studio Settings &gt; Secrets.
              </p>
              <button
                type="button"
                onClick={() => onChangeMode('browser')}
                className="text-[#F2B705] hover:text-[#F7C734] font-medium transition-colors cursor-pointer"
              >
                Use Browser Motion for free local video rendering
              </button>
            </div>

            <div>
              <label htmlFor="ai-motion-prompt" className="block text-xs font-medium text-[#D4D4DC] mb-2">
                Motion Prompt
              </label>
              <textarea
                id="ai-motion-prompt"
                rows={4}
                value={aiSettings.prompt}
                onChange={(e) => onChangeAi({ prompt: e.target.value })}
                placeholder="Describe camera movement, character animation, lighting, and atmosphere..."
                className="w-full rounded-lg bg-[#0A0A0C] border border-[#27272F] focus:border-[#F2B705] focus:outline-none p-3 text-sm text-[#F4F4F6] placeholder:text-[#636370] resize-none leading-relaxed"
              />
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2">
                {AI_PROMPT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onChangeAi({ prompt: preset.prompt })}
                    className="text-xs text-[#8E8E9B] hover:text-[#F2B705] underline underline-offset-4 decoration-[#3A3A46] hover:decoration-[#F2B705] transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D4D4DC] mb-2">
                Aspect Ratio
              </label>
              <div className="grid grid-cols-2 gap-2">
                {aspectOptions.map((opt) => {
                  const active = aiSettings.aspectRatio === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeAi({ aspectRatio: opt.value })}
                      className={`px-3 py-2 rounded-md text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#F2B705]/12 border-[#F2B705] text-[#F4F4F6]'
                          : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#D4D4DC] mb-2">Duration</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['5s', '8s', '10s', '15s'] as const).map((dur) => {
                    const active = aiSettings.duration === dur;
                    return (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => onChangeAi({ duration: dur })}
                        className={`py-1.5 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#F2B705]/12 border-[#F2B705] text-[#F4F4F6]'
                            : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {dur}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#D4D4DC] mb-2">Resolution</label>
                <div className="grid grid-cols-1 gap-1.5">
                  {(['720p', '1080p'] as const).map((res) => {
                    const active = aiSettings.resolution === res;
                    return (
                      <button
                        key={res}
                        type="button"
                        onClick={() => onChangeAi({ resolution: res })}
                        className={`py-1.5 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#F2B705]/12 border-[#F2B705] text-[#F4F4F6]'
                            : 'bg-[#17171D] border-[#27272F] text-[#A1A1AF] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {res}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {aiError && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-950/40 border border-red-500/35 text-xs text-red-200 flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1.5">
                  <p className="font-medium text-red-100">AI Generation Failed</p>
                  <p className="leading-relaxed text-red-200/90">{aiError}</p>
                </div>
              </div>
            )}

            {activeAiClip && activeAiClip.interactionId && (
              <div className="pt-4 border-t border-[#222229] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#D4D4DC]">Edit or Extend Clip</span>
                  <span className="text-[11px] font-mono text-[#8E8E9B]">Multi-turn</span>
                </div>
                <textarea
                  rows={2}
                  value={followUpPrompt}
                  onChange={(e) => setFollowUpPrompt(e.target.value)}
                  placeholder="Describe an edit (e.g. 'Add falling snow') or how the scene continues..."
                  className="w-full rounded-lg bg-[#0A0A0C] border border-[#27272F] focus:border-[#F2B705] focus:outline-none p-2.5 text-xs text-[#F4F4F6] placeholder:text-[#636370] resize-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isGeneratingAi || !followUpPrompt.trim()}
                    onClick={() => onEditAiClip(followUpPrompt)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#1B1B22] hover:bg-[#262630] border border-[#2F2F3B] text-xs font-medium text-[#F4F4F6] disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Edit Clip</span>
                  </button>
                  <button
                    type="button"
                    disabled={isGeneratingAi}
                    onClick={() => onExtendAiClip(followUpPrompt, extendDuration)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#1B1B22] hover:bg-[#262630] border border-[#2F2F3B] text-xs font-medium text-[#F4F4F6] disabled:opacity-45 transition-colors cursor-pointer"
                  >
                    <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Extend +{extendDuration}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtendDuration((d) => (d === '5s' ? '10s' : '5s'))}
                    className="py-2 px-2.5 rounded-md bg-[#0A0A0C] border border-[#27272F] text-xs font-mono tabular-nums text-[#A1A1AF] hover:text-[#F4F4F6] cursor-pointer"
                    title="Toggle extension length"
                  >
                    {extendDuration}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Pinned Bottom Action Footer */}
      <div className="p-4 border-t border-[#222229] bg-[#101014] shrink-0">
        {studioMode === 'browser' ? (
          <button
            type="button"
            disabled={selectedCount === 0 || isRenderingLocal}
            onClick={onRenderLocal}
            className="w-full py-2.5 px-4 rounded-md bg-[#F2B705] hover:bg-[#F7C734] disabled:opacity-45 disabled:cursor-not-allowed text-[#0A0A0C] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {isRenderingLocal ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Film className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {isRenderingLocal
                ? 'Rendering WebM...'
                : motionSettings.audioEnabled
                  ? `Render ${exportRes} Video + Audio (.webm)`
                  : `Render ${exportRes} Video (.webm)`}
            </span>
          </button>
        ) : (
          <button
            type="button"
            disabled={selectedCount === 0 || isGeneratingAi}
            onClick={onGenerateAi}
            className="w-full py-2.5 px-4 rounded-md bg-[#F2B705] hover:bg-[#F7C734] disabled:opacity-45 disabled:cursor-not-allowed text-[#0A0A0C] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {isGeneratingAi ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{isGeneratingAi ? 'Generating Video...' : 'Generate AI Video'}</span>
          </button>
        )}
      </div>
    </aside>
  );
}
