import type { ItemRow } from '../itemizado/rows';
import { useAclaraciones } from '../pendientes/aclaraciones/store';
import type { LinkTargets } from './model';
import { notasParaImprimir, type NotasImprimibles } from './print';
import { useNotas } from './store';

/** The aclaraciones registered and the rows of the itemizado that a note can still point at. */
export function linkTargets(aclaracionIds: readonly string[], rows: readonly Pick<ItemRow, 'key'>[]): LinkTargets {
  return { aclaraciones: new Set(aclaracionIds), partidas: new Set(rows.map((row) => row.key)) };
}

/** The notes of a project ready to print, with the links checked against what exists today. */
export function useNotasImprimibles(projectId: string, rows: readonly Pick<ItemRow, 'key'>[]): NotasImprimibles {
  const { state } = useNotas(projectId);
  const { items } = useAclaraciones(projectId);
  return notasParaImprimir(
    state.items,
    linkTargets(
      items.map((item) => item.id),
      rows,
    ),
  );
}
