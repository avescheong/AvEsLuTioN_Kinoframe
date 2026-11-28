import { Film, Loader2 } from 'lucide-react';
import type { NavSection, StudioMode } from '../types';

interface TopBarProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  studioMode: StudioMode;
  exportsCount: number;
  isBusy: boolean;
  busyLabel: string;
  onPrimaryAction: () => void;
  canRunPrimaryAction: boolean;
}

export function TopBar({
  activeNav,
  onSelectNav,
  studioMode,
  exportsCount,
  isBusy,
  busyLabel,
  onPrimaryAction,
  canRunPrimaryAction,
}: TopBarProps) {
  const navItems: Array<{ id: NavSection; label: string }> = [
    { id: 'stage', label: 'Stage' },
    { id: 'motion', label: 'Motion FX' },
    { id: 'ai', label: 'AI Video' },
    { id: 'exports', label: exportsCount > 0 ? `Exports (${exportsCount})` : 'Exports' },
  ];

  const ctaLabel = isBusy
    ? busyLabel
    : studioMode === 'browser'
      ? 'Render Video'
      : 'Generate AI Video';

  return (
    <>
      <header className="sticky top-0 z-30 h-14 bg-[#0A0A0C]/95 backdrop-blur-sm border-b border-[#222229] px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand mark & wordmark */}
        <button
          type="button"
          onClick={() => onSelectNav('stage')}
          className="inline-flex items-center gap-2.5 text-left group whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705] rounded-md"
        >
          <img
            src="/assets/aistudio/aveslution-logo-cobalt_dd8bafcc.svg"
            alt="AvESLuTion logo"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-[7px] shrink-0 ring-1 ring-white/10"
          />
          <span className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#F4F4F6] group-hover:text-white transition-colors whitespace-nowrap">
            AvESLuTion <span className="text-[#60A5FA] font-medium">Kinoframe</span>
          </span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Studio navigation" className="hidden md:flex items-center gap-7 text-sm font-medium">
          {navItems.map((item) => {
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                className={`relative py-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705] ${
                  isActive ? 'text-[#F4F4F6]' : 'text-[#8E8E9B] hover:text-[#D4D4DC]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#F2B705]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            disabled={!canRunPrimaryAction || isBusy}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0A0A0C] bg-[#F2B705] hover:bg-[#F7C734] disabled:opacity-45 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0A0C] focus-visible:ring-[#F2B705]"
          >
            {isBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Film className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{ctaLabel}</span>
          </button>
        </div>
      </header>

      {/* Non-sticky mobile navigation row so mobile never loses access to Exports or AI Video */}
      <nav
        aria-label="Mobile studio navigation"
        className="md:hidden flex items-center justify-between gap-2 px-4 py-2 bg-[#0E0E12] border-b border-[#222229] text-xs font-medium overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectNav(item.id)}
              className={`px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive ? 'bg-[#1E1E27] text-[#F2B705]' : 'text-[#8E8E9B] hover:text-[#F4F4F6]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </>
  );
}
