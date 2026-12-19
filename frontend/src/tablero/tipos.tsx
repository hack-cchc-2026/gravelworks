import { Flag, FileCheck2, ListChecks, Milestone, ReceiptText, type LucideIcon } from 'lucide-react';
import type { EventKind } from './types';

/** How each kind of date looks: a name, an icon and a class. The color is never the only thing that tells them apart. */
export const KIND_META: Record<EventKind, { label: string; icon: LucideIcon }> = {
  cierre: { label: 'Cierre', icon: Flag },
  hito: { label: 'Fecha clave', icon: Milestone },
  entregable: { label: 'Entregable', icon: FileCheck2 },
  cotizacion: { label: 'Cotización', icon: ReceiptText },
  tarea: { label: 'Tarea', icon: ListChecks },
};

/** The order of the legend. */
export const KIND_ORDER: readonly EventKind[] = ['cierre', 'hito', 'entregable', 'cotizacion', 'tarea'];
