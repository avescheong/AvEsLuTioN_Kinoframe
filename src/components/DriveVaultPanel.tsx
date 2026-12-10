import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  FileCode2,
  Film,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  Sliders,
  Trash2,
} from 'lucide-react';
import type { DriveVaultCategory, DriveVaultFile, RenderedClip } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface DriveVaultPanelProps {
  user: User | null;
  isConnected: boolean;
  isSigningIn: boolean;
  isSyncing: boolean;
  driveError: string | null;
  vaultFolderUrl: string | null;
  vaultFiles: DriveVaultFile[];
  defaultProjectName: string;
  customPresetsCount: number;
  clips: RenderedClip[];
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onRefreshVault: () => Promise<void>;
  onSaveProjectToDrive: (projectName: string, overwriteFileId?: string) => Promise<void>;
  onLoadProjectFromDrive: (file: DriveVaultFile) => Promise<void>;
  onSyncPresetsToDrive: (overwriteFileId?: string) => Promise<void>;
  onImportPresetsFromDrive: (file: DriveVaultFile) => Promise<void>;
  onUploadClipToDrive: (clip: RenderedClip) => Promise<void>;
  onPlayDriveVideo: (file: DriveVaultFile) => Promise<void>;
  onPublishStandalonePlayer: (clip?: RenderedClip, overwriteFileId?: string) => Promise<void>;
  onDownloadStandalonePlayerLocal: (clip?: RenderedClip) => Promise<void>;
  onDeleteDriveFile: (file: DriveVaultFile) => Promise<void>;
  onReturnToStage: () => void;
}

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  action: () => Promise<void>;
}

