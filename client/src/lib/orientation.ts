import { Capacitor } from "@capacitor/core";
import { ScreenOrientation } from "@capacitor/screen-orientation";

/**
 * Locks the device/browser screen to landscape mode (used by Guess Who).
 */
export async function lockLandscape(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ScreenOrientation.lock({ orientation: "landscape" });
      return;
    } catch {
      // Fallback to Web API below
    }
  }
  try {
    const o = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
    await o?.lock?.("landscape");
  } catch {
    // Ignore on browsers that disallow orientation lock outside fullscreen
  }
}

/**
 * Restores portrait mode when leaving Guess Who.
 */
export async function lockPortrait(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ScreenOrientation.lock({ orientation: "portrait" });
      return;
    } catch {
      try {
        await ScreenOrientation.unlock();
      } catch {
        // ignore
      }
    }
  }
  try {
    const o = screen.orientation as unknown as {
      lock?: (mode: string) => Promise<void>;
      unlock?: () => void;
    };
    if (o?.lock) {
      await o.lock("portrait").catch(() => o.unlock?.());
    } else {
      o?.unlock?.();
    }
  } catch {
    // ignore
  }
}
