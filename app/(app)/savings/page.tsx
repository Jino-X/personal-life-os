import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export const metadata: Metadata = { title: "Savings Goals" };

export default function Page() {
  return <ModulePlaceholder title="Savings Goals" phase={2} />;
}
