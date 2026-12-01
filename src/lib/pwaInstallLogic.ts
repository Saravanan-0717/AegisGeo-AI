export type InstallTriggerMode = 'hidden' | 'native-prompt' | 'instructional-modal';

export interface InstallEnvironmentState {
  isInstalled: boolean;
  hasDeferredPrompt: boolean;
  isInIframe: boolean;
  isIOS: boolean;
}

/**
 * Pure decision function governing the Install App button visibility and click behavior:
 * - Already installed in standalone mode -> hidden
 * - Browser fired `beforeinstallprompt` -> native `deferredPrompt.prompt()`
 * - Inside an iframe or on iOS Safari -> instructional modal fallback
 * - Top-level non-iOS browser without `beforeinstallprompt` -> hidden (wait for browser event)
 */
export function resolveInstallTriggerMode(state: InstallEnvironmentState): InstallTriggerMode {
  if (state.isInstalled) {
    return 'hidden';
  }
  if (state.hasDeferredPrompt) {
    return 'native-prompt';
  }
  if (state.isInIframe || state.isIOS) {
    return 'instructional-modal';
  }
  return 'hidden';
}

export function detectIsIOS(userAgent: string, maxTouchPoints = 0): boolean {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) {
    return true;
  }
  // iPadOS 13+ reports Macintosh UA with touch support
  return /macintosh/.test(ua) && maxTouchPoints > 1;
}
