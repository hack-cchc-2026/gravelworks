import { diffDays, formatDay, relativeDay, type Day } from '../gestion/dates';
import type { Borrador } from './types';

// Plantillas con los datos reales del proyecto. No hay modelo de lenguaje: cada texto se arma con lo que el módulo guardó,
// y la persona lo edita antes de aprobar. Nada se envía desde aquí.

const clpFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });

/** «$4.200.000». */
export const clp = (value: number): string => `$${clpFormat.format(Math.round(value))}`;

const dias = (count: number): string => `${count} ${count === 1 ? 'día' : 'días'}`;
const lista = (lines: readonly string[]): string => lines.map((line) => `- ${line}`).join('\n');
const saludo = (nombre: string | null): string => (nombre ? `Hola ${nombre},` : 'Hola,');

/** Un correo a la persona del equipo con su tarea vencida. */
export function avisoTareaVencida(input: { persona: string | null; tarea: string; proyecto: string; fecha: Day; hoy: Day; estado: string }): Borrador {
  const atraso = Math.max(0, diffDays(input.fecha, input.hoy));
  return {
    tipo: 'correo',
    asunto: `Tarea vencida: ${input.tarea} (${input.proyecto})`,
    cuerpo: [
      saludo(input.persona),
      '',
      `La tarea «${input.tarea}» de la licitación «${input.proyecto}» venció el ${formatDay(input.fecha)}, hace ${dias(atraso)}, y sigue en estado «${input.estado}».`,
      '',
      'Por favor confírmame cuándo la puedes entregar y, si te falta algo para cerrarla, dime qué es y lo resolvemos hoy.',
      '',
      'Gracias.',
    ].join('\n'),
  };
}

export function avisoEntregableVencido(input: { persona: string | null; entregable: string; sobre: string; proyecto: string; vencimiento: Day; hoy: Day }): Borrador {
  return {
    tipo: 'correo',
    asunto: `Entregable vencido: ${input.entregable} (${input.proyecto})`,
    cuerpo: [
      saludo(input.persona),
      '',
      `El entregable «${input.entregable}», del sobre ${input.sobre.toLowerCase()} de «${input.proyecto}», venció el ${formatDay(input.vencimiento)} (${relativeDay(input.hoy, input.vencimiento)}) y las bases lo exigen para presentar la oferta.`,
      '',
      'Necesito el documento o, si hay un impedimento, saber cuál es y para cuándo lo tendremos.',
      '',
      'Gracias.',
    ].join('\n'),
  };
}

export function desbloqueoDeTarea(input: { persona: string | null; tarea: string; proyecto: string; nota: string; fecha: Day | null; hoy: Day }): Borrador {
  return {
    tipo: 'correo',
    asunto: `Tarea bloqueada: ${input.tarea} (${input.proyecto})`,
    cuerpo: [
      saludo(input.persona),
      '',
      `La tarea «${input.tarea}» de «${input.proyecto}» figura bloqueada${input.nota.trim() === '' ? '' : `: ${input.nota.trim()}`}`.replace(/([^.:])$/, '$1.'),
      input.fecha === null ? '' : `Su fecha límite es el ${formatDay(input.fecha)} (${relativeDay(input.hoy, input.fecha)}).`,
      '',
      '¿Qué necesitas para desbloquearla y quién te lo puede dar?',
      '',
      'Gracias.',
    ]
      .filter((line, index, all) => !(line === '' && all[index - 1] === ''))
      .join('\n'),
  };
}

/** Al proveedor que no respondió, con el plazo. */
export function correoProveedorSinRespuesta(input: { proveedor: string; solicitud: string; proyecto: string; items: readonly string[]; responder: Day; hoy: Day }): Borrador {
  return {
    tipo: 'solicitud-cotizacion',
    asunto: `Recordatorio: cotización «${input.solicitud}» (${input.proyecto})`,
    cuerpo: [
      `Estimados de ${input.proveedor}:`,
      '',
      `Les escribimos nuevamente por la solicitud de cotización «${input.solicitud}», para la licitación «${input.proyecto}». Hasta hoy no hemos recibido su respuesta.`,
      '',
      'Necesitamos sus precios para:',
      lista(input.items.slice(0, 6)),
      input.items.length > 6 ? `y ${input.items.length - 6} ítems más del detalle adjunto.` : '',
      '',
      `El plazo para responder es el ${formatDay(input.responder)} (${relativeDay(input.hoy, input.responder)}). Si no van a cotizar, les agradecemos avisarnos para buscar otra alternativa.`,
      '',
      'Quedamos atentos.',
      'Saludos cordiales.',
    ]
      .filter((line, index, all) => !(line === '' && all[index - 1] === ''))
      .join('\n'),
  };
}

export function recordatorioDeCotizacion(input: { proveedor: string; solicitud: string; proyecto: string; faltan: number; responder: Day; hoy: Day }): Borrador {
  return {
    tipo: 'solicitud-cotizacion',
    asunto: `Plazo de cotización «${input.solicitud}» (${input.proyecto})`,
    cuerpo: [
      `Estimados de ${input.proveedor}:`,
      '',
      `Gracias por confirmar su participación en «${input.solicitud}», para la licitación «${input.proyecto}». Aún nos faltan sus precios de ${input.faltan} ${input.faltan === 1 ? 'ítem' : 'ítems'}.`,
      '',
      `El plazo para enviarlos vence el ${formatDay(input.responder)} (${relativeDay(input.hoy, input.responder)}). ¿Nos confirman que llegan a tiempo?`,
      '',
      'Saludos cordiales.',
    ].join('\n'),
  };
}

