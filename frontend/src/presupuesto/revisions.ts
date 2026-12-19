const REVISION = /^(.*?)\s*\(\s*rev\.?\s*([A-Za-z0-9]+)\s*\)\s*$/i;

/** "A-101 Planta piso tipo (rev. B)" is the sheet "A-101 Planta piso tipo" in revision "B". Without a suffix there is no revision. */
export function parseSheetName(name: string): { base: string; rev: string | null } {
  const match = REVISION.exec(name.trim());
  return match ? { base: match[1].trim(), rev: match[2].toUpperCase() } : { base: name.trim(), rev: null };
}

/** Revisions go 1, 2, 10 for numbers and A, B, Z, AA for letters; a revision is newer than no revision. */
export function compareRevision(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b)) return Number(a) - Number(b);
  return a.length !== b.length ? a.length - b.length : a.localeCompare(b);
}

/**
 * Of the sheets that are the same drawing in several revisions, only the newest one. Sheets with other names stay.
 * The order of the sheets is kept.
 */
export function latestSheets<T extends { name: string }>(sheets: readonly T[]): T[] {
  const newest = new Map<string, T>();
  for (const sheet of sheets) {
    const { base, rev } = parseSheetName(sheet.name);
    const key = base.toLowerCase();
    const kept = newest.get(key);
    if (!kept || compareRevision(rev, parseSheetName(kept.name).rev) > 0) newest.set(key, sheet);
  }
  return sheets.filter((sheet) => newest.get(parseSheetName(sheet.name).base.toLowerCase()) === sheet);
}
