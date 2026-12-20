import { alertasBoletas } from '../boleta/alertas';
import { extensionesPendientes, nombreBoleta, vencimientoEfectivo, vigencia } from '../boleta/model';
import { priceOf } from '../cotizaciones/board';
import type { AlertaCondicion } from '../cotizaciones/condiciones/alertas';
import type { CotizacionesState, Invitee, QuoteRequest } from '../cotizaciones/model';
import { estaVencido } from '../entregables/model';
import { ESTADO_ENTREGABLE_LABEL, SOBRE_LABEL } from '../entregables/types';
import type { EntregablesState } from '../entregables/types';
import { addDays, diffDays, formatDay, relativeDay, type Day } from '../gestion/dates';
import { BOLETA_TIPO_LABEL, ESTADO_LABEL, type GestionState, type Persona } from '../gestion/types';
import type { GastosProgress } from '../gastos/model';
import type { NotasProgress } from '../notas/model';
import { paths } from '../app/paths';
import type { AvanceDelEstudio } from '../resumen/avance';
import { plural } from '../lib/format';
import {
  avisoEntregableVencido,
  avisoTareaVencida,
  cartaExtensionBoleta,
  clp,
  consultaAlMandante,
  consultaPorCondicion,
  correoProveedorSinRespuesta,
  planDelEstudio,
  recordatorioDeCotizacion,
} from './borradores';
import { prioridadDe } from './prioridad';
import type { Accion, Borrador, Ejecutar, ProyectoRef } from './types';

/** Todo lo que las fuentes de la app leen de un proyecto. Las fuentes de abajo son funciones puras de esto. */
export type DatosProyecto = {
  proyecto: ProyectoRef;
  gestion: GestionState;
  entregables: EntregablesState | null;
  cotizaciones: CotizacionesState | null;
  /** Las alertas de las condiciones de las cotizaciones, ya sin las que la persona descartó. */
  condiciones: AlertaCondicion[];
  avance: AvanceDelEstudio | null;
  /** Textos de las consultas propias que aún no tienen respuesta. */
  consultasPendientes: string[];
  gastos: GastosProgress | null;
  notas: NotasProgress | null;
  /** Partidas sin precio, según lo último que vio el Resumen. `null` si nunca se abrió. */
  sinPrecio: number | null;
  /** Si ya se anotaron el tipo y la superficie para comparar con obras similares. */
  comparablesListo: boolean;
};

export const FUENTES_PROPIAS = {
  boletas: 'boletas',
  gestion: 'gestion',
  entregables: 'entregables',
  cotizaciones: 'cotizaciones',
  condiciones: 'condiciones-de-cotizacion',
  estudio: 'avance-del-estudio',
  consultas: 'consultas',
  presupuesto: 'presupuesto',
} as const;

type Parcial = Omit<Accion, 'prioridad'>;

const finalizar = (parcial: Parcial, hoy: Day): Accion => ({ ...parcial, prioridad: prioridadDe(parcial, hoy) });

const esCorreo = (texto: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto.trim());

/** Con un correo, abre el correo; sin él, deja el texto listo para copiar. */
function porCorreo(contacto: string, borrador: Borrador): Ejecutar {
  return esCorreo(contacto)
    ? { tipo: 'mailto', para: contacto.trim(), asunto: borrador.asunto ?? '', cuerpo: borrador.cuerpo }
    : { tipo: 'copiar', texto: `${borrador.asunto ? `Asunto: ${borrador.asunto}\n\n` : ''}${borrador.cuerpo}` };
}

const personaDe = (gestion: GestionState, id: string | null): Persona | undefined => gestion.equipo.find((persona) => persona.id === id);

// ── Boletas de garantía ──────────────────────────────────────────────────────────────────────────────────────

