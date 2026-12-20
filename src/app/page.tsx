import { redirect } from "next/navigation";
import { isAuthenticatedSession } from "@/lib/auth";
import { HaushaltsbuchApp } from "@/components/haushaltsbuch-app";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const authenticated = await isAuthenticatedSession();
  if (!authenticated) {
    redirect("/login");
  }

  return <HaushaltsbuchApp />;
}
