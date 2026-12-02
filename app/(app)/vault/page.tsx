import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/shared/loading";
import { VaultView } from "@/features/vault/components/vault-view";

export const metadata: Metadata = { title: "Private Vault" };

export default function VaultPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VaultView />
    </Suspense>
  );
}
