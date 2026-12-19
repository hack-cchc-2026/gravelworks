/**
 * Short label of a sheet for a chip: its code (the first word of the name) and, when the name has one, its revision.
 * "A-101 Planta piso tipo (rev. A)" is "A-101 · A"; "A-102" stays "A-102". The case is kept as written.
 */
export function sheetChipLabel(name: string): string {
  const code = name.trim().split(/\s+/)[0] ?? '';
  // "rev" followed by a dot or a space, so "Revestimientos" is not read as a revision.
  const revision = /\brev(?:\.\s*|\s+)([a-z0-9]{1,3})\b/i.exec(name)?.[1];
  return revision ? `${code} · ${revision}` : code;
}
