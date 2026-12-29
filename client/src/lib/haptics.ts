import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

class HapticsManager {
  public enabled = true;

  async light(): Promise<void> {
    if (!this.enabled) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Light });
    } catch {
      navigator.vibrate?.(15);
    }
  }

  async medium(): Promise<void> {
    if (!this.enabled) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } catch {
      navigator.vibrate?.(35);
    }
  }

  async success(): Promise<void> {
    if (!this.enabled) return;
    try {
      await Haptics.notification({ type: NotificationType.Success });
    } catch {
      navigator.vibrate?.(45);
    }
  }

  async error(): Promise<void> {
    if (!this.enabled) return;
    try {
      await Haptics.notification({ type: NotificationType.Error });
    } catch {
      navigator.vibrate?.(120);
    }
  }
}

export const haptics = new HapticsManager();
