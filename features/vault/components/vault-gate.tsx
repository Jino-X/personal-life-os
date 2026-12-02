"use client";

import { useState } from "react";
import { Copy, Download, KeyRound, Loader2, Lock, ShieldCheck, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Field } from "@/components/shared/field";
import { useUserId } from "@/components/providers/auth-provider";
import { refreshVault } from "@/features/vault/hooks";
import {
  checkPassphrase,
  createVaultKeys,
  resetPassphraseWithRecovery,
  unlockWithPassphrase,
  VaultError,
  type VaultKeyRecord,
} from "@/lib/crypto/vault-crypto";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { saveVaultKeys, updateVaultKeys } from "@/services/vault";
import { useVaultStore } from "@/stores/vault-store";
import type { VaultKeysRow } from "@/types/database";

export function toRecord(row: VaultKeysRow): VaultKeyRecord {
  return {
    kdf: row.kdf,
    kdf_iterations: row.kdf_iterations,
    kdf_salt: row.kdf_salt,
    wrapped_dek: row.wrapped_dek,
    wrapped_dek_iv: row.wrapped_dek_iv,
    recovery_salt: row.recovery_salt,
    recovery_wrapped_dek: row.recovery_wrapped_dek,
    recovery_wrapped_dek_iv: row.recovery_wrapped_dek_iv,
    key_version: row.key_version,
  };
}

function StrengthMeter({ passphrase }: { passphrase: string }) {
  const check = checkPassphrase(passphrase);
  if (!passphrase) return null;
  return (
    <div className="space-y-1">
      <Progress
        value={(check.score / 4) * 100}
        className={cn("h-1.5", check.score < 2 ? "[&>div]:bg-destructive" : check.score < 3 ? "[&>div]:bg-warning" : "[&>div]:bg-positive")}
        aria-label={`Passphrase strength: ${check.label}`}
      />
      <p className="text-xs text-muted-foreground">
        {check.label}
        {check.hint ? ` — ${check.hint}` : ""}
      </p>
    </div>
  );
}

export function downloadRecoveryKey(recoveryKey: string) {
  const text = [
    "Personal Life OS — Vault recovery key",
    "",
    recoveryKey,
    "",
    "Keep this somewhere safe and offline (printed, or in a password manager).",
    "It is the only way to open your vault if you forget your passphrase.",
    "Anyone with this key and access to your account can read your vault.",
    `Created: ${new Date().toISOString()}`,
  ].join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "life-os-vault-recovery-key.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function RecoveryKeyCard({ recoveryKey }: { recoveryKey: string }) {
  return (
    <div className="space-y-3 rounded-xl border border-warning/40 bg-warning/5 p-4">
      <p className="text-sm font-medium">Your recovery key</p>
      <p className="rounded-lg bg-background p-3 text-center font-mono text-base tracking-wider break-all select-all">{recoveryKey}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void navigator.clipboard.writeText(recoveryKey).then(() => toast.success("Copied"))}
        >
          <Copy /> Copy
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => downloadRecoveryKey(recoveryKey)}>
          <Download /> Download .txt
        </Button>
      </div>
    </div>
  );
}

