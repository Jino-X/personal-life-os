"use client";

import { useState } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/components/providers/auth-provider";
import { PreferenceRow } from "@/features/settings/components/preferences-section";
import { functionsUrl } from "@/lib/env";
import { getSupabase } from "@/lib/supabase/client";
import { toErrorMessage } from "@/lib/errors";
import type { Database } from "@/types/database";

type TableName = keyof Database["public"]["Tables"];

/** Every user-owned table (RLS limits each query to the signed-in user). */
const EXPORT_TABLES: TableName[] = [
  "profiles",
  "app_settings",
  "expense_categories",
  "payment_methods",
  "income",
  "transactions",
  "budgets",
  "savings_goals",
  "savings_contributions",
  "debts",
  "debt_entries",
  "bills",
  "bill_reminders",
  "notifications",
  "vault_folders",
  "vault_items",
  "vault_files",
  "vault_keys",
  "study_folders",
  "study_collections",
  "study_tags",
  "study_materials",
  "study_material_tags",
  "study_annotations",
  "saved_news",
  "bible_readings",
  "bible_favorites",
  "bible_notes",
  "prayer_journal",
];

const CONFIRMATION = "DELETE MY ACCOUNT";

export function DataSection() {
  const { user, signOut } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);

  const exportData = async () => {
    setExporting(true);
    try {
      const supabase = getSupabase();
      const out: Record<string, unknown> = {
        exportedAt: new Date().toISOString(),
        account: { id: user?.id, email: user?.email },
        note: "Vault items remain encrypted (ciphertext + wrapped key). Keep your passphrase or recovery key to read them. Uploaded files are not included.",
      };
      for (const table of EXPORT_TABLES) {
        const rows: unknown[] = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase.from(table).select("*").range(from, from + 999);
          if (error) throw error;
          rows.push(...data);
          if (data.length < 1000) break;
        }
        out[table] = rows;
      }
      const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `life-os-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Export downloaded");
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      const { data } = await getSupabase().auth.getSession();
      const response = await fetch(functionsUrl("delete-account"), {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ confirm }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? `Deletion failed (${response.status})`);
      toast.success("Your account and data were deleted.");
      await signOut();
    } catch (error) {
      toast.error(toErrorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card id="data">
      <CardHeader>
        <CardTitle>Data &amp; privacy</CardTitle>
        <CardDescription>Your data lives only in your Supabase project, isolated by Row Level Security.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y divide-border">
        <PreferenceRow label="Export my data" description="Download everything as JSON (vault stays encrypted).">
          <Button variant="outline" onClick={() => void exportData()} disabled={exporting}>
            {exporting ? <Loader2 className="animate-spin" /> : <Download />} Export
          </Button>
        </PreferenceRow>
        <PreferenceRow label="Delete account" description="Permanently deletes your account, data and uploaded files.">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="destructive">
                <Trash2 /> Delete
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete your account permanently?</DialogTitle>
                <DialogDescription>
                  Finance records, bills, reminders, vault, library, Bible notes and prayer journal are deleted with all
                  uploaded files. This cannot be undone. Export your data first if you want a copy.
                </DialogDescription>
              </DialogHeader>
              <Input
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder={CONFIRMATION}
                aria-label={`Type ${CONFIRMATION} to confirm`}
                autoComplete="off"
              />
              <DialogFooter>
                <Button variant="destructive" onClick={() => void deleteAccount()} disabled={confirm !== CONFIRMATION || deleting}>
                  {deleting && <Loader2 className="animate-spin" />} Delete everything
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </PreferenceRow>
      </CardContent>
    </Card>
  );
}
