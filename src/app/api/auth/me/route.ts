import { NextResponse } from "next/server";
import { isAuthenticatedSession, isAuthConfigured } from "@/lib/auth";

export async function GET() {
  const authenticated = await isAuthenticatedSession();
  return NextResponse.json({
    authenticated,
    configured: isAuthConfigured(),
  });
}
