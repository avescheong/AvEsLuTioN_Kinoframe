import { CloudUpload, Download, ExternalLink, Play, Trash2 } from 'lucide-react';
import type { RenderedClip } from '../types';

interface ExportsPanelProps {
  clips: RenderedClip[];
  activeClipId: string | null;
  driveConnected: boolean;
  isSyncingDrive: boolean;
  onPlayClip: (clip: RenderedClip) => void;
  onUploadClipToDrive: (clip: RenderedClip) => void;
  onDeleteClip: (id: string) => void;
  onReturnToStage: () => void;
}

export function ExportsPanel({
  clips,
  activeClipId,
  driveConnected,
  isSyncingDrive,
  onPlayClip,
  onUploadClipToDrive,
  onDeleteClip,
  onReturnToStage,
}: ExportsPanelProps) {
  return (
    <main id="main-stage" className="flex-1 px-6 py-8 max-w-6xl w-full mx-auto">
      <div className="flex items-baseline justify-between gap-4 pb-5 border-b border-[#222229]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F4F4F6]">Rendered Exports</h1>
          <p className="text-sm text-[#8E8E9B] mt-1">
            {clips.length === 0
              ? 'Your rendered local WebM and AI-generated MP4 videos appear here.'
              : `${clips.length} ${clips.length === 1 ? 'clip' : 'clips'} ready for playback, download, or Google Drive hosting`}
          </p>
        </div>
        <button
          type="button"
          onClick={onReturnToStage}
          className="text-xs font-medium text-[#F2B705] hover:text-[#F7C734] transition-colors whitespace-nowrap cursor-pointer"
        >
          Back to Stage
        </button>
      </div>

      {clips.length === 0 ? (
        <div className="py-20 text-center">
          <img
            src="/assets/aistudio/aveslution-logo-cobalt_dd8bafcc.svg"
            alt="AvESLuTion Kinoframe"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-[10px] mx-auto mb-3.5 ring-1 ring-white/10"
          />
          <p className="text-sm font-medium text-[#D4D4DC]">No videos rendered yet</p>
          <p className="text-xs text-[#8E8E9B] mt-1 max-w-md mx-auto">
            Return to the AvESLuTion Kinoframe stage and click Render Video for an instant free WebM export, or generate an AI clip with Gemini Omni Flash.
          </p>
          <button
            type="button"
            onClick={onReturnToStage}
            className="mt-5 px-4 py-2 rounded-md bg-[#F2B705] hover:bg-[#F7C734] text-[#0A0A0C] text-xs font-semibold transition-colors cursor-pointer"
          >
            Open Animation Stage
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-6">
          {clips.map((clip) => {
            const isSelected = clip.id === activeClipId;
            const ext = clip.mimeType.includes('mp4') ? 'mp4' : 'webm';
            return (
              <article
                key={clip.id}
                className={`rounded-xl overflow-hidden bg-[#121216] border transition-colors ${
                  isSelected ? 'border-[#F2B705]' : 'border-[#24242C]'
                }`}
              >
                <div className="relative aspect-video bg-black overflow-hidden">
                  {clip.thumbnailUrl ? (
                    <img
                      src={clip.thumbnailUrl}
                      alt={clip.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <video
                      src={clip.videoUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  <button
                    type="button"
                    onClick={() => onPlayClip(clip)}
                    aria-label={`Play ${clip.title}`}
                    className="absolute inset-0 flex items-center justify-center group cursor-pointer"
                  >
                    <span className="w-11 h-11 rounded-full bg-[#0A0A0C]/80 group-hover:bg-[#F2B705] text-[#F4F4F6] group-hover:text-[#0A0A0C] border border-white/15 flex items-center justify-center transition-colors">
                      <Play className="w-4 h-4 ml-0.5" aria-hidden="true" />
                    </span>
                  </button>
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#F4F4F6] truncate">{clip.title}</h2>
                    <p className="text-xs font-mono tabular-nums text-[#8E8E9B] mt-1">
                      {clip.aspectRatio} · {clip.durationLabel} · {clip.resolutionLabel} ·{' '}
                      {clip.source === 'ai'
                        ? 'Omni Flash'
                        : clip.hasAudio
                          ? 'Local WebM + Audio'
                          : 'Local WebM'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#222229] text-xs">
                    <button
                      type="button"
                      onClick={() => onPlayClip(clip)}
                      className="text-[#D4D4DC] hover:text-[#F4F4F6] font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Open in Stage
                    </button>

                    <div className="flex items-center gap-3">
                      {clip.driveWebViewLink ? (
                        <a
                          href={clip.driveWebViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#93C5FD] hover:text-white font-medium transition-colors whitespace-nowrap"
                        >
                          <span>In Drive</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled={isSyncingDrive}
                          onClick={() => onUploadClipToDrive(clip)}
                          title={
                            driveConnected
                              ? 'Host this video in your Google Drive vault'
                              : 'Open Google Drive Vault to sign in and host'
                          }
                          className="inline-flex items-center gap-1 text-[#60A5FA] hover:text-[#93C5FD] font-medium transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                        >
                          <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Drive</span>
                        </button>
                      )}

                      <a
                        href={clip.videoUrl}
                        download={`${clip.title.replace(/\.[^.]+$/, '')}_${clip.aspectRatio.replace(':', 'x')}.${ext}`}
                        className="inline-flex items-center gap-1 text-[#F2B705] hover:text-[#F7C734] font-medium transition-colors whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Save</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => onDeleteClip(clip.id)}
                        aria-label={`Delete ${clip.title}`}
                        className="text-[#7D7D8A] hover:text-red-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
