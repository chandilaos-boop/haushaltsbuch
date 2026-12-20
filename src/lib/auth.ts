import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "hb_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

let ephemeralDevSecret: string | null = null;

function getSessionSecret(): string | null {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (process.env.NODE_ENV === "production") {
    return null;
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralDevSecret;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isAuthConfigured(): boolean {
  const hasPassword = Boolean(
    process.env.APP_PASSWORD_HASH || process.env.APP_PASSWORD
  );
  const hasSecret = getSessionSecret() !== null;
  return hasPassword && hasSecret;
}

export function verifyPassword(candidate: string): boolean {
  const hashEnv = process.env.APP_PASSWORD_HASH?.trim();
  if (hashEnv) {
    // Expected format: scrypt:<saltHex>:<hashHex>
    const parts = hashEnv.split(":");
    if (parts.length !== 3 || parts[0] !== "scrypt") {
      return false;
    }
    const [, saltHex, storedHashHex] = parts;
    const derived = crypto.scryptSync(candidate, saltHex, 64).toString("hex");
    return timingSafeEqualStr(derived, storedHashHex);
  }

  const plainEnv = process.env.APP_PASSWORD;
  if (plainEnv && plainEnv.length > 0) {
    return timingSafeEqualStr(candidate, plainEnv);
  }

  return false;
}

interface SessionPayload {
  sub: "owner";
  iat: number;
  exp: number;
}

export function createSessionToken(): string {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("SESSION_SECRET ist in Produktion nicht konfiguriert.");
  }
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: "owner",
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const secret = getSessionSecret();
  if (!secret) return false;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  if (!timingSafeEqualStr(providedSig, expectedSig)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (parsed.sub !== "owner") return false;
    const now = Math.floor(Date.now() / 1000);
    return typeof parsed.exp === "number" && parsed.exp > now;
  } catch {
    return false;
  }
}

export async function isAuthenticatedSession(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export async function requireOwnerSession(): Promise<NextResponse | null> {
  const ok = await isAuthenticatedSession();
  if (!ok) {
    return NextResponse.json(
      { error: "Nicht angemeldet. Bitte zuerst einloggen." },
      { status: 401 }
    );
  }
  return null;
}

export function verifyImportBearerToken(authHeader: string | null): boolean {
  const expected = process.env.IMPORT_API_TOKEN?.trim();
  if (!expected || expected.length < 16 || !authHeader) return false;
  if (!authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice("Bearer ".length).trim();
  return timingSafeEqualStr(provided, expected);
}
