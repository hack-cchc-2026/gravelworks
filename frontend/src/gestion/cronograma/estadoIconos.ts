import { Check, CheckCheck, CircleDot, Clock, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { EstadoCrono } from './model';

/** Each state has its own icon, so color is never the only way to tell them apart. */
export const ESTADO_ICONO: Record<EstadoCrono, LucideIcon> = {
  vencido: TriangleAlert,
  'por-vencer': Clock,
  'en-curso': CircleDot,
  listo: Check,
  entregado: CheckCheck,
};
