import { useEffect } from 'react';
import { autoEjecutar, dependenciasReales } from './ejecutar';
import { getAlmacenSubgerente } from './estado';
import { useSubgerente } from './useSubgerente';

/**
 * Al abrir la app, lo de bajo riesgo que se puede hacer dentro de ella se hace solo. Cada acción se hace una vez, por su
 * id, aunque este efecto corra dos veces. Devuelve cuántas prioridades 1 siguen sin verse.
 */
export function useAutonomia(): { urgentesNuevas: number } {
  const { acciones, hoy, portada, cargando } = useSubgerente();
  useEffect(() => {
    if (cargando || acciones.length === 0) return;
    autoEjecutar(acciones, getAlmacenSubgerente(), dependenciasReales, hoy);
  }, [acciones, hoy, cargando]);
  return { urgentesNuevas: portada.nuevasUrgentes.length };
}
