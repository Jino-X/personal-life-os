import type { Metadata } from "next";
import { SavingsView } from "@/features/savings/components/savings-view";

export const metadata: Metadata = { title: "Savings Goals" };

export default function SavingsPage() {
  return <SavingsView />;
}
