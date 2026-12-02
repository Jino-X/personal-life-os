"use client";

import { publicEnv } from "@/lib/env";

/**
 * OneSignal Web SDK v16 wrapper. Only the public App ID is used in the
 * browser; sending happens in Edge Functions with the REST key.
 *
 * The SDK registers our own /sw.js (which imports OneSignal's worker when it
 * sees ?appId=…), so one service worker handles caching and push.
 */

type OneSignalSdk = {
  init: (options: Record<string, unknown>) => Promise<void>;
  login: (externalId: string) => Promise<void>;
  logout: () => Promise<void>;
  Notifications: {
    permission: boolean;
    isPushSupported: () => boolean;
    requestPermission: () => Promise<void>;
    addEventListener: (event: "permissionChange", cb: (granted: boolean) => void) => void;
  };
  User: {
    PushSubscription: {
      optedIn?: boolean;
      id?: string | null;
      optIn: () => Promise<void>;
      optOut: () => Promise<void>;
    };
  };
};

declare global {
  interface Window {
    OneSignalDeferred?: Array<(sdk: OneSignalSdk) => void | Promise<void>>;
  }
}

let ready: Promise<OneSignalSdk> | null = null;

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector("script[data-onesignal]")) return resolve();
    const script = document.createElement("script");
    script.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
    script.defer = true;
    script.dataset.onesignal = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load OneSignal (blocked by the browser or offline)."));
    document.head.appendChild(script);
  });
}

export function isPushConfigured(): boolean {
  return Boolean(publicEnv.oneSignalAppId);
}

export function getOneSignal(): Promise<OneSignalSdk> {
  if (!isPushConfigured()) return Promise.reject(new Error("Push notifications are not configured."));
  ready ??= new Promise<OneSignalSdk>((resolve, reject) => {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (sdk) => {
      try {
        await sdk.init({
          appId: publicEnv.oneSignalAppId,
          serviceWorkerPath: "sw.js",
          serviceWorkerParam: { scope: "/" },
          allowLocalhostAsSecureOrigin: process.env.NODE_ENV !== "production",
          autoResubscribe: true,
          notifyButton: { enable: false },
        });
        resolve(sdk);
      } catch (error) {
        reject(error);
      }
    });
    loadScript().catch(reject);
  });
  ready.catch(() => {
    ready = null;
  });
  return ready;
}

export type PushState = {
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  subscribed: boolean;
  /** iOS only delivers web push to installed (home-screen) PWAs. */
  needsInstall: boolean;
};

export function basicPushState(): PushState {
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
    const ios = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = typeof window !== "undefined" && window.matchMedia?.("(display-mode: standalone)").matches;
    return { supported: false, permission: "unsupported", subscribed: false, needsInstall: ios && !standalone };
  }
  return { supported: true, permission: Notification.permission, subscribed: false, needsInstall: false };
}

export async function pushState(): Promise<PushState> {
  const base = basicPushState();
  if (!base.supported || !isPushConfigured()) return base;
  try {
    const sdk = await getOneSignal();
    return { ...base, supported: sdk.Notifications.isPushSupported(), subscribed: Boolean(sdk.User.PushSubscription.optedIn) };
  } catch {
    return base;
  }
}

/** Associates this browser's push subscription with the Supabase user id. */
export async function linkUser(userId: string): Promise<void> {
  const sdk = await getOneSignal();
  await sdk.login(userId);
}

export async function subscribe(userId: string): Promise<PushState> {
  const sdk = await getOneSignal();
  await sdk.login(userId);
  if (!sdk.Notifications.permission) await sdk.Notifications.requestPermission();
  if (Notification.permission !== "granted") throw new Error("Notifications are blocked in your browser settings.");
  await sdk.User.PushSubscription.optIn();
  return pushState();
}

export async function unsubscribe(): Promise<void> {
  const sdk = await getOneSignal();
  await sdk.User.PushSubscription.optOut();
}

export async function unlinkUser(): Promise<void> {
  if (!ready) return;
  try {
    const sdk = await ready;
    await sdk.logout();
  } catch {
    /* ignore */
  }
}
