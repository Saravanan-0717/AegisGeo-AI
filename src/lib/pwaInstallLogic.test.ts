import test from 'node:test';
import assert from 'node:assert/strict';
import { detectIsIOS, resolveInstallTriggerMode } from './pwaInstallLogic';

test('resolveInstallTriggerMode hides button when app is already installed', () => {
  assert.equal(
    resolveInstallTriggerMode({
      isInstalled: true,
      hasDeferredPrompt: true,
      isInIframe: true,
      isIOS: true,
    }),
    'hidden'
  );
});

test('resolveInstallTriggerMode prefers native beforeinstallprompt whenever deferredPrompt exists', () => {
  assert.equal(
    resolveInstallTriggerMode({
      isInstalled: false,
      hasDeferredPrompt: true,
      isInIframe: false,
      isIOS: false,
    }),
    'native-prompt'
  );
  assert.equal(
    resolveInstallTriggerMode({
      isInstalled: false,
      hasDeferredPrompt: true,
      isInIframe: true,
      isIOS: false,
    }),
    'native-prompt'
  );
});

test('resolveInstallTriggerMode falls back to instructional modal ONLY in iframe or on iOS', () => {
  assert.equal(
    resolveInstallTriggerMode({
      isInstalled: false,
      hasDeferredPrompt: false,
      isInIframe: true,
      isIOS: false,
    }),
    'instructional-modal'
  );
  assert.equal(
    resolveInstallTriggerMode({
      isInstalled: false,
      hasDeferredPrompt: false,
      isInIframe: false,
      isIOS: true,
    }),
    'instructional-modal'
  );
  assert.equal(
    resolveInstallTriggerMode({
      isInstalled: false,
      hasDeferredPrompt: false,
      isInIframe: false,
      isIOS: false,
    }),
    'hidden'
  );
});

test('detectIsIOS identifies iPhone, iPad, iPod, and touch iPadOS', () => {
  assert.equal(detectIsIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), true);
  assert.equal(detectIsIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true);
  assert.equal(detectIsIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false);
  assert.equal(detectIsIOS('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), false);
});
