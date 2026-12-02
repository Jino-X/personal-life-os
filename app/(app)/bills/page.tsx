import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export const metadata: Metadata = { title: "Bills & Reminders" };

export default function Page() {
  return <ModulePlaceholder title="Bills & Reminders" phase={3} />;
}
