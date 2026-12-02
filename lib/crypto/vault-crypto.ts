/**
 * Client-side vault cryptography (Web Crypto API only — no dependencies).
 *
 * Key hierarchy
 *   passphrase ──PBKDF2-SHA-256 (600k, 16-byte salt)──▶ KEK ─┐
 *   recovery key ──HKDF-SHA-256 (16-byte salt)──────▶ RKEK ─┼─ AES-GCM wrap ─▶ DEK (random AES-256-GCM)
 *
 *   DEK encrypts every vault item / file with AES-256-GCM, a fresh 96-bit IV
 *   per message, and AAD binding the ciphertext to its owner + row id (so a
 *   ciphertext can't be swapped into another row without failing to decrypt).
 *
 * Only the *wrapped* DEK, salts, IVs and KDF parameters are stored server-side.
 * The passphrase, recovery key and unwrapped DEK never leave the browser. If
 * both the passphrase and the recovery key are lost, the data is unrecoverable.
 */

export const KDF_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 12;
const AAD_PREFIX = "plos-vault:v1";

export type VaultKeyRecord = {
  kdf: "PBKDF2-SHA-256";
  kdf_iterations: number;
  kdf_salt: string;
  wrapped_dek: string;
  wrapped_dek_iv: string;
  recovery_salt: string;
  recovery_wrapped_dek: string;
  recovery_wrapped_dek_iv: string;
  key_version: number;
};

export type VaultErrorCode = "wrong_passphrase" | "wrong_recovery_key" | "decrypt_failed" | "weak_passphrase";

export class VaultError extends Error {
  readonly code: VaultErrorCode;
  constructor(code: VaultErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "VaultError";
  }
}

const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

// ----------------------------------------------------------------- encoding

export function toBase64(bytes: Uint8Array | ArrayBuffer): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i += 0x8000) {
    binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 160-bit recovery key shown as 8 groups of 4 Crockford base32 characters. */
export function generateRecoveryKey(): string {
  const bytes = randomBytes(20);
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.match(/.{4}/g)!.join("-");
}

export function parseRecoveryKey(display: string): Uint8Array<ArrayBuffer> {
  const clean = display
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (clean.length !== 32) throw new VaultError("wrong_recovery_key", "A recovery key has 32 characters.");
  const out = new Uint8Array(20);
  let bits = 0;
  let value = 0;
  let index = 0;
  for (const char of clean) {
    const v = CROCKFORD.indexOf(char);
    if (v < 0) throw new VaultError("wrong_recovery_key", "That recovery key contains invalid characters.");
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out[index++] = (value >>> (bits - 8)) & 255;
      bits -= 8;
    }
  }
  return out;
}

// --------------------------------------------------------------------- keys

