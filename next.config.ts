import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

function origin(url: string | undefined): string | null {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
}

const supabase = origin(process.env.NEXT_PUBLIC_SUPABASE_URL);
const supabaseWs = supabase?.replace(/^http/, "ws") ?? null;
const livekit = origin(process.env.NEXT_PUBLIC_LIVEKIT_URL);
const livekitHttp = livekit?.replace(/^ws/, "http") ?? null;

const SUPABASE_HOSTS = supabase ? [supabase, supabaseWs] : ["https://*.supabase.co", "wss://*.supabase.co"];
// On-device AI downloads: WebLLM model weights (Hugging Face) + model libraries (GitHub),
// Tesseract.js worker/core/language data (jsDelivr).
const AI_HOSTS = ["https://huggingface.co", "https://*.huggingface.co", "https://*.hf.co", "https://raw.githubusercontent.com", "https://cdn.jsdelivr.net"];
const PUSH_HOSTS = ["https://onesignal.com", "https://*.onesignal.com"];

/**
 * Content-Security-Policy. Pages are statically prerendered (Cache
 * Components), so per-request nonces aren't available; inline scripts are
 * limited to Next's own bootstrap. Set CSP_MODE=report-only to debug.
 */
const csp = [
  "default-src 'self'",
  // OneSignal loads its SDK from cdn.onesignal.com and its app config as a script from api.onesignal.com.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://onesignal.com https://*.onesignal.com https://cdn.jsdelivr.net${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline' https://onesignal.com https://*.onesignal.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${[...SUPABASE_HOSTS, ...AI_HOSTS, ...PUSH_HOSTS, livekit, livekitHttp, "wss://*.livekit.cloud", "https://*.livekit.cloud"].filter(Boolean).join(" ")}`,
  `media-src 'self' blob: ${SUPABASE_HOSTS[0]}`,
  `frame-src 'self' blob: ${SUPABASE_HOSTS[0]} https://www.youtube-nocookie.com https://onesignal.com https://*.onesignal.com`,
  "worker-src 'self' blob: https://cdn.jsdelivr.net",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: process.env.CSP_MODE === "report-only" ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/icons/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
      },
    ];
  },
};

export default nextConfig;