export function accionesDeBoletas(datos: DatosProyecto, hoy: Day): Accion[] {
  const { gestion, proyecto } = datos;
  const cierre = gestion.fechas.cierre;
  const out: Accion[] = [];
  for (const alerta of alertasBoletas(gestion.boletas, cierre, hoy)) {
    const boleta = gestion.boletas.find((item) => item.id === alerta.boletaId);
    if (!boleta) continue;
    if (alerta.kind === 'boleta-extension-sin-documento') {
      out.push(
        finalizar(
          {
            id: `boletas:doc:${proyecto.id}:${alerta.id}`,
            area: 'garantias',
            agente: 'analista-de-bases',
            riesgo: 'bajo',
            proyecto,
            titulo: 'Anotar la carta de la extensión aprobada',
            porque: alerta.text,
            ejecutar: { tipo: 'agendar', titulo: `Anotar la carta de extensión de ${nombreBoleta(boleta)}`, dia: addDays(hoy, 1), descripcion: proyecto.nombre },
            ver: paths.gestion(proyecto.id),
            fuente: FUENTES_PROPIAS.boletas,
          },
          hoy,
        ),
      );
      continue;
    }
    const pendientes = extensionesPendientes(boleta);
    const seguimiento = pendientes.length > 0;
    const check = vigencia(boleta, cierre);
    const vence = vencimientoEfectivo(boleta);
    const nuevo = pendientes.find((item) => item.nuevoVencimiento !== null)?.nuevoVencimiento ?? check?.minima ?? null;
    const borrador = cartaExtensionBoleta({
      banco: boleta.banco,
      tipo: BOLETA_TIPO_LABEL[boleta.tipo],
      numero: boleta.numero,
      monto: boleta.monto,
      beneficiario: boleta.beneficiario,
      proyecto: proyecto.nombre,
      vence,
      nuevoVencimiento: nuevo,
      seguimiento,
      solicitadaEl: pendientes[0]?.solicitud ?? null,
      hoy,
    });
    const falla = alerta.kind === 'boleta-vigencia';
    const comision = pendientes.find((item) => item.comision !== null)?.comision ?? null;
    out.push(
      finalizar(
        {
          id: `boletas:${alerta.kind}:${proyecto.id}:${boleta.id}`,
          area: 'garantias',
          agente: 'analista-de-bases',
          riesgo: 'alto',
          proyecto,
          titulo: seguimiento ? `Seguir con el banco la extensión de ${nombreBoleta(boleta)}` : `Pedir al banco la extensión de ${nombreBoleta(boleta)}`,
          porque: `${alerta.text}${boleta.monto !== null ? ` Monto en garantía: ${clp(boleta.monto)}.` : ''}${comision !== null ? ` Comisión de la extensión: ${clp(comision)}.` : ''}`,
          impacto: { ...(boleta.monto !== null ? { monto: boleta.monto } : {}), ...(check && !check.cumple ? { dias: -check.holgura } : {}) },
          vence: falla ? (cierre ?? vence ?? undefined) : (vence ?? undefined),
          bloquea: falla || alerta.tone === 'danger',
          borrador,
          ejecutar: { tipo: 'copiar', texto: `Asunto: ${borrador.asunto}\n\n${borrador.cuerpo}` },
          ver: paths.gestion(proyecto.id),
          fuente: FUENTES_PROPIAS.boletas,
        },
        hoy,
      ),
    );
  }
  return out;
}

// ── Tareas del equipo ────────────────────────────────────────────────────────────────────────────────────────

export function accionesDeGestion(datos: DatosProyecto, hoy: Day): Accion[] {
  const { gestion, proyecto } = datos;
  const out: Accion[] = [];
  for (const tarea of gestion.tareas) {
    if (tarea.estado === 'entregada' || tarea.fecha === null || tarea.fecha >= hoy) continue;
    const persona = personaDe(gestion, tarea.responsableId);
    const borrador = avisoTareaVencida({ persona: persona?.nombre.trim() || null, tarea: tarea.titulo, proyecto: proyecto.nombre, fecha: tarea.fecha, hoy, estado: ESTADO_LABEL[tarea.estado] });
    const atraso = diffDays(tarea.fecha, hoy);
    out.push(
      finalizar(
        {
          id: `gestion:vencida:${proyecto.id}:${tarea.id}`,
          area: 'equipo',
          agente: 'analista-de-bases',
          riesgo: 'alto',
          proyecto,
          titulo: `Avisar a ${persona?.nombre.trim() || tarea.area || 'quien corresponda'} de su tarea vencida`,
          porque: `«${tarea.titulo}» venció el ${formatDay(tarea.fecha)}, hace ${plural(atraso, 'día', 'días')}, y sigue en «${ESTADO_LABEL[tarea.estado]}»${tarea.nota.trim() ? `. ${tarea.nota.trim()}` : ''}.`,
          impacto: { dias: atraso },
          vence: tarea.fecha,
          bloquea: tarea.sobre !== 'Interno',
          borrador,
          ejecutar: porCorreo(persona?.contacto ?? '', borrador),
          ver: paths.gestionTarea(proyecto.id, tarea.id),
          fuente: FUENTES_PROPIAS.gestion,
        },
        hoy,
      ),
    );
  }
  // El cierre de la licitación va solo al calendario: es una fecha que la persona no debería perder.
  const cierre = gestion.fechas.cierre;
  if (cierre !== null && cierre >= hoy && diffDays(hoy, cierre) <= 30) {
    out.push(
      finalizar(
        {
          id: `gestion:cierre:${proyecto.id}`,
          area: 'estudio',
          agente: 'analista-de-bases',
          riesgo: 'bajo',
          proyecto,
          titulo: 'Agendar el cierre de la licitación',
          porque: `El cierre es el ${formatDay(cierre)}, ${relativeDay(hoy, cierre)}. Lo dejé en tu calendario (.ics).`,
          vence: cierre,
          ejecutar: { tipo: 'agendar', titulo: `Cierre de la licitación: ${proyecto.nombre}`, dia: cierre, descripcion: proyecto.nombre },
          ver: paths.gestion(proyecto.id),
          fuente: FUENTES_PROPIAS.gestion,
        },
        hoy,
      ),
    );
  }
  return out;
}

