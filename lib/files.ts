/**
 * Upload validation shared by bills, vault and library. The browser-reported
 * MIME type is not trusted on its own: the first bytes are checked too, and
 * Storage buckets enforce size and MIME limits server-side.
 */

export const MB = 1024 * 1024;

type Signature = { mime: string; bytes: number[]; offset?: number };

const SIGNATURES: Signature[] = [
  { mime: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  { mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/webp", bytes: [0x57, 0x45, 0x42, 0x50], offset: 8 }, // RIFF....WEBP
  { mime: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
];

export async function sniffMime(file: Blob): Promise<string | null> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  for (const sig of SIGNATURES) {
    const offset = sig.offset ?? 0;
    if (sig.bytes.every((b, i) => head[offset + i] === b)) return sig.mime;
  }
  return null;
}

export type FileCheck = { ok: true; mime: string } | { ok: false; error: string };

export async function validateFile(
  file: File,
  options: { allowed: readonly string[]; maxBytes: number; sniff?: boolean },
): Promise<FileCheck> {
  if (file.size === 0) return { ok: false, error: "That file is empty." };
  if (file.size > options.maxBytes) {
    return { ok: false, error: `Files must be ${Math.round(options.maxBytes / MB)} MB or smaller.` };
  }
  const declared = file.type || "application/octet-stream";
  const prefixMatch = options.allowed.some((a) => (a.endsWith("/*") ? declared.startsWith(a.slice(0, -1)) : a === declared));
  if (!prefixMatch) return { ok: false, error: "That file type isn't supported here." };
  if (options.sniff) {
    const actual = await sniffMime(file);
    if (!actual || actual !== declared) {
      return { ok: false, error: "The file contents don't match its type. Please upload a real PDF, JPG or PNG." };
    }
  }
  return { ok: true, mime: declared };
}

/** Safe object-name segment: keeps letters, digits, dot, dash, underscore. */
export function safeFileName(name: string, fallback = "file"): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return cleaned || fallback;
}
