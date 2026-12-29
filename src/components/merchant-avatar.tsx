"use client";

import { useState } from "react";
import {
  ArrowDownLeft,
  Briefcase,
  Car,
  Coins,
  Dumbbell,
  FileText,
  Film,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  PiggyBank,
  Plane,
  Repeat,
  RotateCcw,
  Shield,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { TransactionType } from "@/lib/finance/transaction-types";
import {
  buildMerchantLogoUrl,
  resolveMerchantBrand,
} from "@/lib/merchants/logos";

const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  cat_wohnen: Home,
  cat_versicherungen: Shield,
  cat_vertraege: FileText,
  cat_abos: Repeat,
  cat_lebensmittel: ShoppingCart,
  cat_auswaerts: Utensils,
  cat_haushalt_hygiene: Sparkles,
  cat_technik: Laptop,
  cat_kleidung: Shirt,
  cat_urlaub_reisen: Plane,
  cat_sport: Dumbbell,
  cat_unterhaltung: Film,
  cat_geschenke: Gift,
  cat_mobilitaet: Car,
  cat_medizinisches: HeartPulse,
  cat_werbungskosten: Briefcase,
  cat_bildung: GraduationCap,
  cat_sparen: PiggyBank,
  cat_investitionen: TrendingUp,
  cat_schuldentilgung: ShieldCheck,
  cat_gehalt: Briefcase,
  cat_nachhilfe: GraduationCap,
  cat_einnahmen_sonstige: ArrowDownLeft,
  cat_transfer: Landmark,
  cat_sonstiges: Coins,
};

function resolveFallbackIcon(
  type: TransactionType,
  categoryId: string | null | undefined
): LucideIcon {
  if (type === "transfer") return Landmark;
  if (type === "saving" || type === "saving_withdrawal") return PiggyBank;
  if (type === "investment" || type === "investment_withdrawal") {
    return TrendingUp;
  }
  if (type === "debt_repayment") return ShieldCheck;
  if (type === "refund") return RotateCcw;
  if (categoryId && CATEGORY_ICON_MAP[categoryId]) {
    return CATEGORY_ICON_MAP[categoryId];
  }
  if (type === "income") return ArrowDownLeft;
  return Coins;
}

export function MerchantAvatar({
  merchant,
  type,
  categoryId,
  categoryColor,
  size = "md",
}: {
  merchant: string;
  type: TransactionType;
  categoryId?: string | null;
  categoryColor?: string;
  size?: "sm" | "md";
}) {
  const brand = type === "transfer" ? null : resolveMerchantBrand(merchant);
  const [failedDomain, setFailedDomain] = useState<string | null>(null);

  const showLogo = Boolean(brand && failedDomain !== brand.domain);
  const FallbackIcon = resolveFallbackIcon(type, categoryId);

  const boxSize = size === "sm" ? "h-9 w-9 rounded-lg" : "h-10 w-10 rounded-xl";
  const iconSize = size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]";
  const dotColor = categoryColor ?? "#94a3b8";

  return (
    <div className="relative shrink-0">
      <div
        className={`${boxSize} flex items-center justify-center overflow-hidden border border-[var(--border)] transition-colors ${
          showLogo
            ? ""
            : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
        }`}
        style={
          showLogo
            ? { backgroundColor: brand!.bgColor ?? "#ffffff" }
            : undefined
        }
      >
        {showLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={buildMerchantLogoUrl(brand!.domain)}
            alt={brand!.brand}
            loading="lazy"
            decoding="async"
            onError={() => setFailedDomain(brand!.domain)}
            className="h-7 w-7 object-contain"
          />
        ) : (
          <FallbackIcon className={iconSize} strokeWidth={1.9} />
        )}
      </div>
      <span
        className="absolute -top-0.5 -left-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--surface)]"
        style={{ backgroundColor: dotColor }}
        aria-hidden="true"
      />
    </div>
  );
}