export function VaultSetup() {
  const userId = useUserId();
  const unlock = useVaultStore((s) => s.unlock);
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const [created, setCreated] = useState<{ recoveryKey: string; key: CryptoKey } | null>(null);
  const [saved, setSaved] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!userId) return;
    if (passphrase !== confirm) return toast.error("The passphrases don't match.");
    if (!checkPassphrase(passphrase).ok) return toast.error("Choose a stronger passphrase.");
    setBusy(true);
    try {
      const result = await createVaultKeys(passphrase);
      await saveVaultKeys(getSupabase(), userId, result.record);
      setCreated({ recoveryKey: result.recoveryKey, key: result.sessionKey });
      setPassphrase("");
      setConfirm("");
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-positive" /> Vault created
          </CardTitle>
          <CardDescription>Save your recovery key before continuing. It is shown only once.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <RecoveryKeyCard recoveryKey={created.recoveryKey} />
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={saved} onCheckedChange={(v) => setSaved(v === true)} className="mt-0.5" />
            I saved my recovery key somewhere safe.
          </label>
          <Button
            className="w-full"
            disabled={!saved}
            onClick={async () => {
              unlock(created.key, userId!);
              await refreshVault();
            }}
          >
            Open my vault
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="size-5" /> Set up your private vault
        </CardTitle>
        <CardDescription>Notes, documents and files here are encrypted on this device before upload.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert>
          <ShieldAlert />
          <AlertTitle>How this protects you — and what it can&apos;t do</AlertTitle>
          <AlertDescription className="space-y-1 text-xs">
            <p>
              Your passphrase derives a key (PBKDF2, 600,000 rounds) that unlocks a random AES-256 data key. Only encrypted data
              and the wrapped key are stored in Supabase — not your passphrase or the plain key.
            </p>
            <p>
              <strong>If you lose both your passphrase and your recovery key, your vault data is permanently unrecoverable.</strong>{" "}
              Nobody — including the app — can reset it.
            </p>
          </AlertDescription>
        </Alert>
        <Field id="vault-pass" label="Vault passphrase" hint="Use a long phrase you don't use anywhere else.">
          <Input id="vault-pass" type="password" autoComplete="new-password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
        </Field>
        <StrengthMeter passphrase={passphrase} />
        <Field id="vault-pass-confirm" label="Confirm passphrase" error={confirm && confirm !== passphrase ? "Doesn't match" : undefined}>
          <Input id="vault-pass-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={understood} onCheckedChange={(v) => setUnderstood(v === true)} className="mt-0.5" />
          I understand a lost passphrase and recovery key means my vault cannot be recovered.
        </label>
        <Button className="w-full" onClick={() => void create()} disabled={busy || !understood || !passphrase || passphrase !== confirm}>
          {busy && <Loader2 className="animate-spin" />} Create encrypted vault
        </Button>
      </CardContent>
    </Card>
  );
}

export function VaultUnlock({ keys }: { keys: VaultKeysRow }) {
  const userId = useUserId();
  const unlock = useVaultStore((s) => s.unlock);
  const [mode, setMode] = useState<"passphrase" | "recovery">("passphrase");
  const [passphrase, setPassphrase] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [newPassphrase, setNewPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "passphrase") {
        const key = await unlockWithPassphrase(toRecord(keys), passphrase);
        setPassphrase("");
        unlock(key, userId);
      } else {
        const { patch, sessionKey } = await resetPassphraseWithRecovery(toRecord(keys), recoveryKey, newPassphrase);
        await updateVaultKeys(getSupabase(), patch);
        await refreshVault();
        setRecoveryKey("");
        setNewPassphrase("");
        unlock(sessionKey, userId);
        toast.success("New passphrase set. Your recovery key still works.");
      }
    } catch (e) {
      setError(e instanceof VaultError ? e.message : toErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted">
          <Lock className="size-5" aria-hidden />
        </div>
        <CardTitle>{mode === "passphrase" ? "Vault locked" : "Recover with your key"}</CardTitle>
        <CardDescription>
          {mode === "passphrase" ? "Enter your passphrase to decrypt on this device." : "Enter your recovery key and choose a new passphrase."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="space-y-4"
        >
          {mode === "passphrase" ? (
            <Field id="unlock-pass" label="Passphrase" error={error ?? undefined}>
              <Input id="unlock-pass" type="password" autoComplete="current-password" autoFocus value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
            </Field>
          ) : (
            <>
              <Field id="recovery-key" label="Recovery key" error={error ?? undefined}>
                <Input id="recovery-key" autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} className="font-mono" />
              </Field>
              <Field id="recovery-new-pass" label="New passphrase">
                <Input id="recovery-new-pass" type="password" autoComplete="new-password" value={newPassphrase} onChange={(e) => setNewPassphrase(e.target.value)} />
              </Field>
              <StrengthMeter passphrase={newPassphrase} />
            </>
          )}
          <Button type="submit" className="w-full" disabled={busy || (mode === "passphrase" ? !passphrase : !recoveryKey || !newPassphrase)}>
            {busy ? <Loader2 className="animate-spin" /> : <KeyRound />} {mode === "passphrase" ? "Unlock" : "Recover vault"}
          </Button>
          <button
            type="button"
            className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
            onClick={() => {
              setMode(mode === "passphrase" ? "recovery" : "passphrase");
              setError(null);
            }}
          >
            {mode === "passphrase" ? "Forgot your passphrase? Use your recovery key" : "Back to passphrase"}
          </button>
        </form>
      </CardContent>
    </Card>
  );
}
