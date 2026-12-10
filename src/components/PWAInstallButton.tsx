import { useRef } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181820] hover:bg-[#22222C] border border-[#2C2C38] text-xs font-medium text-[#E4E4EC] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
      >
        <Download className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => dialogRef.current?.showModal()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181820] hover:bg-[#22222C] border border-[#2C2C38] text-xs font-medium text-[#E4E4EC] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
        >
          <Download className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
          <span>Install</span>
        </button>

        <dialog
          ref={dialogRef}
          aria-labelledby="ios-install-title"
          className="studio-dialog"
          onClick={(e) => {
            if (e.target === dialogRef.current) {
              dialogRef.current?.close();
            }
          }}
        >
          <div className="rounded-xl bg-[#14141A] border border-[#2A2A35] p-5 shadow-2xl space-y-3">
            <h1 id="ios-install-title" className="text-base font-semibold text-[#F4F4F6]">
              Install AvESLuTion Kinoframe on iOS
            </h1>
            <ol className="list-decimal list-inside space-y-1.5 text-xs text-[#A1A1AF] leading-relaxed">
              <li>
                Tap the <strong className="text-[#F4F4F6]">Share</strong> button in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and tap <strong className="text-[#F4F4F6]">Add to Home Screen</strong>.
              </li>
              <li>
                Launch Kinoframe offline anytime directly from your home screen.
              </li>
            </ol>
            <form method="dialog" className="pt-2 flex justify-end">
              <button
                type="submit"
                className="px-4 py-1.5 rounded-md bg-[#F2B705] hover:bg-[#F7C734] text-[#0A0A0C] text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </form>
          </div>
        </dialog>
      </>
    );
  }

  return null;
}
