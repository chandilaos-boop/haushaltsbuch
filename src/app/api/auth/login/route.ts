import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionToken,
  isAuthConfigured,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  password: z.string().min(1),
});

export async function POST(request: Request) {
  if (!isAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Anmeldung nicht konfiguriert. Bitte APP_PASSWORD_HASH (oder APP_PASSWORD) und SESSION_SECRET in .env.local setzen.",
      },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Bitte Passwort eingeben." },
      { status: 400 }
    );
  }

  if (!verifyPassword(parsed.data.password)) {
    return NextResponse.json(
      { error: "Passwort ist nicht korrekt." },
      { status: 401 }
    );
  }

  const token = createSessionToken();
  const response = NextResponse.json({ authenticated: true });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return response;
}
