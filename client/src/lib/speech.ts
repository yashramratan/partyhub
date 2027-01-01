import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { SpeechRecognition } from "@capacitor-community/speech-recognition";

function normalizeSpeech(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectTargetHit(transcript: string, targets: string[]): string | null {
  const normText = normalizeSpeech(transcript);
  if (!normText) return null;
  for (const target of targets) {
    const normTarget = normalizeSpeech(target);
    if (!normTarget) continue;
    if (normText.includes(normTarget)) return target;
    const parts = normTarget.split(" ").filter((p) => p.length >= 4);
    for (const part of parts) {
      if (normText.includes(part)) return target;
    }
  }
  return null;
}

export interface SpeechState {
  supported: boolean;
  listening: boolean;
  transcript: string;
  hit: string | null;
  error: string | null;
}

export function useSpeechTranscriber(enabled: boolean, targets: string[]): SpeechState {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [hit, setHit] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const targetsRef = useRef<string[]>(targets);
  const enabledRef = useRef<boolean>(enabled);

  useEffect(() => {
    targetsRef.current = targets;
    setHit(detectTargetHit(transcript, targets));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targets.join("|")]);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setListening(false);
      setTranscript("");
      setHit(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let webRec: any = null;
    const isNative = Capacitor.isNativePlatform();

    const applyText = (text: string) => {
      if (cancelled) return;
      setTranscript(text);
      const matched = detectTargetHit(text, targetsRef.current);
      if (matched) setHit(matched);
    };

    if (isNative) {
      const startNative = async () => {
        try {
          const avail = await SpeechRecognition.available();
          if (!avail.available) {
            if (!cancelled) {
              setSupported(false);
              setError("Spraakherkenning niet beschikbaar op dit toestel.");
            }
            return;
          }
          const perms = await SpeechRecognition.requestPermissions();
          if (perms.speechRecognition !== "granted") {
            if (!cancelled) setError("Microfoon-toegang geweigerd.");
            return;
          }

          await SpeechRecognition.addListener("partialResults", (data: { matches?: string[] }) => {
            const text = data?.matches?.[0] ?? "";
            if (text) applyText(text);
          });

          await SpeechRecognition.addListener("listeningState", (data: { status: "started" | "stopped" }) => {
            if (cancelled) return;
            setListening(data.status === "started");
            if (data.status === "stopped" && enabledRef.current && !cancelled) {
              setTimeout(() => {
                if (!cancelled && enabledRef.current) {
                  SpeechRecognition.start({
                    language: "nl-NL",
                    partialResults: true,
                    popup: false,
                    maxResults: 1
                  }).catch(() => {});
                }
              }, 250);
            }
          });

          await SpeechRecognition.start({
            language: "nl-NL",
            partialResults: true,
            popup: false,
            maxResults: 1
          });
          if (!cancelled) setListening(true);
        } catch {
          if (!cancelled) {
            setSupported(false);
            setError("Spraakherkenning kon niet starten.");
          }
        }
      };

      startNative();

      return () => {
        cancelled = true;
        SpeechRecognition.stop().catch(() => {});
        SpeechRecognition.removeAllListeners().catch(() => {});
      };
    }

    // Web Speech API fallback
    const W = window as unknown as {
      SpeechRecognition?: new () => any;
      webkitSpeechRecognition?: new () => any;
    };
    const Rec = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!Rec) {
      setSupported(false);
      setError("Browser ondersteunt geen live spraakherkenning.");
      return;
    }

    try {
      webRec = new Rec();
      webRec.lang = "nl-NL";
      webRec.continuous = true;
      webRec.interimResults = true;
      webRec.onresult = (event: any) => {
        let full = "";
        for (let i = Math.max(0, event.results.length - 4); i < event.results.length; i++) {
          full += " " + (event.results[i]?.[0]?.transcript ?? "");
        }
        applyText(full.trim());
      };
      webRec.onerror = () => {
        if (!cancelled) setError("Microfoon-fout bij spraakherkenning.");
      };
      webRec.onend = () => {
        if (!cancelled && enabledRef.current) {
          try {
            webRec.start();
          } catch {
            setListening(false);
          }
        } else if (!cancelled) {
          setListening(false);
        }
      };
      webRec.start();
      setListening(true);
    } catch {
      setSupported(false);
      setError("Spraakherkenning kon niet starten.");
    }

    return () => {
      cancelled = true;
      try {
        webRec?.stop();
      } catch {
        // ignore
      }
    };
  }, [enabled]);

  return { supported, listening, transcript, hit, error };
}
