import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export const metadata: Metadata = { title: "Daily News" };

export default function Page() {
  return <ModulePlaceholder title="Daily News" phase={7} />;
}
