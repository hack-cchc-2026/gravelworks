import { useQueryClient } from '@tanstack/react-query';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { formatDecimal, metersToInches, parseDecimal } from '../conditions/dimensions';
import { updateItem } from '../cotizaciones/model';
import { useCotizaciones } from '../cotizaciones/store';
import { useMateriales } from '../materiales/store';
import { parsePercent } from '../presupuesto/summary';
import { usePresupuestoSettings } from '../presupuesto/stores';
import type { Supuesto } from './types';

export type CampoDato = { label: string; placeholder: string; /** Where the value goes. */ destino: string };

/** The field «Ya lo sé» asks for, and where the answer is saved. A note stays in the review when the app has no field for it. */
export function campoDe(supuesto: Supuesto): CampoDato {
  const { dato } = supuesto;
  switch (dato.kind) {
    case 'porcentaje':
      return { label: dato.campo === 'gg' ? 'Gastos generales (%)' : 'Utilidades (%)', placeholder: 'Por ejemplo: 12', destino: 'Se guarda en Presupuesto.' };
    case 'altura':
      return { label: 'Altura (m)', placeholder: 'Por ejemplo: 2,5', destino: 'Se guarda en la partida.' };
    case 'cotizacion':
      return { label: 'Especificación', placeholder: 'Marca, formato y calidad', destino: 'Se guarda en la solicitud de cotización.' };
    case 'material':
      return { label: 'Grado o clase', placeholder: 'Por ejemplo: G25', destino: 'Se guarda en la lista de materiales.' };
    case 'nota':
      return { label: 'Lo que sabes', placeholder: 'Escribe la respuesta', destino: 'La aplicación no tiene un campo para este dato: queda anotado en la revisión.' };
  }
}

export type Guardado = { ok: true } | { ok: false; error: string };

/** Writes what the person typed where the assumption lives: the percentages, a partida, a quote item or a material. */
export function useEscritor(projectId: string): (supuesto: Supuesto, texto: string) => Promise<Guardado> {
  const api = useApi();
  const queryClient = useQueryClient();
  const { update: updateSettings } = usePresupuestoSettings(projectId);
  const cotizaciones = useCotizaciones(projectId);
  const materiales = useMateriales(projectId);

  return async (supuesto, texto) => {
    const clean = texto.trim();
    if (clean === '') return { ok: false, error: 'Escribe el dato antes de guardar.' };
    const { dato } = supuesto;
    switch (dato.kind) {
      case 'porcentaje': {
        const parsed = parsePercent(clean);
        if (!parsed.ok) return { ok: false, error: 'Escribe un porcentaje entre 0 y 100.' };
        updateSettings({ [dato.campo]: parsed.value });
        return { ok: true };
      }
      case 'altura': {
        const metros = parseDecimal(clean);
        if (metros === null || Number.isNaN(metros) || metros <= 0) return { ok: false, error: 'Escribe la altura en metros, por ejemplo 2,5.' };
        try {
          await api.updateCondition(dato.conditionId, { height_in: metersToInches(metros) });
          await Promise.all([queryClient.invalidateQueries({ queryKey: queryKeys.conditions(projectId) }), queryClient.invalidateQueries({ queryKey: queryKeys.quantities(projectId) })]);
          return { ok: true };
        } catch {
          return { ok: false, error: `No se pudo guardar la altura de ${formatDecimal(metros)} m. Intenta de nuevo.` };
        }
      }
      case 'cotizacion':
        cotizaciones.update((state) => updateItem(state, dato.requestId, dato.itemId, { spec: clean }));
        return { ok: true };
      case 'material':
        materiales.update(dato.itemId, { grade: clean });
        return { ok: true };
      case 'nota':
        return { ok: true };
    }
  };
}
