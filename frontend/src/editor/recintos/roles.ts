import type { Condition } from '../../api/types';

/*
 * What a partida is, from its name: the same word beginnings as the closed model of the 3D view
 * (vista3d/closure.ts `partidaRole`), so both read a sheet the same way. Case and accents do not matter.
 * A copy of the table, not an import: that file lives in another branch.
 */
export type PartidaRole = 'muro' | 'ventana' | 'puerta' | 'losa' | 'techo';

/** Word beginnings that tell what a partida is. The first match wins, in this order. */
const ROLE_WORDS: ReadonlyArray<readonly [PartidaRole, readonly string[]]> = [
  ['ventana', ['ventan']],
  ['puerta', ['puerta', 'porton']],
  ['muro', ['muro', 'tabique', 'medianer']],
  ['losa', ['losa', 'radier', 'piso']],
  ['techo', ['cubierta', 'techumbre']],
];

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** What a partida is, or null when its name does not say. */
export function partidaRole(name: string): PartidaRole | null {
  const words = normalize(name).split(/[^a-z0-9]+/).filter(Boolean);
  for (const [role, stems] of ROLE_WORDS) {
    if (words.some((word) => stems.some((stem) => word.startsWith(stem)))) return role;
  }
  return null;
}

/** A slab, floor, raft or roof: its area is a surface, not a room. */
export const isSlabRole = (role: PartidaRole | null): boolean => role === 'losa' || role === 'techo';

export function roleMap(conditions: readonly Condition[]): Map<string, PartidaRole | null> {
  return new Map(conditions.map((condition) => [condition.id, partidaRole(condition.name)]));
}
