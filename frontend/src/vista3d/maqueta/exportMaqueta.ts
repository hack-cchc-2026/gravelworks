import type { Lift, PendingReason, Solid } from '../geometry';
import { SHEET_REASONS } from '../geometry';
import { build3mf, buildStl } from './formats';
import { BED_MM, buildMaqueta, isPrintable, scaleLabel, type Maqueta } from './maqueta';

/** Why the sheet cannot be exported as a model, in the words of the button. */
const SHEET_REASON: Partial<Record<PendingReason, string>> = {
  missing_size: 'No se conoce el tamaño de la hoja, así que no se puede pasar a metros.',
  invalid_dpi: 'No se conoce la resolución de la hoja, así que no se puede pasar a metros.',
  missing_scale: 'La hoja no tiene escala: defínela para armar la maqueta.',
  invalid_scale: 'La escala de la hoja no es válida: corrígela para armar la maqueta.',
};

export type MaquetaState = { maqueta: Maqueta; reason: null } | { maqueta: null; reason: string };

/** The model of the solids shown, or the reason there is none. `lift` is the whole sheet; `solids` what is visible. */
export function prepareMaqueta(lift: Lift | null, solids: Solid[]): MaquetaState {
  if (!lift) return { maqueta: null, reason: 'Leyendo la hoja.' };
  const sheetReason = lift.pending.find((item) => SHEET_REASONS.includes(item.reason))?.reason;
  if (sheetReason) return { maqueta: null, reason: SHEET_REASON[sheetReason] ?? 'No se puede levantar esta hoja.' };
  if (!solids.some(isPrintable)) {
    return { maqueta: null, reason: 'No hay muros ni losas con alto o espesor para armar la maqueta.' };
  }
  const maqueta = buildMaqueta(solids);
  if (!maqueta) {
    return { maqueta: null, reason: `La planta no cabe en una cama de ${BED_MM} mm ni a 1:500.` };
  }
  return { maqueta, reason: null };
}

/** Short notice after a download, at most 45 characters. */
export function maquetaNotice(maqueta: Maqueta): string {
  return `Maqueta a ${scaleLabel(maqueta.denominator)}, ${Math.round(maqueta.size.x)} x ${Math.round(maqueta.size.y)} mm.`;
}

/** Tooltip of the buttons: what they download, at what scale. */
export function maquetaTitle(maqueta: Maqueta): string {
  return `Descarga la maqueta a ${scaleLabel(maqueta.denominator)} (${Math.round(maqueta.size.x)} x ${Math.round(maqueta.size.y)} mm) para imprimirla en 3D. Los muros y las losas se solapan: el laminador los une.`;
}

export const stlOfMaqueta = (maqueta: Maqueta, title: string) => buildStl(maqueta.mesh, title);
export const threeMfOfMaqueta = (maqueta: Maqueta, title: string, date: Date) => build3mf(maqueta.mesh, title, date);

export const STL_MIME = 'model/stl';
export const THREE_MF_MIME = 'model/3mf';
