import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, CheckCircle2, X, Share, ExternalLink } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isIOS, isInIframe, triggerMode, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Only render when native beforeinstallprompt is available, or when inside an iframe / on iOS
  if (triggerMode === 'hidden') {
    return null;
  }

  const handleClick = async () => {
    if (triggerMode === 'native-prompt') {
      await install();
      return;
    }
    if (isInIframe || isIOS) {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Install AegisGeo AI App"
        data-install-mode={triggerMode}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold transition-colors hover:bg-cyan-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0 ${
          compact ? 'min-h-[40px] px-3 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>

      {showGuide &&
        (isInIframe || isIOS) &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          >
            <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#0F1623] p-6 text-slate-100 shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
                    <Smartphone className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 id="pwa-install-title" className="text-base font-semibold text-white">
                      {isIOS ? 'Install on iPhone / iPad' : 'Install AegisGeo AI Field App'}
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {isIOS
                        ? 'iOS Safari Home Screen Setup'
                        : 'Standalone PWA · Embedded Preview Notice'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install instructions"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-5 space-y-3 text-sm text-slate-300">
                {isIOS ? (
                  <ol className="space-y-2.5 list-decimal list-inside">
                    <li>
                      Tap the{' '}
                      <strong className="text-white inline-flex items-center gap-1">
                        <Share className="w-3.5 h-3.5" aria-hidden="true" /> Share
                      </strong>{' '}
                      button in Safari&apos;s toolbar.
                    </li>
                    <li>
                      Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                    </li>
                    <li>
                      Launch <strong className="text-white">AegisGeo AI</strong> in full-screen Field
                      Responder mode with offline disaster-zone caching.
                    </li>
                  </ol>
                ) : (
                  <ol className="space-y-2.5 list-decimal list-inside">
                    <li>
                      Browsers disable native install prompts inside embedded preview iframes. Open
                      this app directly in its own browser tab first.
                    </li>
                    <li>
                      Once opened in a standalone tab, tap{' '}
                      <strong className="text-white">Install App</strong> in the header (or the
                      browser address bar install icon) to trigger the native installation dialog.
                    </li>
                  </ol>
                )}
              </div>

              <div className="mt-5 border-t border-slate-800 pt-4 space-y-2 text-xs text-slate-400">
                <div className="flex items-center gap-2 text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Web App Manifest, 192px/512px maskable icons, and Service Worker registered
                  </span>
                </div>
                {isInIframe && !isIOS && (
                  <p className="flex items-center gap-1.5 text-slate-400">
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
                    <span>
                      Direct URL installation triggers native{' '}
                      <code className="text-cyan-300">beforeinstallprompt</code> automatically.
                    </span>
                  </p>
                )}
              </div>

              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