// ── Entregables de las bases ─────────────────────────────────────────────────────────────────────────────────

export function accionesDeEntregables(datos: DatosProyecto, hoy: Day): Accion[] {
  if (!datos.entregables) return [];
  const { gestion, proyecto } = datos;
  const out: Accion[] = [];
  for (const item of datos.entregables.items) {
    if (!estaVencido(item, hoy) || item.vencimiento === null) continue;
    const persona = personaDe(gestion, item.responsableId);
    const sobre = SOBRE_LABEL[item.sobre];
    const borrador = avisoEntregableVencido({ persona: persona?.nombre.trim() || null, entregable: item.nombre, sobre, proyecto: proyecto.nombre, vencimiento: item.vencimiento, hoy });
    out.push(
      finalizar(
        {
          id: `entregables:vencido:${proyecto.id}:${item.id}`,
          area: 'equipo',
          agente: 'analista-documental',
          riesgo: 'alto',
          proyecto,
          titulo: `Pedir «${item.nombre}», que las bases exigen`,
          porque: `Venció el ${formatDay(item.vencimiento)}, hace ${plural(diffDays(item.vencimiento, hoy), 'día', 'días')}; está «${ESTADO_ENTREGABLE_LABEL[item.estado].toLowerCase()}» y es del ${sobre.toLowerCase()}. Responsable: ${persona?.nombre.trim() || 'sin asignar'}.`,
          impacto: { dias: diffDays(item.vencimiento, hoy) },
          vence: item.vencimiento,
          bloquea: true,
          borrador,
          ejecutar: porCorreo(persona?.contacto ?? '', borrador),
          ver: paths.entregables(proyecto.id),
          fuente: FUENTES_PROPIAS.entregables,
        },
        hoy,
      ),
    );
  }
  return out;
}

// ── Cotizaciones ─────────────────────────────────────────────────────────────────────────────────────────────

/** Lo que valdrían los ítems que un invitado no cotizó, al precio más bajo de los demás. `null` si nadie los cotizó. */
function valorDeLoQueFalta(request: QuoteRequest, invitee: Invitee): number | null {
  let total = 0;
  let any = false;
  for (const item of request.items) {
    if (priceOf(invitee, item.id) !== null || item.quantity === null) continue;
    const others = request.invitees.filter((other) => other.id !== invitee.id).map((other) => priceOf(other, item.id)).filter((price): price is number => price !== null);
    if (others.length === 0) continue;
    total += Math.min(...others) * item.quantity;
    any = true;
  }
  return any ? total : null;
}

