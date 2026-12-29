import { useCallback, useEffect, useState } from "react";
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export const DEFAULT_CAST_APP_ID = "47140D99";
export const CAST_NAMESPACE = "urn:x-cast:nl.partyhub.cast";

interface CastStatusResult {
  available: boolean;
  connected: boolean;
  deviceName?: string;
  appId?: string;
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

  useEffect(() => {
    if (!isNative) return;
    let handle: PluginListenerHandle | null = null;
    let cancelled = false;

    PartyCast.getStatus()
      .then((res) => {
        if (cancelled) return;
        setAvailable(Boolean(res.available));
        setConnected(Boolean(res.connected));
        setDeviceName(res.deviceName);
      })
      .catch(() => {
        if (!cancelled) setAvailable(false);
      });

    PartyCast.addListener("castStateChanged", (state) => {
      if (cancelled) return;
      setConnected(Boolean(state.connected));
      setDeviceName(state.deviceName);
    })
      .then((h) => {
        if (cancelled) h.remove();
        else handle = h;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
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

  useEffect(() => {
    if (connected && roomCode) {
      sendRoomNow(roomCode);
    }
  }, [connected, roomCode, sendRoomNow]);

  const openCastDialog = useCallback(() => {
    if (!isNative) return;
    PartyCast.openCastDialog().catch(() => {});
  }, [isNative]);

  return {
    available,
    connected,
    deviceName,
    openCastDialog,
    sendRoomNow
  };
}
