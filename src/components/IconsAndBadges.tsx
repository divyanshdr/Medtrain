import React, { useEffect, useState } from 'react';
import { Download, PlusSquare, RefreshCw, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showIOSGuide]);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#007AFF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0066D6] active:scale-[0.98] whitespace-nowrap shrink-0 min-h-[44px] dark:bg-[#0A84FF] dark:hover:bg-[#409CFF] ${className}`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#007AFF]/10 px-4 py-2.5 text-sm font-semibold text-[#007AFF] transition-colors hover:bg-[#007AFF]/15 active:scale-[0.98] whitespace-nowrap shrink-0 min-h-[44px] dark:bg-[#0A84FF]/15 dark:text-[#409CFF] ${className}`}
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>{compact ? 'Install' : 'Add to Home Screen'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4 animate-fade-in"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-t-[28px] bg-white p-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[24px] sm:pb-6 animate-sheet-up sm:animate-pop-in dark:bg-[#1C1C1E]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#C7C7CC] sm:hidden dark:bg-[#48484A]" />
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold tracking-tight text-[#1C1C1E] dark:text-[#F5F5F7]">
                    Install MedDeck Offline
                  </h3>
                  <p className="mt-1 text-sm text-[#636366] dark:text-[#AEAEB2]">
                    Run directly on iPhone or iPad without internet.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F2F2F7] text-[#636366] hover:bg-[#E5E5EA] dark:bg-[#2C2C2E] dark:text-[#AEAEB2]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <ol className="mt-5 space-y-4 text-sm text-[#1C1C1E] dark:text-[#F5F5F7]">
                <li className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/10 text-[#007AFF] dark:bg-[#0A84FF]/15 dark:text-[#409CFF]">
                    <Share className="h-4 w-4" />
                  </span>
                  <span>
                    Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#007AFF]/10 text-[#007AFF] dark:bg-[#0A84FF]/15 dark:text-[#409CFF]">
                    <PlusSquare className="h-4 w-4" />
                  </span>
                  <span>
                    Scroll down and select <strong>Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[48px] rounded-xl bg-[#007AFF] text-sm font-semibold text-white transition-colors hover:bg-[#0066D6] dark:bg-[#0A84FF]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 bg-[#1C1C1E] px-4 py-1.5 text-xs font-medium text-white dark:bg-[#2C2C2E]"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#FF9F0A]" />
      <span>Offline mode · Saved question banks and images remain available</span>
    </div>
  );
};

export const UpdateBanner: React.FC<{
  visible: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}> = ({ visible, onUpdate, onDismiss }) => {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[45] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-[#1C1C1E] px-4 py-3 text-white shadow-2xl animate-pop-in md:bottom-6 dark:bg-[#2C2C2E] dark:ring-1 dark:ring-white/15"
    >
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold">New update ready</p>
        <p className="truncate text-[11px] text-white/75">
          Your saved MCQs and progress stay untouched.
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onUpdate}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#007AFF] px-3 text-xs font-semibold text-white hover:bg-[#0062CC] whitespace-nowrap dark:bg-[#0A84FF]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Update
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss update notice"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
