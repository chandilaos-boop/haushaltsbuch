"use client";

import { useState } from "react";
import {
  ArrowDownLeft,
  Award,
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
  Percent,
  PiggyBank,
  Plane,
  Repeat,
  RotateCcw,
  Shield,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  Sparkles,
  Tag,
  TrendingUp,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { TransactionType } from "@/lib/finance/transaction-types";
import {
  buildMerchantLogoUrl,
  CUSTOM_LOGO_PATHS,
  resolveTransactionBrand,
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
  cat_verkaeufe: Tag,
  cat_kapitalertraege: Percent,
  cat_bonusprogramme: Award,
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
  accountId,
  size = "md",
}: {
  merchant: string;
  type: TransactionType;
  categoryId?: string | null;
  accountId?: string | null;
  categoryColor?: string;
  size?: "sm" | "md";
}) {
  const isInternalTransfer = type === "transfer" || categoryId === "cat_transfer";
  const brand = isInternalTransfer
    ? null
    : resolveTransactionBrand({ merchant, categoryId, accountId });
  const [failedDomain, setFailedDomain] = useState<string | null>(null);

  const customAsset = brand?.customIcon
    ? CUSTOM_LOGO_PATHS[brand.customIcon]
    : null;
  const showCustom = Boolean(customAsset);
  const showRemoteLogo = Boolean(
    brand?.domain && !showCustom && failedDomain !== brand.domain
  );
  const isPaypalAccount = accountId === "acc_paypal";
  const showPaypalFallback =
    !isInternalTransfer && !showCustom && !showRemoteLogo && isPaypalAccount;
  const showPaypalCornerBadge =
    !isInternalTransfer &&
    isPaypalAccount &&
    (showCustom || showRemoteLogo) &&
    brand?.customIcon !== "paypal";

  const hasBrandVisual =
    isInternalTransfer || showCustom || showRemoteLogo || showPaypalFallback;
  const FallbackIcon = resolveFallbackIcon(type, categoryId);

  const boxSize = size === "sm" ? "h-9 w-9 rounded-lg" : "h-10 w-10 rounded-xl";
  const iconSize = size === "sm" ? "h-4 w-4" : "h-[18px] w-[18px]";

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
            ? {
                backgroundColor: isInternalTransfer
                  ? "#0f172a"
                  : showPaypalFallback
                    ? "#ffffff"
                    : (brand?.bgColor ?? "#ffffff"),
              }
            : undefined
        }
      >
        {isInternalTransfer ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/logos/owner-avatar.png"
            alt="Interne Umbuchung"
            className="h-full w-full object-cover"
          />
        ) : customAsset ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={customAsset.src}
            alt={brand!.brand}
            className={
              customAsset.fit === "cover"
                ? "h-full w-full object-cover"
                : "h-full w-full object-contain p-0.5"
            }
          />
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
        ) : showPaypalFallback ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/logos/paypal.png"
            alt="PayPal"
            className="h-full w-full object-contain p-0.5"
          />
        ) : (
          <FallbackIcon className={iconSize} strokeWidth={1.9} />
        )}
      </div>
      {showPaypalCornerBadge && (
        <span
          title="Über PayPal bezahlt"
          className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-white border border-[var(--border)] flex items-center justify-center overflow-hidden shadow-xs"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logos/paypal.png"
            alt="PayPal"
            className="h-3 w-3 object-contain"
          />
        </span>
      )}
    </div>
  );
}
