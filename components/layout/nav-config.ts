import {
  BookOpen,
  Bot,
  Cpu,
  HandCoins,
  LayoutDashboard,
  Library,
  Lock,
  Newspaper,
  PiggyBank,
  Receipt,
  Settings,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  group: "main" | "personal" | "daily" | "system";
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard, group: "main" },
  { href: "/finance", label: "Finance", icon: Wallet, group: "main" },
  { href: "/bills", label: "Bills & Reminders", icon: Receipt, group: "main" },
  { href: "/savings", label: "Savings Goals", icon: PiggyBank, group: "main" },
  { href: "/debts", label: "Borrowed & Lent", icon: HandCoins, group: "main" },
  { href: "/vault", label: "Private Vault", icon: Lock, group: "personal" },
  { href: "/library", label: "Knowledge Library", icon: Library, group: "personal" },
  { href: "/news", label: "Daily News", icon: Newspaper, group: "daily" },
  { href: "/ai-news", label: "AI News", icon: Cpu, group: "daily" },
  { href: "/bible", label: "Bible & Journal", icon: BookOpen, group: "daily" },
  { href: "/assistant", label: "AI Assistant", icon: Bot, group: "system" },
  { href: "/settings", label: "Settings", icon: Settings, group: "system" },
];

export const NAV_GROUP_LABELS: Record<NavItem["group"], string> = {
  main: "Money",
  personal: "Personal",
  daily: "Daily",
  system: "System",
};

/** Bottom navigation on mobile (the rest live in the "More" sheet). */
export const MOBILE_PRIMARY = ["/overview", "/finance", "/bills", "/bible"];

export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
