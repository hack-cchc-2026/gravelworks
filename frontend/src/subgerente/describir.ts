import { formatDay } from '../gestion/dates';
import type { Accion } from './types';

/** Lo que pasa al aprobar, dicho en una frase, para el botón y para la confirmación. */
export function describirEjecucion(accion: Accion): { boton: string; mensaje: string } {
  const { ejecutar } = accion;
  switch (ejecutar.tipo) {
    case 'mailto':
      return { boton: 'Aprobar y abrir el correo', mensaje: `Voy a abrir tu correo con el borrador${ejecutar.para ? ` para ${ejecutar.para}` : ''}. No se envía nada hasta que lo mandes tú.` };
    case 'copiar':
      return { boton: accion.riesgo === 'alto' ? 'Aprobar y copiar' : 'Copiar el texto', mensaje: 'Voy a copiar el borrador. No se envía nada: lo pegas y lo mandas tú.' };
    case 'agendar':
      return { boton: 'Agendar', mensaje: `Voy a anotar «${ejecutar.titulo}» en tu calendario (.ics) para el ${formatDay(ejecutar.dia)}.` };
    case 'crear-tarea':
      return { boton: 'Crear la tarea', mensaje: `Voy a crear la tarea «${ejecutar.titulo}» en Gestión.` };
    case 'crear-consulta':
      return { boton: 'Registrar la consulta', mensaje: 'Voy a registrar la consulta en Pendientes, sin enviarla.' };
    case 'link':
      return { boton: 'Abrir', mensaje: 'Voy a abrir la pestaña donde se resuelve.' };
  }
}