async function deriveKek(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await subtle().importKey("raw", enc.encode(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

async function deriveRecoveryKek(recovery: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await subtle().importKey("raw", recovery, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: enc.encode(`${AAD_PREFIX}:recovery`) },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

async function wrap(dek: CryptoKey, kek: CryptoKey): Promise<{ wrapped: string; iv: string }> {
  const iv = randomBytes(12);
  const wrapped = await subtle().wrapKey("raw", dek, kek, { name: "AES-GCM", iv, additionalData: enc.encode(`${AAD_PREFIX}:dek`) });
  return { wrapped: toBase64(wrapped), iv: toBase64(iv) };
}

async function unwrap(wrapped: string, iv: string, kek: CryptoKey, extractable: boolean): Promise<CryptoKey> {
  return subtle().unwrapKey(
    "raw",
    fromBase64(wrapped),
    kek,
    { name: "AES-GCM", iv: fromBase64(iv), additionalData: enc.encode(`${AAD_PREFIX}:dek`) },
    { name: "AES-GCM", length: 256 },
    extractable,
    ["encrypt", "decrypt"],
  );
}

async function sessionKeyFrom(dek: CryptoKey): Promise<CryptoKey> {
  const raw = new Uint8Array(await subtle().exportKey("raw", dek));
  try {
    return await subtle().importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  } finally {
    raw.fill(0);
  }
}

export type PassphraseCheck = { ok: boolean; score: 0 | 1 | 2 | 3 | 4; label: string; hint?: string };

export function checkPassphrase(passphrase: string): PassphraseCheck {
  const p = passphrase;
  if (p.length < MIN_PASSPHRASE_LENGTH) {
    return { ok: false, score: 0, label: "Too short", hint: `Use at least ${MIN_PASSPHRASE_LENGTH} characters — a few random words work well.` };
  }
  let score = 1;
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(p)).length;
  if (p.length >= 16) score += 1;
  if (p.length >= 20 || classes >= 3) score += 1;
  if (p.split(/\s+/).filter((w) => w.length >= 3).length >= 4) score += 1;
  if (/(.)\1{3,}/.test(p) || /^(?:password|qwerty|123456|letmein)/i.test(p)) score = 1;
  const clamped = Math.min(score, 4) as PassphraseCheck["score"];
  const labels = ["Too short", "Weak", "Fair", "Strong", "Very strong"];
  return {
    ok: clamped >= 2,
    score: clamped,
    label: labels[clamped],
    hint: clamped < 2 ? "Make it longer or mix in words, numbers and symbols." : undefined,
  };
}

/** Creates a new vault: random DEK wrapped by the passphrase and by a fresh recovery key. */
export async function createVaultKeys(
  passphrase: string,
): Promise<{ record: VaultKeyRecord; sessionKey: CryptoKey; recoveryKey: string }> {
  if (!checkPassphrase(passphrase).ok) throw new VaultError("weak_passphrase", "Choose a stronger passphrase.");
  const dek = await subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const salt = randomBytes(16);
  const recoverySalt = randomBytes(16);
  const recoveryKey = generateRecoveryKey();
  const [main, recovery] = await Promise.all([
    deriveKek(passphrase, salt, KDF_ITERATIONS).then((kek) => wrap(dek, kek)),
    deriveRecoveryKek(parseRecoveryKey(recoveryKey), recoverySalt).then((kek) => wrap(dek, kek)),
  ]);
  return {
    record: {
      kdf: "PBKDF2-SHA-256",
      kdf_iterations: KDF_ITERATIONS,
      kdf_salt: toBase64(salt),
      wrapped_dek: main.wrapped,
      wrapped_dek_iv: main.iv,
      recovery_salt: toBase64(recoverySalt),
      recovery_wrapped_dek: recovery.wrapped,
      recovery_wrapped_dek_iv: recovery.iv,
      key_version: 1,
    },
    sessionKey: await sessionKeyFrom(dek),
    recoveryKey,
  };
}

/** Unlocks with the passphrase. Returns a non-extractable session key. */
export async function unlockWithPassphrase(record: VaultKeyRecord, passphrase: string): Promise<CryptoKey> {
  try {
    const kek = await deriveKek(passphrase, fromBase64(record.kdf_salt), record.kdf_iterations);
    return await unwrap(record.wrapped_dek, record.wrapped_dek_iv, kek, false);
  } catch {
    throw new VaultError("wrong_passphrase", "That passphrase doesn't unlock this vault.");
  }
}

async function unwrapWithRecovery(record: VaultKeyRecord, recoveryKey: string): Promise<CryptoKey> {
  const bytes = parseRecoveryKey(recoveryKey);
  try {
    const kek = await deriveRecoveryKek(bytes, fromBase64(record.recovery_salt));
    return await unwrap(record.recovery_wrapped_dek, record.recovery_wrapped_dek_iv, kek, true);
  } catch {
    throw new VaultError("wrong_recovery_key", "That recovery key doesn't match this vault.");
  } finally {
    bytes.fill(0);
  }
}

/** Uses the recovery key to set a new passphrase (data is not re-encrypted). */
export async function resetPassphraseWithRecovery(
  record: VaultKeyRecord,
  recoveryKey: string,
  newPassphrase: string,
): Promise<{ patch: Pick<VaultKeyRecord, "kdf_iterations" | "kdf_salt" | "wrapped_dek" | "wrapped_dek_iv">; sessionKey: CryptoKey }> {
  if (!checkPassphrase(newPassphrase).ok) throw new VaultError("weak_passphrase", "Choose a stronger passphrase.");
  const dek = await unwrapWithRecovery(record, recoveryKey);
  const salt = randomBytes(16);
  const main = await wrap(dek, await deriveKek(newPassphrase, salt, KDF_ITERATIONS));
  return {
    patch: { kdf_iterations: KDF_ITERATIONS, kdf_salt: toBase64(salt), wrapped_dek: main.wrapped, wrapped_dek_iv: main.iv },
    sessionKey: await sessionKeyFrom(dek),
  };
}

/** Re-wraps the DEK under a new passphrase after verifying the current one. */
export async function changePassphrase(
  record: VaultKeyRecord,
  currentPassphrase: string,
  newPassphrase: string,
): Promise<Pick<VaultKeyRecord, "kdf_iterations" | "kdf_salt" | "wrapped_dek" | "wrapped_dek_iv">> {
  if (!checkPassphrase(newPassphrase).ok) throw new VaultError("weak_passphrase", "Choose a stronger passphrase.");
  let dek: CryptoKey;
  try {
    const kek = await deriveKek(currentPassphrase, fromBase64(record.kdf_salt), record.kdf_iterations);
    dek = await unwrap(record.wrapped_dek, record.wrapped_dek_iv, kek, true);
  } catch {
    throw new VaultError("wrong_passphrase", "Your current passphrase is incorrect.");
  }
  const salt = randomBytes(16);
  const main = await wrap(dek, await deriveKek(newPassphrase, salt, KDF_ITERATIONS));
  return { kdf_iterations: KDF_ITERATIONS, kdf_salt: toBase64(salt), wrapped_dek: main.wrapped, wrapped_dek_iv: main.iv };
}

/** Issues a new recovery key (old one stops working). Requires the passphrase. */
export async function rotateRecoveryKey(
  record: VaultKeyRecord,
  passphrase: string,
): Promise<{ patch: Pick<VaultKeyRecord, "recovery_salt" | "recovery_wrapped_dek" | "recovery_wrapped_dek_iv">; recoveryKey: string }> {
  let dek: CryptoKey;
  try {
    const kek = await deriveKek(passphrase, fromBase64(record.kdf_salt), record.kdf_iterations);
    dek = await unwrap(record.wrapped_dek, record.wrapped_dek_iv, kek, true);
  } catch {
    throw new VaultError("wrong_passphrase", "Your passphrase is incorrect.");
  }
  const recoveryKey = generateRecoveryKey();
  const salt = randomBytes(16);
  const wrapped = await wrap(dek, await deriveRecoveryKek(parseRecoveryKey(recoveryKey), salt));
  return {
    patch: { recovery_salt: toBase64(salt), recovery_wrapped_dek: wrapped.wrapped, recovery_wrapped_dek_iv: wrapped.iv },
    recoveryKey,
  };
}

// ------------------------------------------------------------- data crypto

export function itemAad(userId: string, itemId: string): string {
  return `${AAD_PREFIX}:${userId}:item:${itemId}`;
}

export function fileAad(userId: string, fileId: string, part: "data" | "meta"): string {
  return `${AAD_PREFIX}:${userId}:file:${fileId}:${part}`;
}

export async function encryptJson(key: CryptoKey, value: unknown, aad: string): Promise<{ ciphertext: string; iv: string }> {
  const iv = randomBytes(12);
  const data = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, enc.encode(JSON.stringify(value)));
  return { ciphertext: toBase64(data), iv: toBase64(iv) };
}

export async function decryptJson<T>(key: CryptoKey, ciphertext: string, iv: string, aad: string): Promise<T> {
  try {
    const data = await subtle().decrypt(
      { name: "AES-GCM", iv: fromBase64(iv), additionalData: enc.encode(aad) },
      key,
      fromBase64(ciphertext),
    );
    return JSON.parse(dec.decode(data)) as T;
  } catch {
    throw new VaultError("decrypt_failed", "This item could not be decrypted.");
  }
}

export async function encryptBytes(key: CryptoKey, data: ArrayBuffer, aad: string): Promise<{ data: ArrayBuffer; iv: string }> {
  const iv = randomBytes(12);
  const cipher = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, data);
  return { data: cipher, iv: toBase64(iv) };
}

export async function decryptBytes(key: CryptoKey, data: ArrayBuffer, iv: string, aad: string): Promise<ArrayBuffer> {
  try {
    return await subtle().decrypt({ name: "AES-GCM", iv: fromBase64(iv), additionalData: enc.encode(aad) }, key, data);
  } catch {
    throw new VaultError("decrypt_failed", "This file could not be decrypted.");
  }
}
