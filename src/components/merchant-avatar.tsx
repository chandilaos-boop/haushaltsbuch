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

function UlenspiegelLogo() {
  return (
    <svg
      viewBox="0 0 40 40"
      className="h-8 w-8"
      role="img"
      aria-label="Ulenspiegel"
    >
      {/* Narrenkappe */}
      <path
        d="M9 17 C8 9, 15 5, 20 11 C25 5, 32 9, 31 17 Z"
        fill="#dc2626"
      />
      <path
        d="M20 11 C25 5, 32 9, 31 17 L20 16 Z"
        fill="#16a34a"
      />
      {/* Kleine Schellen an den Zipfeln */}
      <circle cx="8.5" cy="11.5" r="2.2" fill="#facc15" stroke="#92400e" strokeWidth="0.7" />
      <circle cx="31.5" cy="11.5" r="2.2" fill="#facc15" stroke="#92400e" strokeWidth="0.7" />
      {/* Eulenkopf */}
      <ellipse cx="20" cy="24.5" rx="11" ry="10" fill="#78350f" />
      <ellipse cx="20" cy="26.5" rx="7.5" ry="6.8" fill="#fde68a" />
      {/* Linkes Auge (groß & wach) */}
      <circle cx="15.5" cy="23.5" r="3.4" fill="#ffffff" stroke="#78350f" strokeWidth="1" />
      <circle cx="16.2" cy="23.5" r="1.6" fill="#0f172a" />
      <circle cx="16.8" cy="22.8" r="0.55" fill="#ffffff" />
      {/* Rechtes Auge (freches Zwinkern) */}
      <path
        d="M22.2 23.8 Q24.8 21.3 27.4 23.8"
        fill="none"
        stroke="#0f172a"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* Schnabel */}
      <path d="M18.4 26.2 L21.6 26.2 L20 29.4 Z" fill="#f59e0b" />
      {/* Schmunzeln */}
      <path
        d="M17.2 30.8 Q20 32.6 22.8 30.4"
        fill="none"
        stroke="#78350f"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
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
  const brand = resolveMerchantBrand(merchant);
  const [failedDomain, setFailedDomain] = useState<string | null>(null);

  const showCustom = Boolean(brand?.customIcon);
  const showRemoteLogo = Boolean(
    brand?.domain && !showCustom && failedDomain !== brand.domain
  );
  const hasBrandVisual = showCustom || showRemoteLogo;
  const FallbackIcon = resolveFallbackIcon(type, categoryId);

  const boxSize = size === "sm" ? "h-9 w-9 rounded-lg" : "h-10 w-10 rounded-xl";
  const iconSize = size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]";
  const dotColor = categoryColor ?? "#94a3b8";

  return (
    <div className="relative shrink-0">
      <div
        className={`${boxSize} flex items-center justify-center overflow-hidden border border-[var(--border)] transition-colors ${
          hasBrandVisual
            ? ""
            : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
        }`}
        style={
          hasBrandVisual
            ? { backgroundColor: brand!.bgColor ?? "#ffffff" }
            : undefined
        }
      >
        {showCustom && brand?.customIcon === "ulenspiegel" ? (
          <UlenspiegelLogo />
        ) : showRemoteLogo && brand?.domain ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={buildMerchantLogoUrl(brand.domain)}
            alt={brand.brand}
            loading="lazy"
            decoding="async"
            onError={() => setFailedDomain(brand.domain ?? null)}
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
