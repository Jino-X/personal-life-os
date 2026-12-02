import type { Metadata } from "next";
import { SetupRequired } from "@/components/shared/setup-required";

export const metadata: Metadata = { title: "Setup" };

export default function SetupPage() {
  return <SetupRequired />;
}