function formatBytes(raw?: string): string {
  const bytes = Number(raw);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso?: string): string {
  if (!iso) return 'Just now';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function DriveVaultPanel({
  user,
  isConnected,
  isSigningIn,
  isSyncing,
  driveError,
  vaultFolderUrl,
  vaultFiles,
  defaultProjectName,
  customPresetsCount,
  clips,
  onSignIn,
  onSignOut,
  onRefreshVault,
  onSaveProjectToDrive,
  onLoadProjectFromDrive,
  onSyncPresetsToDrive,
  onImportPresetsFromDrive,
  onUploadClipToDrive,
  onPlayDriveVideo,
  onPublishStandalonePlayer,
  onDownloadStandalonePlayerLocal,
  onDeleteDriveFile,
  onReturnToStage,
}: DriveVaultPanelProps) {
  const [projectName, setProjectName] = useState(defaultProjectName);
  const [activeCategory, setActiveCategory] = useState<DriveVaultCategory>('projects');
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const groupedCounts = useMemo(() => {
    const counts: Record<DriveVaultCategory, number> = {
      projects: 0,
      exports: 0,
      players: 0,
      presets: 0,
    };
    for (const f of vaultFiles) {
      counts[f.category] = (counts[f.category] ?? 0) + 1;
    }
    return counts;
  }, [vaultFiles]);

  const visibleFiles = useMemo(
    () => vaultFiles.filter((f) => f.category === activeCategory),
    [vaultFiles, activeCategory]
  );

  const existingPresetsFile = useMemo(
    () => vaultFiles.find((f) => f.category === 'presets' && f.name === 'kinoframe-presets.json'),
    [vaultFiles]
  );

  const handleSaveProjectClick = () => {
    const cleanName = (projectName.trim() || defaultProjectName || 'Kinoframe_Scene').replace(
      /\.kinoframe\.json$/i,
      ''
    );
    const targetFileName = `${cleanName}.kinoframe.json`;
    const existing = vaultFiles.find(
      (f) => f.category === 'projects' && f.name.toLowerCase() === targetFileName.toLowerCase()
    );

    if (existing) {
      setPendingConfirm({
        title: `Overwrite "${existing.name}" in Google Drive?`,
        description:
          'A project bundle with this name already exists in AvESLuTion Kinoframe/Projects. Overwriting will replace its saved camera, easing curves, VFX layers, and embedded source artwork.',
        confirmLabel: 'Overwrite Project',
        action: () => onSaveProjectToDrive(cleanName, existing.id),
      });
      return;
    }
    void onSaveProjectToDrive(cleanName);
  };

  const handleSyncPresetsClick = () => {
    if (existingPresetsFile) {
      setPendingConfirm({
        title: 'Overwrite cloud presets in Google Drive?',
        description: `This will update "${existingPresetsFile.name}" in AvESLuTion Kinoframe/Presets with your ${customPresetsCount} local custom preset(s).`,
        confirmLabel: 'Update Cloud Presets',
        action: () => onSyncPresetsToDrive(existingPresetsFile.id),
      });
      return;
    }
    void onSyncPresetsToDrive();
  };

  const handlePublishPlayerClick = (clip?: RenderedClip) => {
    const baseName = (clip?.title || projectName.trim() || defaultProjectName || 'Kinoframe_Scene')
      .replace(/[^a-z0-9_-]+/gi, '_')
      .slice(0, 60);
    const targetName = `${baseName}_player.html`;
    const existing = vaultFiles.find(
      (f) => f.category === 'players' && f.name.toLowerCase() === targetName.toLowerCase()
    );

    if (existing) {
      setPendingConfirm({
        title: `Overwrite "${existing.name}" in Google Drive?`,
        description:
          'A standalone HTML player with this filename already exists in AvESLuTion Kinoframe/Standalone Players. Proceeding will replace the existing file.',
        confirmLabel: 'Overwrite Player',
        action: () => onPublishStandalonePlayer(clip, existing.id),
      });
      return;
    }
    void onPublishStandalonePlayer(clip);
  };

  const handleRequestDelete = (file: DriveVaultFile) => {
    setPendingConfirm({
      title: `Delete "${file.name}" from Google Drive?`,
      description:
        'This permanently deletes the file from your AvESLuTion Kinoframe Google Drive vault and cannot be undone.',
      confirmLabel: 'Delete File',
      destructive: true,
      action: () => onDeleteDriveFile(file),
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    try {
      await pendingConfirm.action();
      setPendingConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const latestClip = clips[0];

  return (
    <main id="main-stage" className="flex-1 px-6 py-8 max-w-6xl w-full mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-4 pb-5 border-b border-[#222229]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F4F4F6]">
            Google Drive Closed-Loop Vault
          </h1>
          <p className="text-sm text-[#8E8E9B] mt-1">
            Self-host your complete Kinoframe studio projects, custom presets, rendered videos, and portable offline HTML players in your own Google Drive.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {isConnected && vaultFolderUrl && (
            <a
              href={vaultFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#17171F] hover:bg-[#22222D] border border-[#2C2C38] text-xs font-medium text-[#93C5FD] transition-colors whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Open Drive Folder</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            onClick={onReturnToStage}
            className="text-xs font-medium text-[#F2B705] hover:text-[#F7C734] transition-colors whitespace-nowrap cursor-pointer"
          >
            Back to Stage
          </button>
        </div>
      </div>

      {driveError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-red-950/40 border border-red-500/35 text-xs text-red-200 flex items-center justify-between gap-4"
        >
          <span>{driveError}</span>
        </div>
      )}

      {!isConnected ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Primary Google Sign-In Card */}
          <section className="lg:col-span-7 rounded-xl bg-[#121216] border border-[#24242E] p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#2563EB]/15 border border-[#60A5FA]/30 flex items-center justify-center text-[#60A5FA]">
                <Cloud className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#F4F4F6]">
                  Connect Your Personal Google Drive
                </h2>
                <p className="text-xs text-[#8E8E9B] mt-0.5">
                  Uses private app-file access — Kinoframe only touches its own AvESLuTion Kinoframe folder.
                </p>
              </div>
            </div>

            <ul className="space-y-2 text-xs text-[#C4C4D0]">
              <li className="flex items-start gap-2">
                <span className="text-[#F2B705] font-mono">01.</span>
                <span>
                  <strong className="text-[#F4F4F6]">Closed-Loop Project Bundles</strong> — Save &amp; reload full scenes with embedded source images, VFX layers, and custom Bézier curves across devices.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-[#F2B705] font-mono">02.</span>
                <span>
                  <strong className="text-[#F4F4F6]">Self-Hosted HTML5 Players</strong> — Export zero-dependency standalone player packages directly into Drive for instant archiving or sharing.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-[#F2B705] font-mono">03.</span>
                <span>
                  <strong className="text-[#F4F4F6]">Zero External Backend</strong> — Combined with offline PWA installability, your data stays strictly between your browser and your Google Drive.
                </span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void onSignIn()}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      aria-hidden="true"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSigningIn ? 'Connecting...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>
            </div>
          </section>

          {/* Local Self-Hosted Export Card (works even before Drive sign-in) */}
          <section className="lg:col-span-5 rounded-xl bg-[#121216] border border-[#24242E] p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F6]">
                <HardDrive className="w-4 h-4 text-[#F2B705]" aria-hidden="true" />
                <span>Offline Portable Player</span>
              </div>
              <p className="text-xs text-[#8E8E9B] leading-relaxed">
                Need a single self-contained HTML5 file right now? Package your active stage snapshot or latest rendered video with embedded project JSON so it opens offline anywhere.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onDownloadStandalonePlayerLocal(latestClip)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#1A1A23] hover:bg-[#232330] border border-[#2E2E3B] text-xs font-semibold text-[#F4F4F6] transition-colors cursor-pointer"
            >
              <FileCode2 className="w-4 h-4 text-[#F2B705]" aria-hidden="true" />
              <span>
                {latestClip
                  ? 'Download Latest Clip as Standalone HTML'
                  : 'Download Stage as Standalone HTML'}
              </span>
            </button>
          </section>
        </div>
      ) : (
        <>
          {/* Connected Account Strip + Quick Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Save Current Studio Project Bundle */}
            <section className="lg:col-span-7 rounded-xl bg-[#121216] border border-[#24242E] p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Google account'}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full ring-1 ring-white/15 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-[#2563EB]/20 border border-[#60A5FA]/35 flex items-center justify-center text-xs font-semibold text-[#93C5FD] shrink-0">
                      {(user?.displayName || user?.email || 'G')[0]?.toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#F4F4F6] truncate">
                      {user?.displayName || user?.email || 'Connected to Google Drive'}
                    </p>
                    <p className="text-[11px] text-[#8E8E9B] truncate">
                      Vault: AvESLuTion Kinoframe/
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void onRefreshVault()}
                    title="Refresh Google Drive vault"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181820] hover:bg-[#23232E] border border-[#2A2A35] text-xs text-[#D4D4DC] cursor-pointer disabled:opacity-45"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Sync</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onSignOut()}
                    title="Disconnect Google Drive"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#181820] hover:bg-red-950/40 border border-[#2A2A35] hover:border-red-500/40 text-xs text-[#A1A1AF] hover:text-red-300 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-[#222229] space-y-2">
                <label htmlFor="drive-project-name" className="block text-xs font-medium text-[#D4D4DC]">
                  Save Closed-Loop Project Bundle to Drive
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    id="drive-project-name"
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === 'Enter') handleSaveProjectClick();
                    }}
                    placeholder="e.g. Kai_Blade_Scene_v1"
                    className="flex-1 min-w-0 rounded-md bg-[#0A0A0C] border border-[#27272F] focus:border-[#F2B705] focus:outline-none px-3 py-2 text-xs text-[#F4F4F6] placeholder:text-[#636370]"
                  />
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={handleSaveProjectClick}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#F2B705] hover:bg-[#F7C734] disabled:opacity-45 text-[#0A0A0C] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isSyncing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Save Project</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#7D7D8A]">
                  Embeds selected source frames, VFX emitters, camera aim, and cubic-Bézier curves into one self-contained `.kinoframe.json` file.
                </p>
              </div>
            </section>

            {/* Presets & Standalone Player Publishing */}
            <section className="lg:col-span-5 rounded-xl bg-[#121216] border border-[#24242E] p-5 flex flex-col justify-between gap-3">
              <div className="space-y-2.5">
                <h2 className="text-xs font-semibold text-[#D4D4DC]">
                  Self-Hosting &amp; Preset Backup
                </h2>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => handlePublishPlayerClick(latestClip)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#181822] hover:bg-[#222230] border border-[#2B2B39] text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer disabled:opacity-45"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <FileCode2 className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {latestClip
                          ? 'Host Latest Video as Standalone HTML'
                          : 'Host Current Stage as Standalone HTML'}
                      </span>
                    </span>
                    <CloudUpload className="w-3.5 h-3.5 text-[#8E8E9B] shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={handleSyncPresetsClick}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#181822] hover:bg-[#222230] border border-[#2B2B39] text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer disabled:opacity-45"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Sliders className="w-3.5 h-3.5 text-[#F2B705] shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        Backup Custom Presets ({customPresetsCount}) to Drive
                      </span>
                    </span>
                    <CloudUpload className="w-3.5 h-3.5 text-[#8E8E9B] shrink-0" aria-hidden="true" />
                  </button>

                  {latestClip && (
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void onUploadClipToDrive(latestClip)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#181822] hover:bg-[#222230] border border-[#2B2B39] text-xs font-medium text-[#F4F4F6] transition-colors cursor-pointer disabled:opacity-45"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Film className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                        <span className="truncate">Upload Latest Clip ({latestClip.durationLabel})</span>
                      </span>
                      <CloudUpload className="w-3.5 h-3.5 text-[#8E8E9B] shrink-0" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-[#7D7D8A]">
                All updates or deletions in Google Drive always ask for confirmation first.
              </p>
            </section>
          </div>

          {/* Vault Browser Tabs */}
          <section className="rounded-xl bg-[#121216] border border-[#24242E] overflow-hidden">
            <div
              role="tablist"
              aria-label="Google Drive vault categories"
              className="flex items-center gap-1 p-2 border-b border-[#222229] bg-[#0E0E13] overflow-x-auto"
            >
              {(
                [
                  { id: 'projects', label: `Projects (${groupedCounts.projects})` },
                  { id: 'exports', label: `Hosted Videos (${groupedCounts.exports})` },
                  { id: 'players', label: `Standalone Players (${groupedCounts.players})` },
                  { id: 'presets', label: `Presets (${groupedCounts.presets})` },
                ] as const
              ).map((tab) => {
                const active = activeCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveCategory(tab.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#F2B705]/15 text-[#F2B705]'
                        : 'text-[#8E8E9B] hover:text-[#E4E4EC] hover:bg-[#191922]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {visibleFiles.length === 0 ? (
              <div className="p-10 text-center space-y-1.5">
                <p className="text-sm font-medium text-[#D4D4DC]">
                  No files in {activeCategory} yet
                </p>
                <p className="text-xs text-[#8E8E9B]">
                  Use the controls above to save your active scene, presets, or standalone HTML player directly into your Drive folder.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#1E1E26]">
                {visibleFiles.map((file) => (
                  <li
                    key={file.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-[#16161D] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#F4F4F6] truncate">{file.name}</p>
                      <p className="text-[11px] font-mono tabular-nums text-[#8E8E9B] mt-0.5">
                        {formatBytes(file.size)} · Updated {formatDate(file.modifiedTime)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {file.category === 'projects' && (
                        <button
                          type="button"
                          disabled={isSyncing}
                          onClick={() => void onLoadProjectFromDrive(file)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#F2B705]/15 hover:bg-[#F2B705] text-[#F2B705] hover:text-[#0A0A0C] text-xs font-medium transition-colors cursor-pointer disabled:opacity-45"
                        >
                          <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Load in Stage</span>
                        </button>
                      )}

                      {file.category === 'exports' && (
                        <button
                          type="button"
                          disabled={isSyncing}
                          onClick={() => void onPlayDriveVideo(file)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#F2B705]/15 hover:bg-[#F2B705] text-[#F2B705] hover:text-[#0A0A0C] text-xs font-medium transition-colors cursor-pointer disabled:opacity-45"
                        >
                          <Film className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Stream in Stage</span>
                        </button>
                      )}

                      {file.category === 'presets' && (
                        <button
                          type="button"
                          disabled={isSyncing}
                          onClick={() => void onImportPresetsFromDrive(file)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#F2B705]/15 hover:bg-[#F2B705] text-[#F2B705] hover:text-[#0A0A0C] text-xs font-medium transition-colors cursor-pointer disabled:opacity-45"
                        >
                          <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Import Presets</span>
                        </button>
                      )}

                      {file.webViewLink && (
                        <a
                          href={file.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1B1B24] hover:bg-[#262633] border border-[#2C2C38] text-xs text-[#D4D4DC] transition-colors"
                        >
                          <span>Drive</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}

                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => handleRequestDelete(file)}
                        aria-label={`Delete ${file.name} from Google Drive`}
                        title="Delete from Google Drive"
                        className="p-1.5 rounded-md text-[#8E8E9B] hover:text-red-400 hover:bg-red-950/35 transition-colors cursor-pointer disabled:opacity-45"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {/* Mandatory Confirmation Dialog for Overwrite/Delete Operations */}
      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ''}
        description={pendingConfirm?.description ?? ''}
        confirmLabel={pendingConfirm?.confirmLabel ?? 'Confirm'}
        destructive={pendingConfirm?.destructive}
        isBusy={confirmBusy}
        onConfirm={() => void executeConfirmedAction()}
        onCancel={() => {
          if (!confirmBusy) setPendingConfirm(null);
        }}
      />
    </main>
  );
}
