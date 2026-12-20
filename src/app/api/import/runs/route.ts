import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db/client";
import { importRuns } from "@/db/schema";
import { requireOwnerSession } from "@/lib/auth";

export async function GET() {
  const unauth = await requireOwnerSession();
  if (unauth) return unauth;

  const db = await getDb();
  const runs = await db
    .select()
    .from(importRuns)
    .orderBy(desc(importRuns.startedAt))
    .limit(30);

  return NextResponse.json({ importRuns: runs });
}