export function accionesDeCotizaciones(datos: DatosProyecto, hoy: Day): Accion[] {
  if (!datos.cotizaciones) return [];
  const { proyecto } = datos;
  const out: Accion[] = [];
  for (const request of datos.cotizaciones.requests) {
    const sinPrecioDeNadie = request.items.filter((item) => !request.invitees.some((invitee) => priceOf(invitee, item.id) !== null)).length;
    const faltan = (invitee: Invitee) => request.items.filter((item) => priceOf(invitee, item.id) === null);
    for (const invitee of request.invitees) {
      const nombre = invitee.name.trim() || 'Un invitado';
      const sinRespuesta = invitee.status === 'sin-respuesta' || (invitee.status === 'invitado' && request.confirmBy < hoy);
      const confirmoSinPrecios = invitee.status === 'confirmo' && faltan(invitee).length > 0 && diffDays(hoy, request.responseDeadline) <= 3;
      if (!sinRespuesta && !confirmoSinPrecios) continue;
      const monto = valorDeLoQueFalta(request, invitee);
      const dias = diffDays(hoy, request.responseDeadline);
      const plazo = dias < 0 ? `el plazo venció el ${formatDay(request.responseDeadline)}` : `el plazo para responder vence el ${formatDay(request.responseDeadline)} (${relativeDay(hoy, request.responseDeadline)})`;
      const borrador = sinRespuesta
        ? correoProveedorSinRespuesta({ proveedor: nombre, solicitud: request.name, proyecto: proyecto.nombre, items: faltan(invitee).map((item) => item.description), responder: request.responseDeadline, hoy })
        : recordatorioDeCotizacion({ proveedor: nombre, solicitud: request.name, proyecto: proyecto.nombre, faltan: faltan(invitee).length, responder: request.responseDeadline, hoy });
      const cotizaron = request.invitees.filter((other) => other.id !== invitee.id && faltan(other).length < request.items.length).length;
      out.push(
        finalizar(
          {
            id: `cotizaciones:${sinRespuesta ? 'sin-respuesta' : 'sin-precios'}:${proyecto.id}:${request.id}:${invitee.id}`,
            area: 'cotizaciones',
            agente: 'especialista-en-presupuestos',
            riesgo: 'alto',
            proyecto,
            titulo: sinRespuesta ? `Escribir a ${nombre}, que no respondió «${request.name}»` : `Recordar a ${nombre} sus precios de «${request.name}»`,
            porque: `${sinRespuesta ? `${nombre} no respondió` : `${nombre} confirmó pero no mandó precios de ${plural(faltan(invitee).length, 'ítem', 'ítems')}`}; ${plazo}. Ya cotizaron ${plural(cotizaron, 'invitado', 'invitados')}.${monto !== null ? ` Lo que falta suma ${clp(monto)} al mejor precio recibido.` : ''}`,
            impacto: { ...(monto !== null ? { monto } : {}), ...(dias >= 0 ? { dias } : {}) },
            vence: request.responseDeadline,
            bloquea: sinPrecioDeNadie > 0 && dias <= 7,
            borrador,
            ejecutar: porCorreo(invitee.contact, borrador),
            ver: paths.cotizaciones(proyecto.id),
            fuente: FUENTES_PROPIAS.cotizaciones,
          },
          hoy,
        ),
      );
    }
    const abierta = request.invitees.some((invitee) => faltan(invitee).length > 0 && invitee.status !== 'declino');
    if (abierta && request.responseDeadline >= hoy && diffDays(hoy, request.responseDeadline) <= 3) {
      out.push(
        finalizar(
          {
            id: `cotizaciones:agenda:${proyecto.id}:${request.id}`,
            area: 'cotizaciones',
            agente: 'especialista-en-presupuestos',
            riesgo: 'bajo',
            proyecto,
            titulo: `Agendar el plazo de «${request.name}»`,
            porque: `Los invitados responden hasta el ${formatDay(request.responseDeadline)} (${relativeDay(hoy, request.responseDeadline)}). Lo dejé en tu calendario (.ics).`,
            vence: request.responseDeadline,
            ejecutar: { tipo: 'agendar', titulo: `Plazo de cotización: ${request.name}`, dia: request.responseDeadline, descripcion: proyecto.nombre },
            ver: paths.cotizaciones(proyecto.id),
            fuente: FUENTES_PROPIAS.cotizaciones,
          },
          hoy,
        ),
      );
    }
  }
  return out;
}

