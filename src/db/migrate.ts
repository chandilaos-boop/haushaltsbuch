import { createDatabase } from "./client";

async function main() {
  const { close } = await createDatabase();
  console.log("Migrationen und Standarddaten erfolgreich angewendet.");
  await close();
}

main().catch((err) => {
  console.error("Migration fehlgeschlagen:", err);
  process.exit(1);
});
