import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Skip static assets, the service worker, manifest, icons and OneSignal worker.
    "/((?!_next/static|_next/image|favicon.ico|sw.js|OneSignalSDKWorker.js|manifest.webmanifest|icons/|fonts/|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico|txt|xml|wasm|traineddata|gz)$).*)",
  ],
};
