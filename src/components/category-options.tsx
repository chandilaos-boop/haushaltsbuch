import type { CategoryDTO } from "./types";

const GROUP_ORDER: ReadonlyArray<{ label: string; kinds: readonly string[] }> = [
  { label: "Ausgaben", kinds: ["expense"] },
  {
    label: "Vermögensaufbau",
    kinds: ["saving", "investment", "debt_repayment"],
  },
  { label: "Einnahmen", kinds: ["income"] },
  { label: "Neutral", kinds: ["transfer"] },
];

export function CategorySelectOptions({
  categories,
}: {
  categories: CategoryDTO[];
}) {
  const knownKinds = new Set(GROUP_ORDER.flatMap((g) => g.kinds));
  const other = categories.filter((c) => !knownKinds.has(c.kind));

  return (
    <>
      {GROUP_ORDER.map((group) => {
        const items = categories.filter((c) => group.kinds.includes(c.kind));
        if (items.length === 0) return null;
        return (
          <optgroup key={group.label} label={group.label}>
            {items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
        );
      })}
      {other.length > 0 && (
        <optgroup label="Weitere">
          {other.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}
