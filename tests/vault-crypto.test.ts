import { describe, expect, it } from "vitest";
import {
  changePassphrase,
  checkPassphrase,
  createVaultKeys,
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
  fileAad,
  itemAad,
  parseRecoveryKey,
  resetPassphraseWithRecovery,
  rotateRecoveryKey,
  unlockWithPassphrase,
} from "@/lib/crypto/vault-crypto";

const PASS = "correct horse battery staple";

describe("vault crypto", () => {
  it("round-trips JSON and enforces passphrase + AAD", async () => {
    const { record, sessionKey, recoveryKey } = await createVaultKeys(PASS);
    expect(recoveryKey).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){7}$/);
    const aad = itemAad("user", "item");
    const box = await encryptJson(sessionKey, { title: "Passport" }, aad);
    const key = await unlockWithPassphrase(record, PASS);
    await expect(decryptJson(key, box.ciphertext, box.iv, aad)).resolves.toEqual({ title: "Passport" });
    await expect(unlockWithPassphrase(record, "nope nope nope nope")).rejects.toMatchObject({ code: "wrong_passphrase" });
    await expect(decryptJson(key, box.ciphertext, box.iv, itemAad("user", "other"))).rejects.toMatchObject({ code: "decrypt_failed" });
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toBeTruthy();
  });

  it("recovers, changes passphrase and rotates recovery keys without re-encrypting", async () => {
    const { record, sessionKey, recoveryKey } = await createVaultKeys(PASS);
    const file = await encryptBytes(sessionKey, new TextEncoder().encode("secret").buffer, fileAad("u", "f", "data"));
    const reset = await resetPassphraseWithRecovery(record, recoveryKey.toLowerCase(), "a brand new long passphrase");
    const r2 = { ...record, ...reset.patch };
    const changed = await changePassphrase(r2, "a brand new long passphrase", "yet another strong phrase 9");
    const r3 = { ...r2, ...changed };
    const key = await unlockWithPassphrase(r3, "yet another strong phrase 9");
    const plain = await decryptBytes(key, file.data, file.iv, fileAad("u", "f", "data"));
    expect(new TextDecoder().decode(plain)).toBe("secret");
    const rotated = await rotateRecoveryKey(r3, "yet another strong phrase 9");
    await expect(resetPassphraseWithRecovery({ ...r3, ...rotated.patch }, recoveryKey, "whatever long enough pass")).rejects.toMatchObject({
      code: "wrong_recovery_key",
    });
  });

  it("validates passphrase strength and recovery key format", () => {
    expect(checkPassphrase("short").ok).toBe(false);
    expect(checkPassphrase("four random words here").ok).toBe(true);
    expect(() => parseRecoveryKey("ABC")).toThrow();
  });
});
