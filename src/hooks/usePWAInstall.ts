import { useEffect, useState } from 'react';
import { detectIsIOS, resolveInstallTriggerMode, type InstallTriggerMode } from '../lib/pwaInstallLogic';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Module-level store so early beforeinstallprompt events and Desktop/Mobile view toggles never drop the event
let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptSubscribers = new Set<(prompt: BeforeInstallPromptEvent | null) => void>();

function notifyPromptSubscribers(prompt: BeforeInstallPromptEvent | null) {
  cachedDeferredPrompt = prompt;
  promptSubscribers.forEach((cb) => cb(prompt));
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    notifyPromptSubscribers(e as BeforeInstallPromptEvent);
  });

  window.addEventListener('appinstalled', () => {
    notifyPromptSubscribers(null);
  });
}

function detectInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    cachedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    setIsIOS(detectIsIOS(window.navigator.userAgent, window.navigator.maxTouchPoints ?? 0));
    setIsInIframe(detectInIframe());

    // Sync any event captured before mount
    setDeferredPrompt(cachedDeferredPrompt);

    const subscriber = (prompt: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(prompt);
    };
    promptSubscribers.add(subscriber);

    const handleAppInstalled = () => {
      setIsInstalled(true);
      notifyPromptSubscribers(null);
    };
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      promptSubscribers.delete(subscriber);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const activePrompt = deferredPrompt ?? cachedDeferredPrompt;
    if (!activePrompt) return 'unavailable';

    await activePrompt.prompt();
    const { outcome } = await activePrompt.userChoice;
    notifyPromptSubscribers(null);
    if (outcome === 'accepted') {
      setIsInstalled(true);
    }
    return outcome;
  };

  const triggerMode: InstallTriggerMode = resolveInstallTriggerMode({
    isInstalled,
    hasDeferredPrompt: Boolean(deferredPrompt),
    isInIframe,
    isIOS,
  });

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isInIframe,
    triggerMode,
    install,
  };
}
