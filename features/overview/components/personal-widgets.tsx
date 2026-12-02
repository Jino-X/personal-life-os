"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, BookMarked, Lock, LockOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListSkeleton } from "@/components/shared/loading";
import { EmptyState } from "@/components/shared/states";
import { MATERIAL_ICONS } from "@/features/library/components/library-view";
import { STATUS_LABELS } from "@/features/library/components/material-sheet";
import { useRecentMaterials } from "@/features/library/hooks";
import { VAULT_TYPE_LABELS } from "@/features/vault/components/vault-item-dialog";
import { VAULT_TYPE_ICONS } from "@/features/vault/components/vault-view";
import { VAULT_KEY } from "@/features/vault/hooks";
import { useData } from "@/hooks/use-data";
import { decryptJson, itemAad } from "@/lib/crypto/vault-crypto";
import { getSupabase } from "@/lib/supabase/client";
import { formatRelative } from "@/lib/format";
import { listRecentVaultItems, type VaultPayload } from "@/services/vault";
import { useVaultStore } from "@/stores/vault-store";

export function RecentVaultWidget() {
  const recent = useData([VAULT_KEY, "recent"], () => listRecentVaultItems(getSupabase(), 5), { offline: false });
  const key = useVaultStore((s) => s.key);
  const userId = useVaultStore((s) => s.userId);
  const [titles, setTitles] = useState<Record<string, string>>({});

  // Titles are decrypted locally only while the vault is unlocked.
  useEffect(() => {
    if (!key || !userId || !recent.data) return;
    let cancelled = false;
    Promise.all(
      recent.data.map(async (item) => {
        const payload = await decryptJson<VaultPayload>(key, item.ciphertext, item.iv, itemAad(userId, item.id)).catch(() => null);
        return [item.id, payload?.title ?? "—"] as const;
      }),
    ).then((pairs) => !cancelled && setTitles(Object.fromEntries(pairs)));
    return () => {
      cancelled = true;
    };
  }, [key, userId, recent.data]);

  const unlocked = Boolean(key);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
          {unlocked ? <LockOpen className="size-4 text-warning" /> : <Lock className="size-4 text-muted-foreground" />} Recently added to vault
        </CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/vault">
              {unlocked ? "Open" : "Unlock"} <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {recent.isLoading && !recent.data ? (
          <ListSkeleton rows={3} />
        ) : !recent.data?.length ? (
          <EmptyState icon={Lock} title="Vault is empty" className="py-6" />
        ) : (
          <ul className="divide-y divide-border">
            {recent.data.map((item) => {
              const Icon = VAULT_TYPE_ICONS[item.item_type];
              return (
                <li key={item.id} className="flex items-center gap-3 py-2.5">
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {unlocked ? (titles[item.id] ?? "…") : <span className="text-muted-foreground">{VAULT_TYPE_LABELS[item.item_type]} · encrypted</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatRelative(item.created_at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function RecentMaterialsWidget() {
  const recent = useRecentMaterials(5);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Recently added study materials</CardTitle>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/library">
              Library <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {recent.isLoading && !recent.data ? (
          <ListSkeleton rows={3} />
        ) : !recent.data?.length ? (
          <EmptyState icon={BookMarked} title="Nothing saved yet" className="py-6" />
        ) : (
          <ul className="divide-y divide-border">
            {recent.data.map((m) => {
              const Icon = MATERIAL_ICONS[m.material_type];
              return (
                <li key={m.id}>
                  <Link href={`/library?item=${m.id}`} className="flex items-center gap-3 rounded-md py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-sm">{m.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{STATUS_LABELS[m.reading_status]}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
