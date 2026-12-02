import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export const metadata: Metadata = { title: "Private Vault" };

export default function Page() {
  return <ModulePlaceholder title="Private Vault" phase={5} />;
}
