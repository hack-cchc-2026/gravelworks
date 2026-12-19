/** A count out of a total: «3 de 8». Only built with a total above zero, so a share is always real. */
export type Bar = { done: number; total: number };

export const makeBar = (done: number, total: number): Bar | null => (total > 0 ? { done: Math.min(done, total), total } : null);

/** 0 to 100, rounded down so «100 %» only appears when everything is done. */
export const percentOf = (bar: Bar): number => Math.floor((bar.done / bar.total) * 100);

export type StageId = 'medir' | 'presupuestar' | 'licitar';

export const STAGE_LABEL: Record<StageId, string> = {
  medir: 'Medir',
  presupuestar: 'Presupuestar',
  licitar: 'Licitar',
};

export const STAGE_ORDER: readonly StageId[] = ['medir', 'presupuestar', 'licitar'];
