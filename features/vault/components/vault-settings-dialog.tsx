"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field } from "@/components/shared/field";
import { RecoveryKeyCard, toRecord } from "@/features/vault/components/vault-gate";
import { refreshVault, useVaultKeys } from "@/features/vault/hooks";
import { useSettings } from "@/hooks/use-profile";
import { changePassphrase, rotateRecoveryKey, VaultError } from "@/lib/crypto/vault-crypto";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { updateVaultKeys } from "@/services/vault";

export function VaultSettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const keys = useVaultKeys();
  const { settings, save } = useSettings();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [rotatePass, setRotatePass] = useState("");
  const [newRecovery, setNewRecovery] = useState<string | null>(null);
  const [busy, setBusy] = useState<"pass" | "recovery" | null>(null);

  const change = async () => {
    if (!keys.data) return;
    setBusy("pass");
    try {
      const patch = await changePassphrase(toRecord(keys.data), current, next);
      await updateVaultKeys(getSupabase(), patch);
      await refreshVault();
      setCurrent("");
      setNext("");
      toast.success("Passphrase changed. Your recovery key still works.");
    } catch (error) {
      toast.error(error instanceof VaultError ? error.message : toErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const rotate = async () => {
    if (!keys.data) return;
    setBusy("recovery");
    try {
      const { patch, recoveryKey } = await rotateRecoveryKey(toRecord(keys.data), rotatePass);
      await updateVaultKeys(getSupabase(), patch);
      await refreshVault();
      setRotatePass("");
      setNewRecovery(recoveryKey);
    } catch (error) {
      toast.error(error instanceof VaultError ? error.message : toErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setNewRecovery(null);
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Vault security</DialogTitle>
          <DialogDescription>
            {keys.data && `PBKDF2-SHA-256 · ${keys.data.kdf_iterations.toLocaleString()} iterations · AES-256-GCM · updated ${formatDateTime(keys.data.updated_at)}`}
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-3">
          <h3 className="text-sm font-medium">Auto-lock</h3>
          <Select
            value={String(settings?.vault_auto_lock_minutes ?? 5)}
            onValueChange={(v) => void save({ vault_auto_lock_minutes: Number(v) }).then(() => toast.success("Saved"))}
          >
            <SelectTrigger className="w-full" aria-label="Auto-lock">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">After 1 minute idle</SelectItem>
              <SelectItem value="5">After 5 minutes idle</SelectItem>
              <SelectItem value="15">After 15 minutes idle</SelectItem>
              <SelectItem value="60">After 1 hour idle</SelectItem>
              <SelectItem value="0">Only when I reload or sign out</SelectItem>
            </SelectContent>
          </Select>
        </section>

        <section className="space-y-3 border-t pt-4">
          <h3 className="text-sm font-medium">Change passphrase</h3>
          <Field id="vs-current" label="Current passphrase">
            <Input id="vs-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field id="vs-next" label="New passphrase" hint="At least 12 characters.">
            <Input id="vs-next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Button onClick={() => void change()} disabled={!current || !next || busy !== null}>
            {busy === "pass" && <Loader2 className="animate-spin" />} Change passphrase
          </Button>
        </section>

        <section className="space-y-3 border-t pt-4">
          <h3 className="text-sm font-medium">New recovery key</h3>
          <p className="text-xs text-muted-foreground">Generates a new recovery key. Your old recovery key will stop working.</p>
          {newRecovery ? (
            <RecoveryKeyCard recoveryKey={newRecovery} />
          ) : (
            <>
              <Field id="vs-rotate" label="Passphrase">
                <Input id="vs-rotate" type="password" autoComplete="current-password" value={rotatePass} onChange={(e) => setRotatePass(e.target.value)} />
              </Field>
              <Button variant="outline" onClick={() => void rotate()} disabled={!rotatePass || busy !== null}>
                {busy === "recovery" && <Loader2 className="animate-spin" />} Generate new recovery key
              </Button>
            </>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
