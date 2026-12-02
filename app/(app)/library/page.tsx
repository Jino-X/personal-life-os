import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export const metadata: Metadata = { title: "Knowledge Library" };

export default function Page() {
  return <ModulePlaceholder title="Knowledge Library" phase={5} />;
}
