import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { KeepAwake } from "@capacitor-community/keep-awake";

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

/**
 * Keeps the screen awake while `active` is true, using @capacitor-community/keep-awake
 * on native Android and the Web Wake Lock API on mobile/TV browsers.
 */
export function useKeepAwake(active: boolean): void {
  useEffect(() => {
    if (!active) return;

    if (Capacitor.isNativePlatform()) {
      KeepAwake.keepAwake().catch(() => {});
      return () => {
        KeepAwake.allowSleep().catch(() => {});
      };
    }

    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
        };
        if (nav.wakeLock && !cancelled && document.visibilityState === "visible") {
          sentinel = await nav.wakeLock.request("screen");
        }
      } catch {
        // Ignore unsupported or battery-saver restrictions
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        acquire();
      }
    };

    acquire();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      sentinel?.release().catch(() => {});
      sentinel = null;
    };
  }, [active]);
}
