import { OrientationMode } from './types';

export function isAndroidOrTouchClient(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isAndroidUa = /Android/i.test(ua);
  const isCapacitor = Boolean((window as unknown as { Capacitor?: unknown }).Capacitor);
  const isCoarse =
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0;
  return isAndroidUa || isCapacitor || isCoarse;
}

export async function applyOrientationMode(mode: OrientationMode): Promise<void> {
  try {
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (m: string) => Promise<void>;
      unlock?: () => void;
    };
    if (mode === 'auto') {
      orient?.unlock?.();
    } else if (orient?.lock) {
      await orient.lock(mode).catch(() => undefined);
    }
  } catch {
    // Ignore unsupported orientation lock errors
  }
}

function invokeNativeImmersiveBridges() {
  if (typeof window === 'undefined') return;
  const w = window as unknown as {
    Android?: { enableImmersiveMode?: () => void; hideNavigationBar?: () => void };
    AndroidInterface?: { enableImmersiveMode?: () => void; hideSystemUI?: () => void };
    Capacitor?: {
      Plugins?: {
        StatusBar?: { hide?: () => Promise<void> };
        NavigationBar?: { hide?: () => Promise<void> };
      };
    };
  };
  try {
    w.Android?.enableImmersiveMode?.();
    w.Android?.hideNavigationBar?.();
    w.AndroidInterface?.enableImmersiveMode?.();
    w.AndroidInterface?.hideSystemUI?.();
    void w.Capacitor?.Plugins?.StatusBar?.hide?.().catch?.(() => undefined);
    void w.Capacitor?.Plugins?.NavigationBar?.hide?.().catch?.(() => undefined);
  } catch {
    // Ignore missing native bridge errors
  }
}

export async function enterImmersive(mode: OrientationMode = 'auto'): Promise<boolean> {
  invokeNativeImmersiveBridges();
  try {
    const docEl = document.documentElement as HTMLElement & {
      requestFullscreen?: (opts?: FullscreenOptions & { navigationUI?: 'hide' | 'show' | 'auto' }) => Promise<void>;
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen({ navigationUI: 'hide' });
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
      }
    }
    await applyOrientationMode(mode);
    return Boolean(document.fullscreenElement);
  } catch {
    return false;
  }
}

export async function exitImmersive(): Promise<void> {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore unsupported fullscreen exit errors
  }
}
