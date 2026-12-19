import type { GastoGroup, GastoRow, GastosState } from './model';

/** Changes one row. Touching a row makes it the person's own: it stops being an example. */
export function patchRow(state: GastosState, id: string, patch: Partial<Omit<GastoRow, 'id' | 'example'>>): GastosState {
  if (!state.rows.some((row) => row.id === id)) return state;
  return { ...state, rows: state.rows.map((row) => (row.id === id ? { ...row, ...patch, example: false } : row)) };
}

/** A new row at the end of its group, without a price: a missing price is not zero. */
export function addRow(state: GastosState, group: GastoGroup, id: string, months: number): GastosState {
  const row: GastoRow = { id, group, name: '', quantity: 1, unit: 'mes', months, price: null, example: false };
  return { ...state, rows: [...state.rows, row] };
}

export function removeRow(state: GastosState, id: string): GastosState {
  return { ...state, rows: state.rows.filter((row) => row.id !== id) };
}

/** Loads the template after the rows there are, or in place of them. */
export function loadTemplate(state: GastosState, template: readonly GastoRow[], mode: 'append' | 'replace'): GastosState {
  return { ...state, rows: mode === 'replace' ? [...template] : [...state.rows, ...template] };
}

export function setUseDetail(state: GastosState, useDetail: boolean): GastosState {
  return state.useDetail === useDetail ? state : { ...state, useDetail };
}
