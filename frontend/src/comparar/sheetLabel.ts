const REVISION = /\s*(\((?:rev\.?|revisión)[^)]*\))\s*$/i;

/**
 * The name of a sheet short enough for a select on a phone: its code and the first word after it, and the revision at
 * the end when it has one, since two versions of a sheet differ only there. «ARQ-01 Plantas 1er y 2do piso, mansarda»
 * is «ARQ-01 Plantas»; «A-101 Planta piso tipo (rev. B)» is «A-101 Planta (rev. B)». A name of two words or fewer stays.
 */
export function shortSheetName(name: string): string {
  const revision = name.match(REVISION)?.[1] ?? '';
  const words = name.replace(REVISION, '').trim().split(/\s+/);
  if (words.length <= 2) return name.trim();
  // Up to two words, and none past a comma: «Planta, cortes y elevaciones» is «Planta».
  const kept: string[] = [];
  for (const word of words.slice(0, 2)) {
    kept.push(word);
    if (/[,;:]$/.test(word)) break;
  }
  const short = kept.join(' ').replace(/[,;:]$/, '');
  return revision ? `${short} ${revision}` : short;
}
