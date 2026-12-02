"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export type MicPermission = "granted" | "denied" | "prompt" | "unknown";

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

const noopSubscribe = () => () => undefined;

/** Web Speech API wrapper with interim text, cancel/stop and permission status. */
export function useSpeechRecognition({ lang, onFinal }: { lang: string; onFinal: (text: string) => void }) {
  const supported = useSyncExternalStore(noopSubscribe, () => getRecognitionCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState<MicPermission>("unknown");
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const finalRef = useRef("");
  const cancelled = useRef(false);
  const onFinalRef = useRef(onFinal);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  useEffect(() => {
    let status: PermissionStatus | null = null;
    const update = () => status && setPermission(status.state as MicPermission);
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((s) => {
        status = s;
        update();
        s.addEventListener("change", update);
      })
      .catch(() => setPermission("unknown"));
    return () => status?.removeEventListener("change", update);
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setError("Voice input isn't supported in this browser. Type your request instead.");
      return;
    }
    recognition.current?.abort();
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    finalRef.current = "";
    cancelled.current = false;
    setInterim("");
    setError(null);

    rec.onstart = () => {
      setListening(true);
      setPermission("granted");
    };
    rec.onresult = (event) => {
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) finalRef.current += result[0].transcript;
        else interimText += result[0].transcript;
      }
      setInterim((finalRef.current + interimText).trim());
    };
    rec.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setPermission("denied");
        setError("Microphone access is blocked. Allow it in your browser settings, or type instead.");
      } else if (event.error === "no-speech") {
        setError("I didn't hear anything. Try again or type your request.");
      } else if (event.error === "network") {
        setError("Speech recognition needs a network connection in this browser. You can type instead.");
      } else if (event.error !== "aborted") {
        setError(`Voice input error: ${event.error}`);
      }
    };
    rec.onend = () => {
      setListening(false);
      const text = finalRef.current.trim();
      if (text && !cancelled.current) onFinalRef.current(text);
      setInterim("");
    };
    recognition.current = rec;
    try {
      rec.start();
    } catch {
      setError("Couldn't start the microphone. Try again.");
    }
  }, [lang]);

  /** Stop listening and submit what was heard. */
  const stop = useCallback(() => recognition.current?.stop(), []);
  /** Stop listening and discard. */
  const cancel = useCallback(() => {
    cancelled.current = true;
    recognition.current?.abort();
    setListening(false);
    setInterim("");
  }, []);

  useEffect(() => () => recognition.current?.abort(), []);

  return { supported, listening, interim, error, permission, start, stop, cancel, clearError: () => setError(null) };
}
