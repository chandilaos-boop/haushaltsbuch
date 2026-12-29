import { NextResponse } from "next/server";
import { requireOwnerSession } from "@/lib/auth";

const DOMAIN_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

interface CachedLogo {
  bytes: Uint8Array;
  contentType: string;
  expiresAt: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24h in-memory
const NEGATIVE_TTL_MS = 60 * 60 * 1000; // 1h for misses
const MAX_CACHE_ENTRIES = 250;

const logoCache = new Map<string, CachedLogo | { miss: true; expiresAt: number }>();

function pruneCache() {
  if (logoCache.size <= MAX_CACHE_ENTRIES) return;
  const firstKey = logoCache.keys().next().value;
  if (firstKey) logoCache.delete(firstKey);
}

async function fetchImageFromUrl(
  url: string
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; HaushaltsbuchLogoFetcher/1.0)",
        Accept: "image/png,image/webp,image/svg+xml,image/x-icon,image/*,*/*;q=0.8",
      },
    });
    if (!res.ok) return null;

    const contentType = res.headers.get("content-type") || "image/png";
    if (!contentType.startsWith("image/")) return null;

    const buf = new Uint8Array(await res.arrayBuffer());
    // Reject tiny placeholder / broken icons
    if (buf.byteLength < 200 || buf.byteLength > 512_000) return null;

    return { bytes: buf, contentType };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMerchantLogo(
  domain: string
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  // Primary: Google high-res favicon service (reliable, crisp 128px PNGs for major brands)
  const google = await fetchImageFromUrl(
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`
  );
  if (google) return google;

  // Fallback: DuckDuckGo icon service
  const ddg = await fetchImageFromUrl(
    `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`
  );
  if (ddg) return ddg;

  return null;
}

export async function GET(request: Request) {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const { searchParams } = new URL(request.url);
  const rawDomain = (searchParams.get("domain") || "").trim().toLowerCase();

  if (
    !rawDomain ||
    rawDomain.length > 100 ||
    !DOMAIN_RE.test(rawDomain) ||
    rawDomain.endsWith(".local") ||
    rawDomain.endsWith(".internal")
  ) {
    return new NextResponse(null, { status: 400 });
  }

  const now = Date.now();
  const cached = logoCache.get(rawDomain);
  if (cached && cached.expiresAt > now) {
    if ("miss" in cached) {
      return new NextResponse(null, {
        status: 404,
        headers: { "Cache-Control": "private, max-age=3600" },
      });
    }
    return new NextResponse(Buffer.from(cached.bytes), {
      status: 200,
      headers: {
        "Content-Type": cached.contentType,
        "Cache-Control": "private, max-age=604800, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const fetched = await fetchMerchantLogo(rawDomain);
  pruneCache();

  if (!fetched) {
    logoCache.set(rawDomain, { miss: true, expiresAt: now + NEGATIVE_TTL_MS });
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "private, max-age=3600" },
    });
  }

  logoCache.set(rawDomain, {
    bytes: fetched.bytes,
    contentType: fetched.contentType,
    expiresAt: now + CACHE_TTL_MS,
  });

  return new NextResponse(Buffer.from(fetched.bytes), {
    status: 200,
    headers: {
      "Content-Type": fetched.contentType,
      "Cache-Control": "private, max-age=604800, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
