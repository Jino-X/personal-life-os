import { createElement } from "react";
import {
  Briefcase,
  Bus,
  Clapperboard,
  CreditCard,
  Fuel,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Percent,
  PiggyBank,
  Plane,
  Repeat,
  Shield,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Store,
  Tag,
  TrendingUp,
  Undo2,
  Utensils,
  Wifi,
  Zap,
  Car,
  Baby,
  Dumbbell,
  BookOpen,
  Smartphone,
  Coffee,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

/** Icons available for categories and savings goals (stored by name in the DB). */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  "shopping-basket": ShoppingBasket,
  utensils: Utensils,
  bus: Bus,
  car: Car,
  fuel: Fuel,
  "shopping-bag": ShoppingBag,
  zap: Zap,
  home: Home,
  wifi: Wifi,
  smartphone: Smartphone,
  "heart-pulse": HeartPulse,
  "graduation-cap": GraduationCap,
  "book-open": BookOpen,
  clapperboard: Clapperboard,
  plane: Plane,
  repeat: Repeat,
  shield: Shield,
  landmark: Landmark,
  "credit-card": CreditCard,
  sparkles: Sparkles,
  gift: Gift,
  coffee: Coffee,
  dumbbell: Dumbbell,
  baby: Baby,
  briefcase: Briefcase,
  laptop: Laptop,
  store: Store,
  "trending-up": TrendingUp,
  percent: Percent,
  "undo-2": Undo2,
  "piggy-bank": PiggyBank,
  tag: Tag,
};

export function iconFor(name: string | null | undefined): LucideIcon {
  return (name && CATEGORY_ICONS[name]) || Tag;
}

/** Renders a stored icon name (static lookup, so no component is created per render). */
export function NamedIcon({ icon, ...props }: { icon: string | null | undefined } & Omit<LucideProps, "name">) {
  return createElement(iconFor(icon), props);
}
