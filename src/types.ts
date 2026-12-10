export type AspectRatio = '16:9' | '9:16';

export type StudioMode = 'browser' | 'ai';

export type NavSection = 'stage' | 'motion' | 'ai' | 'exports' | 'drive';

export type BrowserInspectorTab = 'effects' | 'camera' | 'presets';

export type AutoStageStyle =
  | 'anime-powerup'
  | 'boss-clash'
  | 'arcane-ritual'
  | 'cinema-trailer';

export type ExportResolution = '720p' | '1080p';

export type ExportFps = 30 | 60;

export type CameraPreset =
  | 'push-in'
  | 'pull-out'
  | 'pan-right'
  | 'pan-left'
  | 'orbit'
  | 'impact-shake';

export type MotionEase = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'custom';

export type CubicBezierPoints = [number, number, number, number];

export type EffectCategory = 'anime' | 'elemental' | 'action' | 'optical' | 'glitch';

export type EffectType =
  | 'thunder'
  | 'fire'
  | 'water'
  | 'ice'
  | 'energy'
  | 'slash'
  | 'wind'
  | 'smoke'
  | 'lens-flare'
  | 'god-rays'
  | 'saber-beam'
  | 'shockwave'
  | 'rgb-glitch'
  | 'bokeh'
  | 'light-leak'
  | 'cyber-portal'
  | 'speed-lines'
  | 'rain-sparks'
  | 'laser-eyes'
  | 'kamehameha'
  | 'summoning-rune'
  | 'super-aura'
  | 'spirit-bomb'
  | 'sakura-storm'
  | 'anime-glint'
  | 'impact-frame';

export type ColorGradePreset =
  | 'original'
  | 'dark-cavern'
  | 'ember-cinema'
  | 'frost-steel'
  | 'anime-pop';

export interface EffectEmitter {
  id: string;
  type: EffectType;
  label: string;
  x: number; // 0 to 1 normalized in frame space
  y: number; // 0 to 1 normalized in frame space
  scale: number; // 0.4 to 2.0
  intensity: number; // 0 to 100
  rotation: number; // -180 to 180 degrees
  hueShift?: number; // -180 to 180 degrees color tint shift
  particleGravity: number; // 0 to 100 pull toward animation focal point
  startPct: number; // 0 to 1 clip timeline start
  endPct: number; // 0 to 1 clip timeline end
  enabled: boolean;
}

export interface SourceImage {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  width?: number;
  height?: number;
  selected: boolean;
}

export interface MotionSettings {
  aspectRatio: AspectRatio;
  durationSec: number;
  cameraPreset: CameraPreset;
  motionEase: MotionEase;
  motionBezier?: CubicBezierPoints;
  effectsBezier?: CubicBezierPoints;
  motionIntensity: number; // 0 to 100
  focalX: number; // 0 to 1
  focalY: number; // 0 to 1
  effects: EffectEmitter[];
  vignette: number; // 0 to 100
  colorGrade: ColorGradePreset;
  audioEnabled: boolean;
  audioVolume: number; // 0 to 100
  brandWatermark?: boolean;
  beatSyncImpact?: boolean;
  exportResolution?: ExportResolution;
  exportFps?: ExportFps;
}

export interface MotionPreset {
  id: string;
  name: string;
  builtIn?: boolean;
  createdAt: number;
  settings: Omit<MotionSettings, 'focalX' | 'focalY'>;
}

export interface AiVideoSettings {
  prompt: string;
  aspectRatio: AspectRatio;
  duration: '5s' | '8s' | '10s' | '15s';
  resolution: '720p' | '1080p';
}

export interface RenderedClip {
  id: string;
  title: string;
  source: 'browser' | 'ai';
  videoUrl: string;
  mimeType: string;
  aspectRatio: AspectRatio;
  durationLabel: string;
  resolutionLabel: string;
  hasAudio?: boolean;
  createdAt: number;
  prompt?: string;
  interactionId?: string;
  thumbnailUrl?: string;
  driveFileId?: string;
  driveWebViewLink?: string;
}

export type DriveVaultCategory = 'projects' | 'exports' | 'players' | 'presets';

export interface DriveVaultFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  category: DriveVaultCategory;
}

export interface EmbeddedSourceAsset {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  selected: boolean;
}

export interface KinoframeProjectBundle {
  schemaVersion: '1.0';
  app: 'AvESLuTion Kinoframe';
  projectName: string;
  savedAt: number;
  motionSettings: MotionSettings;
  customPresets: MotionPreset[];
  assets: EmbeddedSourceAsset[];
}
