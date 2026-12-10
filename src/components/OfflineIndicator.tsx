import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-md bg-[#1B1810] border border-[#F2B705]/45 px-3 py-1.5 text-xs font-medium text-[#FDE68A] shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#F2B705] shrink-0" aria-hidden="true" />
      <span>Offline Mode — Browser Motion &amp; local presets remain active</span>
    </div>
  );
}
