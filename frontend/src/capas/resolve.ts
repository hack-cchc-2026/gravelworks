import type { Page } from '../api/types';
import { placeLayer, type LayerPlacement, type LayerRef } from './align';
import { DEFAULT_RUN_HEIGHT_M, groupOf, inferDiscipline, type DisciplineId, type GroupId } from './disciplines';
import type { CapasState } from './store';

/** A sheet with its specialty and, when it is a layer, the sheet of architecture it goes over. */
export type SheetLayer = {
  page: Page;
  discipline: DisciplineId;
  /** The specialty was not chosen: it is the one the name suggests. */
  suggested: boolean;
  /** The sheet of architecture it overlays; `null` for architecture itself or when there is none. */
  baseId: string | null;
  refs: LayerRef[];
  visible: boolean;
  opacity: number;
};

export const DEFAULT_OPACITY = 0.8;

const STOP = new Set(['planta', 'plano', 'lamina', 'hoja', 'nivel', 'piso', 'de', 'del', 'la', 'el', 'los', 'las', 'rev', 'ejemplo']);
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The words of the name that identify the level («piso tipo», «101»), without the code letters or the revision. */
function levelWords(name: string): Set<string> {
  const text = fold(name).replace(/\([^)]*\)/g, ' ');
  const words = text.split(/[^a-z0-9]+/).filter((word) => word.length > 0);
  const numeric = words.filter((word) => /^\d+$/.test(word));
  const named = words.filter((word) => /^[a-z]{3,}$/.test(word) && !STOP.has(word) && !['electrica', 'sanitaria', 'estructura'].includes(word));
  return new Set([...numeric, ...named]);
}

/**
 * The architecture sheet a layer goes over: the one whose name shares the most words with it («piso tipo», the number
 * of the sheet). A tie goes to the latest sheet, which is the latest revision. With nothing in common, a single
 * architecture sheet is the base; with several, none (the person picks).
 */
export function inferBase(layer: Page, architecture: readonly Page[]): string | null {
  if (architecture.length === 0) return null;
  const mine = levelWords(layer.name);
  let best: Page | null = null;
  let bestScore = 0;
  for (const candidate of architecture) {
    const score = [...levelWords(candidate.name)].filter((word) => mine.has(word)).length;
    if (score > bestScore || (score === bestScore && score > 0 && best !== null && candidate.page_number > best.page_number)) {
      best = candidate;
      bestScore = score;
    }
  }
  if (best) return best.id;
  return architecture.length === 1 ? architecture[0].id : null;
}

/** Every sheet with its specialty, base and layer settings: what was chosen, else what the name suggests. */
export function resolveSheets(pages: readonly Page[], state: CapasState): Map<string, SheetLayer> {
  const ordered = [...pages].sort((a, b) => a.page_number - b.page_number);
  const disciplines = new Map(
    ordered.map((page) => {
      const chosen = state.sheets[page.id]?.discipline;
      return [page.id, { discipline: chosen ?? inferDiscipline(page.name).discipline, suggested: chosen === undefined }] as const;
    }),
  );
  const architecture = ordered.filter((page) => disciplines.get(page.id)?.discipline === 'arquitectura');
  const resolved = new Map<string, SheetLayer>();
  for (const page of ordered) {
    const entry = state.sheets[page.id] ?? {};
    const { discipline, suggested } = disciplines.get(page.id) as { discipline: DisciplineId; suggested: boolean };
    const isBase = discipline === 'arquitectura';
    const chosenBase = entry.baseId !== undefined && (entry.baseId === null || architecture.some((candidate) => candidate.id === entry.baseId));
    const baseId = isBase ? null : chosenBase ? (entry.baseId as string | null) : inferBase(page, architecture);
    resolved.set(page.id, { page, discipline, suggested, baseId, refs: entry.refs ?? [], visible: entry.visible ?? true, opacity: entry.opacity ?? DEFAULT_OPACITY });
  }
  return resolved;
}

/** The layers of an architecture sheet: the sheets of other specialties that go over it, in sheet order. */
export const layersOf = (baseId: string, sheets: ReadonlyMap<string, SheetLayer>): SheetLayer[] => [...sheets.values()].filter((sheet) => sheet.baseId === baseId);

/** The architecture sheet a sheet belongs to: itself when it is one, or its base. */
export const baseOfSheet = (sheet: SheetLayer): string | null => (sheet.discipline === 'arquitectura' ? sheet.page.id : sheet.baseId);

/** Placement of a layer over its base; `null` for a base, or when a sheet has no size. */
export function placementOf(sheet: SheetLayer, sheets: ReadonlyMap<string, SheetLayer>): LayerPlacement | null {
  const base = sheet.baseId ? sheets.get(sheet.baseId) : null;
  return base ? placeLayer(sheet.page, base.page, sheet.refs) : null;
}

export const groupOfSheet = (sheet: SheetLayer): GroupId => groupOf(sheet.discipline);

export const runHeight = (discipline: DisciplineId, state: CapasState): number => state.heights[discipline] ?? DEFAULT_RUN_HEIGHT_M[discipline];
