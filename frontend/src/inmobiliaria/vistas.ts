export const VISTAS = [
  { id: 'cadena', label: 'Cadena' },
  { id: 'pagos', label: 'Estados de pago' },
  { id: 'ventas', label: 'Ventas' },
  { id: 'postventa', label: 'Postventa' },
] as const;
export type Vista = (typeof VISTAS)[number]['id'];

export const isVista = (value: string | null): value is Vista => VISTAS.some((vista) => vista.id === value);