/** Las condiciones que dicen las cotizaciones y que cambian el precio (validez, tipo de cambio, IVA, exclusiones): una acción por invitado. */
export function accionesDeCondiciones(datos: DatosProyecto, hoy: Day): Accion[] {
  const { proyecto } = datos;
  const grupos = new Map<string, AlertaCondicion[]>();
  for (const alerta of datos.condiciones) {
    const clave = `${alerta.requestId}:${alerta.inviteeId ?? 'general'}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), alerta]);
  }
  const out: Accion[] = [];
  for (const [clave, alertas] of grupos) {
    const primera = alertas[0]!;
    const request = datos.cotizaciones?.requests.find((item) => item.id === primera.requestId);
    if (!request) continue;
    const invitee = request.invitees.find((item) => item.id === primera.inviteeId);
    const nombre = invitee?.name.trim() || '';
    const borrador = consultaPorCondicion({ proveedor: nombre || 'proveedor', solicitud: request.name, proyecto: proyecto.nombre, observaciones: alertas.map((alerta) => alerta.texto) });
    out.push(
      finalizar(
        {
          id: `condiciones:${proyecto.id}:${clave}`,
          area: 'cotizaciones',
          agente: 'especialista-en-presupuestos',
          riesgo: 'alto',
          proyecto,
          titulo: nombre ? `Aclarar con ${nombre} ${plural(alertas.length, 'condición', 'condiciones')} de su cotización` : 'Aclarar condiciones de las cotizaciones',
          porque: `${primera.texto}${alertas.length > 1 ? ` Y ${plural(alertas.length - 1, 'punto más', 'puntos más')} en la misma cotización.` : ''}`,
          bloquea: alertas.some((alerta) => alerta.tone === 'danger'),
          borrador,
          ejecutar: porCorreo(invitee?.contact ?? '', borrador),
          ver: paths.cotizaciones(proyecto.id),
          fuente: FUENTES_PROPIAS.condiciones,
        },
        hoy,
      ),
    );
  }
  return out;
}

// ── Avance del estudio, consultas, precios, gastos y notas ───────────────────────────────────────────────────

export function accionesDelEstudio(datos: DatosProyecto, hoy: Day): Accion[] {
  const { proyecto, gestion, avance } = datos;
  const out: Accion[] = [];
  const cierre = gestion.fechas.cierre;

  if (avance && cierre !== null) {
    const dias = diffDays(hoy, cierre);
    const total = avance.total;
    const atrasados = avance.porFrente.filter((frente) => frente.estado === 'sin-iniciar' || (frente.percent !== null && frente.percent < 50));
    if (dias <= 21 && dias >= -7 && (total === null || total < 70) && atrasados.length > 0) {
      const frentes = atrasados.slice(0, 5).map((frente) => `${frente.label}: ${frente.estado === 'sin-iniciar' ? 'sin iniciar' : `${frente.percent} %`}`);
      const bloqueadas = gestion.tareas.filter((tarea) => tarea.estado === 'bloqueada');
      const borrador = planDelEstudio({ proyecto: proyecto.nombre, cierre, hoy, porcentaje: total, frentes });
      out.push(
        finalizar(
          {
            id: `estudio:avance:${proyecto.id}`,
            area: 'estudio',
            agente: 'analista-de-bases',
            riesgo: 'bajo',
            proyecto,
            titulo: dias < 0
              ? `El cierre fue ${relativeDay(hoy, cierre)} y el estudio quedó en ${total === null ? 'su primera etapa' : `${total} %`}`
              : `El cierre es ${relativeDay(hoy, cierre)} y el estudio va en ${total === null ? 'su primera etapa' : `${total} %`}`,
            porque: `${frentes.slice(0, 3).join('; ')}.${bloqueadas.length > 0 ? ` ${plural(bloqueadas.length, 'tarea bloqueada', 'tareas bloqueadas')}: ${bloqueadas.map((tarea) => tarea.titulo).slice(0, 2).join(', ')}.` : ''}`,
            impacto: { dias },
            vence: cierre,
            bloquea: dias <= 14,
            borrador,
            ejecutar: { tipo: 'copiar', texto: borrador.cuerpo },
            ver: paths.resumen(proyecto.id),
            fuente: FUENTES_PROPIAS.estudio,
          },
          hoy,
        ),
      );
    }
  }

  if (datos.consultasPendientes.length > 0) {
    const plazo = gestion.fechas.consultas;
    const borrador = consultaAlMandante({ proyecto: proyecto.nombre, mandante: null, preguntas: datos.consultasPendientes, hastaCuando: plazo, hoy });
    out.push(
      finalizar(
        {
          id: `consultas:${proyecto.id}`,
          area: 'estudio',
          agente: 'gestor-de-consultas',
          riesgo: 'alto',
          proyecto,
          titulo: `Enviar al mandante ${plural(datos.consultasPendientes.length, 'consulta', 'consultas')} sin respuesta`,
          porque: `${plural(datos.consultasPendientes.length, 'consulta registrada sigue', 'consultas registradas siguen')} sin respuesta${plazo !== null ? `; el plazo de consultas ${plazo < hoy ? 'venció' : 'vence'} el ${formatDay(plazo)}` : ''}.`,
          vence: plazo ?? undefined,
          bloquea: true,
          borrador,
          ejecutar: { tipo: 'mailto', asunto: borrador.asunto ?? '', cuerpo: borrador.cuerpo },
          ver: paths.pendientes(proyecto.id),
          fuente: FUENTES_PROPIAS.consultas,
        },
        hoy,
      ),
    );
  }

  if (datos.sinPrecio !== null && datos.sinPrecio > 0) {
    out.push(
      finalizar(
        {
          id: `presupuesto:sin-precio:${proyecto.id}`,
          area: 'costos',
          agente: 'especialista-en-itemizados',
          riesgo: 'bajo',
          proyecto,
          titulo: `Ponerle precio a ${plural(datos.sinPrecio, 'fila', 'filas')} del itemizado`,
          porque: `${plural(datos.sinPrecio, 'fila del itemizado no tiene', 'filas del itemizado no tienen')} precio unitario y no suman al costo directo de la oferta.`,
          vence: cierre ?? undefined,
          bloquea: true,
          ejecutar: { tipo: 'link', to: paths.itemizado(proyecto.id) },
          ver: paths.itemizado(proyecto.id),
          fuente: FUENTES_PROPIAS.presupuesto,
        },
        hoy,
      ),
    );
    if (!datos.comparablesListo) {
      out.push(
        finalizar(
          {
            id: `presupuesto:comparar:${proyecto.id}`,
            area: 'costos',
            agente: 'especialista-en-presupuestos',
            riesgo: 'bajo',
            proyecto,
            titulo: 'Comparar con obras similares',
            porque: `Con el tipo y la superficie del proyecto puedes sacar precios de referencia para las ${plural(datos.sinPrecio, 'fila', 'filas')} sin precio.`,
            ejecutar: { tipo: 'link', to: paths.presupuesto(proyecto.id) },
            ver: paths.presupuesto(proyecto.id),
            fuente: FUENTES_PROPIAS.presupuesto,
          },
          hoy,
        ),
      );
    }
  }

  const gastos = datos.gastos;
  if (gastos && gastos.count > 0 && gastos.priced < gastos.count) {
    out.push(
      finalizar(
        {
          id: `presupuesto:gastos:${proyecto.id}`,
          area: 'costos',
          agente: 'especialista-en-presupuestos',
          riesgo: 'bajo',
          proyecto,
          titulo: 'Completar los gastos generales',
          porque: `${gastos.priced} de ${gastos.count} filas tienen precio${gastos.examples > 0 ? `; ${plural(gastos.examples, 'es de ejemplo', 'son de ejemplo')}` : ''}.`,
          vence: cierre ?? undefined,
          ejecutar: { tipo: 'link', to: paths.gastos(proyecto.id) },
          ver: paths.gastos(proyecto.id),
          fuente: FUENTES_PROPIAS.presupuesto,
        },
        hoy,
      ),
    );
  }
  const notas = datos.notas;
  if (notas && notas.total > 0 && notas.complete < notas.total) {
    out.push(
      finalizar(
        {
          id: `presupuesto:notas:${proyecto.id}`,
          area: 'estudio',
          agente: 'especialista-en-presupuestos',
          riesgo: 'bajo',
          proyecto,
          titulo: 'Completar las notas del presupuesto',
          porque: `${notas.complete} de ${notas.total} notas de la plantilla están completas.`,
          vence: cierre ?? undefined,
          ejecutar: { tipo: 'link', to: paths.notas(proyecto.id) },
          ver: paths.notas(proyecto.id),
          fuente: FUENTES_PROPIAS.presupuesto,
        },
        hoy,
      ),
    );
  }
  return out;
}

/** Todas las fuentes propias de la app sobre los datos de un proyecto. */
export function accionesDeProyecto(datos: DatosProyecto, hoy: Day): Accion[] {
  return [
    ...accionesDeBoletas(datos, hoy),
    ...accionesDeGestion(datos, hoy),
    ...accionesDeEntregables(datos, hoy),
    ...accionesDeCotizaciones(datos, hoy),
    ...accionesDeCondiciones(datos, hoy),
    ...accionesDelEstudio(datos, hoy),
  ];
}
