import type { Condition, Page, Shape } from '../../api/types';
import { liftSheet, sheetProblem, type Lift, type PendingReason } from '../geometry';
import { buildIfc, exportableCount } from './writer';

/** Why a sheet cannot be exported, in the words of the menu. */
const SHEET_REASON: Partial<Record<PendingReason, string>> = {
  missing_size: 'No se conoce el tamaño de la hoja, así que no se puede pasar a metros.',
  invalid_dpi: 'No se conoce la resolución de la hoja, así que no se puede pasar a metros.',
  missing_scale: 'La hoja no tiene escala: defínela para exportar el modelo.',
  invalid_scale: 'La escala de la hoja no es válida: corrígela para exportar el modelo.',
};

/** `null` when the sheet has something to export; otherwise the reason, ready to show. */
export function ifcUnavailableReason(page: Page, shapes: Shape[], lift: Lift): string | null {
  const problem = sheetProblem(page);
  if (problem !== null) return SHEET_REASON[problem] ?? 'No se puede levantar esta hoja.';
  if (shapes.length === 0) return 'La hoja no tiene mediciones todavía.';
  if (exportableCount(lift) === 0) return 'Ninguna medición tiene alto o espesor para levantarla: completa los datos de sus partidas.';
  return null;
}

/** Lifts the sheet and says whether it can go to IFC. */
export function prepareIfc(page: Page, shapes: Shape[], conditions: Condition[]): { lift: Lift; reason: string | null } {
  const lift = liftSheet(page, shapes, conditions);
  return { lift, reason: ifcUnavailableReason(page, shapes, lift) };
}

/** The IFC text of one sheet; `date` comes from the caller. */
export function ifcOfSheet(page: Page, shapes: Shape[], conditions: Condition[], projectName: string, date: Date): string {
  return buildIfc(liftSheet(page, shapes, conditions), { projectName, sheetName: page.name, date, conditions, projectId: page.project_id, pageId: page.id });
}

/** Starts the download of a text file in the browser. */
export function downloadText(text: string, fileName: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // The browser may still be reading the blob when the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
