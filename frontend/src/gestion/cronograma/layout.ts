import { MIN_DIA_PX, type Carril, type Cronograma, type ItemCrono } from './model';

/** Pixel geometry of the drawing. The model only knows columns and sub-rows; this turns them into coordinates. */
export const GEO = {
  /** The widest a day gets when the line is short and the screen is wide. */
  diaMax: 56,
  /** Weeks row plus days row of the header. */
  cabecera: 56,
  fila: 28,
  carrilPad: 6,
  carrilMin: 46,
  carrilMinGrupo: 58,
  marca: 16,
  barra: 18,
  /** Width of the fixed column of lane names. */
  etiquetasLejos: 248,
  etiquetasCerca: 112,
} as const;

/** The day width that fills the space, never narrower than the model assumed and never wider than `diaMax`. */
export function anchoDia(disponible: number, dias: number): number {
  if (disponible <= 0 || dias <= 0) return MIN_DIA_PX;
  return Math.min(GEO.diaMax, Math.max(MIN_DIA_PX, Math.floor(disponible / dias)));
}

export type CarrilGeo = { carril: Carril; y: number; alto: number; /** First lane of its group: it carries the name of the group. */ primero: boolean };

export type Geometria = {
  dia: number;
  ancho: number;
  alto: number;
  carriles: CarrilGeo[];
};

export function geometria(crono: Pick<Cronograma, 'dias' | 'carriles'>, dia: number): Geometria {
  let y = GEO.cabecera;
  const carriles = crono.carriles.map((carril, index): CarrilGeo => {
    const primero = index === 0 || crono.carriles[index - 1].grupo !== carril.grupo;
    // Tall enough for the name of the lane, and for the name of the group when it has one.
    const alto = Math.max(carril.filas * GEO.fila + GEO.carrilPad * 2, primero ? GEO.carrilMinGrupo : GEO.carrilMin);
    const geo = { carril, y, alto, primero };
    y += alto;
    return geo;
  });
  return { dia, ancho: crono.dias * dia, alto: y, carriles };
}

export type Rect = { x: number; y: number; ancho: number; alto: number };

/** The center of a mark and, for a bar, the box between its two ends. `null` for an item without a place. */
export function cajaDe(item: ItemCrono, carril: CarrilGeo, dia: number): (Rect & { cx: number; cy: number }) | null {
  const { pos } = item;
  if (pos === null) return null;
  const cy = carril.y + GEO.carrilPad + pos.fila * GEO.fila + GEO.fila / 2;
  const cx = (pos.col + 0.5) * dia;
  if (item.forma === 'barra') {
    const x = (pos.colDesde + 0.5) * dia - GEO.marca / 2;
    const fin = (pos.colHasta + 0.5) * dia + GEO.marca / 2;
    return { x, y: cy - GEO.barra / 2, ancho: fin - x, alto: GEO.barra, cx, cy };
  }
  return { x: cx - GEO.marca / 2, y: cy - GEO.marca / 2, ancho: GEO.marca, alto: GEO.marca, cx, cy };
}
