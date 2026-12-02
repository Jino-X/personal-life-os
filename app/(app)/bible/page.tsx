import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export const metadata: Metadata = { title: "Bible & Journal" };

export default function Page() {
  return <ModulePlaceholder title="Bible & Journal" phase={7} />;
}
