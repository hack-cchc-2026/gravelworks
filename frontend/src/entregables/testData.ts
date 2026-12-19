import type { Entregable } from './types';

/** The day every test of this tab pretends it is. */
export const HOY = '2026-12-18';

export const entregable = (id: string, extra: Partial<Entregable> = {}): Entregable => ({
  id,
  nombre: `Entregable ${id}`,
  requisito: '',
  fuente: '',
  sobre: 'administrativo',
  responsableId: null,
  vencimiento: null,
  estado: 'pendiente',
  origen: 'manual',
  ...extra,
});
