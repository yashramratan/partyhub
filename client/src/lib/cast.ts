import { useCallback, useEffect, useState } from "react";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export const DEFAULT_CAST_APP_ID = "47140D99";
export const CAST_NAMESPACE = "urn:x-cast:nl.partyhub.cast";

interface CastStatusResult {
  available: boolean;
  connected: boolean;
  deviceName?: string;
  appId?: string;
  error?: string;
}

interface PartyCastPluginInterface {
  getStatus(): Promise<CastStatusResult>;
  openCastDialog(): Promise<void>;
  sendRoom(options: { roomCode: string; serverUrl: string }): Promise<void>;
  setAppId(options: { appId: string }): Promise<void>;
  addListener(
    eventName: "castStateChanged",
    listenerFunc: (state: { connected: boolean; deviceName?: string }) => void
  ): Promise<PluginListenerHandle>;
}

export const PartyCast = registerPlugin<PartyCastPluginInterface>("PartyCast");

export function usePartyCast(
  roomCode: string | null,
  serverUrl: string,
  castAppId: string
) {
  const isNative = Capacitor.isNativePlatform();
  const [available, setAvailable] = useState(false);
  const [connected, setConnected] = useState(false);
  const [deviceName, setDeviceName] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isNative) return;
    let handle: PluginListenerHandle | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const refreshStatus = (allowRetry: boolean) => {
      PartyCast.getStatus()
        .then((res) => {
          if (cancelled) return;
          setAvailable(Boolean(res.available));
          setConnected(Boolean(res.connected));
          setDeviceName(res.deviceName);
          setError(res.error ?? null);
          if (!res.available && allowRetry) {
            retryTimer = setTimeout(() => refreshStatus(false), 1200);
          }
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setAvailable(false);
          setError(err instanceof Error ? err.message : "Cast niet beschikbaar.");
        });
    };

    refreshStatus(true);

    PartyCast.addListener("castStateChanged", (state) => {
      if (cancelled) return;
      setConnected(Boolean(state.connected));
      setDeviceName(state.deviceName);
      if (state.connected) setError(null);
    })
      .then((h) => {
        if (cancelled) h.remove();
        else handle = h;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      handle?.remove().catch(() => {});
    };
  }, [isNative]);

  useEffect(() => {
    if (!isNative || !castAppId) return;
    PartyCast.setAppId({ appId: castAppId }).catch(() => {});
  }, [isNative, castAppId]);

  const sendRoomNow = useCallback(
    (codeOverride?: string) => {
      const targetCode = codeOverride ?? roomCode;
      if (!isNative || !connected || !targetCode) return;
      const cleanUrl = serverUrl.trim().replace(/\/+$/, "");
      PartyCast.sendRoom({ roomCode: targetCode, serverUrl: cleanUrl }).catch(() => {});
    },
    [isNative, connected, roomCode, serverUrl]
  );

  // Send immediately + retry at 1.5s and 3.5s so a cold-booting Chromecast receiver catches it
  useEffect(() => {
    if (!connected || !roomCode) return;
    sendRoomNow(roomCode);
    const t1 = setTimeout(() => sendRoomNow(roomCode), 1500);
    const t2 = setTimeout(() => sendRoomNow(roomCode), 3500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [connected, roomCode, sendRoomNow]);

  const openCastDialog = useCallback(() => {
    if (!isNative) return;
    setError(null);
    PartyCast.openCastDialog().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Kon Cast-dialoog niet openen.");
    });
  }, [isNative]);

  return {
    isNative,
    available,
    connected,
    deviceName,
    error,
    openCastDialog,
    sendRoomNow
  };
}