/** Al proveedor, por algo que dicen sus condiciones y que cambia el precio. */
export function consultaPorCondicion(input: { proveedor: string; solicitud: string; proyecto: string; observaciones: readonly string[] }): Borrador {
  return {
    tipo: 'consulta',
    asunto: `Consulta sobre las condiciones de su cotización (${input.proyecto})`,
    cuerpo: [
      `Estimados de ${input.proveedor}:`,
      '',
      `Revisando su cotización «${input.solicitud}», para la licitación «${input.proyecto}», encontramos ${input.observaciones.length === 1 ? `lo siguiente: ${input.observaciones[0]}` : `${input.observaciones.length} puntos por aclarar:`}`,
      ...(input.observaciones.length === 1 ? [] : [lista(input.observaciones)]),
      '',
      'Les pedimos aclararlo por escrito para poder comparar su oferta con las demás en igualdad de condiciones.',
      '',
      'Saludos cordiales.',
    ].join('\n'),
  };
}

/** La carta al banco para extender (o seguir la extensión de) la boleta. */
export function cartaExtensionBoleta(input: {
  banco: string;
  tipo: string;
  numero: string;
  monto: number | null;
  beneficiario: string;
  proyecto: string;
  vence: Day | null;
  nuevoVencimiento: Day | null;
  seguimiento: boolean;
  solicitadaEl: Day | null;
  hoy: Day;
}): Borrador {
  const boleta = `${input.tipo.toLowerCase()}${input.numero.trim() === '' ? '' : ` N° ${input.numero.trim()}`}`;
  const datos = [
    `Boleta: ${boleta}`,
    input.monto === null ? '' : `Monto: ${clp(input.monto)}`,
    input.beneficiario.trim() === '' ? '' : `Beneficiario: ${input.beneficiario.trim()}`,
    input.vence === null ? '' : `Vencimiento actual: ${formatDay(input.vence)}`,
    input.nuevoVencimiento === null ? '' : `Nuevo vencimiento solicitado: ${formatDay(input.nuevoVencimiento)}`,
  ].filter((line) => line !== '');
  const apertura = input.seguimiento
    ? `Les escribimos por la solicitud de extensión que hicimos${input.solicitadaEl ? ` el ${formatDay(input.solicitadaEl)} (${relativeDay(input.hoy, input.solicitadaEl)})` : ''} sobre la boleta de garantía de la licitación «${input.proyecto}», que a esta fecha no tiene respuesta.`
    : `Les solicitamos extender la vigencia de la boleta de garantía de la licitación «${input.proyecto}».`;
  return {
    tipo: 'extension-boleta',
    asunto: `Extensión de boleta de garantía${input.numero.trim() === '' ? '' : ` N° ${input.numero.trim()}`}`,
    cuerpo: [
      `Estimados de ${input.banco.trim() === '' ? 'la sucursal' : input.banco.trim()}:`,
      '',
      apertura,
      '',
      lista(datos),
      '',
      'La extensión es necesaria para cumplir la vigencia mínima que exigen las bases. Les agradecemos confirmar el plazo y la comisión, y enviarnos el documento una vez emitido.',
      '',
      'Saludos cordiales.',
    ].join('\n'),
  };
}

/** La pregunta formal al mandante. */
export function consultaAlMandante(input: { proyecto: string; mandante: string | null; preguntas: readonly string[]; hastaCuando: Day | null; hoy: Day }): Borrador {
  return {
    tipo: 'consulta',
    asunto: `Consultas sobre las bases de «${input.proyecto}»`,
    cuerpo: [
      `Estimados${input.mandante ? ` de ${input.mandante}` : ''}:`,
      '',
      `En el marco de la licitación «${input.proyecto}», solicitamos aclarar por escrito los siguientes puntos:`,
      '',
      ...input.preguntas.map((pregunta, index) => `${index + 1}. ${pregunta}`),
      '',
      input.hastaCuando === null
        ? 'Agradecemos su respuesta a la brevedad, para incorporarla a nuestra oferta.'
        : `Agradecemos su respuesta antes del ${formatDay(input.hastaCuando)} (${relativeDay(input.hoy, input.hastaCuando)}), para incorporarla a nuestra oferta dentro del plazo.`,
      '',
      'Saludos cordiales.',
    ].join('\n'),
  };
}

/** Un texto para la persona que lleva el estudio: qué frentes van más atrasados. */
export function planDelEstudio(input: { proyecto: string; cierre: Day; hoy: Day; porcentaje: number | null; frentes: readonly string[] }): Borrador {
  return {
    tipo: 'tarea',
    cuerpo: [
      `Plan para «${input.proyecto}»: el cierre es el ${formatDay(input.cierre)} (${relativeDay(input.hoy, input.cierre)}) y el estudio va en ${input.porcentaje === null ? 'su primera etapa' : `${input.porcentaje} %`}.`,
      '',
      'Frentes por cerrar:',
      lista(input.frentes),
    ].join('\n'),
  };
}
