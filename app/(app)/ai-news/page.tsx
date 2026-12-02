import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export const metadata: Metadata = { title: "AI News" };

export default function Page() {
  return <ModulePlaceholder title="AI News" phase={7} />;
}
