"use client";

import { functionsUrl, publicEnv } from "@/lib/env";
import { getSupabase } from "@/lib/supabase/client";

/**
 * Optional realtime voice transport over LiveKit (WebRTC). When a LiveKit
 * project (and optionally a LiveKit Agent with speech-to-text) is configured,
 * the microphone is streamed to a private per-user room and transcriptions
 * come back over the `lk.transcription` text stream. The transcript then goes
 * through the same validated tool pipeline as browser speech recognition.
 *
 * The access token is minted by the `livekit-token` Edge Function; the
 * LiveKit API secret never reaches the browser.
 */

type TextReader = { readAll: () => Promise<string>; info: { attributes?: Record<string, string> } };
type RoomLike = {
  connect: (url: string, token: string) => Promise<void>;
  disconnect: () => Promise<void>;
  localParticipant: { identity: string; setMicrophoneEnabled: (enabled: boolean) => Promise<unknown> };
  registerTextStreamHandler?: (topic: string, handler: (reader: TextReader, participant: { identity: string }) => void) => void;
  on: (event: string, cb: (...args: never[]) => void) => RoomLike;
};

export type RealtimeSession = { disconnect: () => Promise<void>; setMuted: (muted: boolean) => Promise<void> };

export function isRealtimeAvailable(): boolean {
  return Boolean(publicEnv.liveKitUrl);
}

async function fetchToken(): Promise<{ token: string; url: string; room: string }> {
  const { data } = await getSupabase().auth.getSession();
  const response = await fetch(functionsUrl("livekit-token"), {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
  });
  const body = (await response.json().catch(() => ({}))) as { token?: string; url?: string; room?: string; error?: string };
  if (!response.ok || !body.token) throw new Error(body.error ?? "Couldn't start a realtime voice session.");
  return { token: body.token, url: body.url || publicEnv.liveKitUrl, room: body.room ?? "" };
}

export async function startRealtime(handlers: {
  onUserTranscript: (text: string, final: boolean) => void;
  onAgentText?: (text: string) => void;
  onDisconnected?: () => void;
}): Promise<RealtimeSession> {
  const [{ Room, RoomEvent }, credentials] = await Promise.all([import("livekit-client"), fetchToken()]);
  const room = new Room({ adaptiveStream: true, dynacast: true }) as unknown as RoomLike;

  room.registerTextStreamHandler?.("lk.transcription", (reader, participant) => {
    void reader.readAll().then((text) => {
      const final = reader.info.attributes?.["lk.transcription_final"] !== "false";
      if (participant.identity === room.localParticipant.identity) handlers.onUserTranscript(text, final);
      else if (final) handlers.onAgentText?.(text);
    });
  });
  room.on(RoomEvent.Disconnected, (() => handlers.onDisconnected?.()) as never);

  await room.connect(credentials.url, credentials.token);
  await room.localParticipant.setMicrophoneEnabled(true);

  return {
    disconnect: () => room.disconnect(),
    setMuted: async (muted) => {
      await room.localParticipant.setMicrophoneEnabled(!muted);
    },
  };
}
