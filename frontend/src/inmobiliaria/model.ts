import { buildFlujo } from '../flujo/model';
import { addDays, diffDays, formatDay, type Day } from '../gestion/dates';
import { formatMoney } from '../itemizado/money';
import { ETAPAS, type Cadena, type EstadoPago, type EtapaId, type Hito, type Unidad } from './types';

/** Pure functions of the value chain of the mandante. Money is in whole pesos; the sales are in UF and convert with `valorUf`. */

const round = (value: number) => Math.round(value);
const pesos = (value: number) => formatMoney(round(value), 'CLP');
const sum = <T,>(items: readonly T[], pick: (item: T) => number) => items.reduce((acc, item) => acc + pick(item), 0);

// ---------------------------------------------------------------- dates

/** The day `count` months after `day`; the 31st of a short month falls on its last day. */
export function addMonths(day: Day, count: number): Day {
  const [year, month, date] = day.split('-').map(Number);
  const total = year * 12 + (month - 1) + count;
  const y = Math.floor(total / 12);
  const m = total % 12;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(y, 4)}-${pad(m + 1)}-${pad(Math.min(date, last))}`;
}

/** The day `count` years after `day` (29 February falls on 28 in a year that is not leap). */
export const addYears = (day: Day, count: number): Day => addMonths(day, count * 12);

/** "aaaa-mm" of a day. */
export const monthOf = (day: Day): string => day.slice(0, 7);

/** The month `count` months after "aaaa-mm". */
export const shiftMonth = (month: string, count: number): string => addMonths(`${month}-01`, count).slice(0, 7);

const MONTH_NAMES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "dic 2026". */
export function monthLabel(month: string): string {
  const [year, number] = month.split('-').map(Number);
  return `${MONTH_NAMES[number - 1] ?? ''} ${year}`;
}

// ---------------------------------------------------------------- hitos

export type HitoVista = 'cumplido' | 'atrasado' | 'en-curso' | 'pendiente';

export type HitoLectura = { vista: HitoVista; atrasoDias: number };

/** How a milestone reads today. A milestone met late keeps its days of delay; an open one past its plan is «atrasado». */
export function leerHito(hito: Hito, today: Day): HitoLectura {
  if (hito.estado === 'cumplido') {
    const atraso = hito.plan && hito.real ? Math.max(0, diffDays(hito.plan, hito.real)) : 0;
    return { vista: 'cumplido', atrasoDias: atraso };
  }
  const atraso = hito.plan ? Math.max(0, diffDays(hito.plan, today)) : 0;
  if (atraso > 0) return { vista: 'atrasado', atrasoDias: atraso };
  return { vista: hito.estado === 'en-curso' ? 'en-curso' : 'pendiente', atrasoDias: 0 };
}

export type Avance = { hechos: number; total: number; porcentaje: number };

const avanceDe = (hitos: readonly Hito[]): Avance => {
  const hechos = hitos.filter((hito) => hito.estado === 'cumplido').length;
  return { hechos, total: hitos.length, porcentaje: hitos.length === 0 ? 0 : round((hechos / hitos.length) * 100) };
};

/** The progress of the chain: milestones met over all of them, each one weighing the same. */
export const avanceCadena = (cadena: Pick<Cadena, 'hitos'>): Avance => avanceDe(cadena.hitos);

export const hitosDe = (cadena: Pick<Cadena, 'hitos'>, etapa: EtapaId): Hito[] => cadena.hitos.filter((hito) => hito.etapa === etapa);

export const avanceEtapa = (cadena: Pick<Cadena, 'hitos'>, etapa: EtapaId): Avance => avanceDe(hitosDe(cadena, etapa));

export type EtapaVista = 'cumplida' | 'atrasada' | 'en-curso' | 'pendiente';

/** A stage is met when all its milestones are; late when one is; under way when it has progress or one under way. */
export function leerEtapa(cadena: Pick<Cadena, 'hitos'>, etapa: EtapaId, today: Day): EtapaVista {
  const hitos = hitosDe(cadena, etapa);
  if (hitos.length > 0 && hitos.every((hito) => hito.estado === 'cumplido')) return 'cumplida';
  const lecturas = hitos.map((hito) => leerHito(hito, today).vista);
  if (lecturas.includes('atrasado')) return 'atrasada';
  if (lecturas.includes('cumplido') || lecturas.includes('en-curso')) return 'en-curso';
  return 'pendiente';
}

// ---------------------------------------------------------------- contract and estados de pago

/** The contract of today: the award plus the órdenes de cambio and the aumentos de obra already approved. */
export function contratoVigente(cadena: Pick<Cadena, 'adjudicacion' | 'ordenes'>): number {
  return cadena.adjudicacion.monto + sum(cadena.ordenes.filter((orden) => orden.estado === 'aprobada'), (orden) => orden.monto);
}

export const ordenesPendientes = (cadena: Pick<Cadena, 'ordenes'>) => cadena.ordenes.filter((orden) => orden.estado === 'pendiente');

export type PagoLinea = {
  pago: EstadoPago;
  /** Part of the advance given back in this estado. */
  devolucionAnticipo: number;
  retencion: number;
  /** What the mandante pays: gross minus the advance given back and the retention. */
  neto: number;
  /** Gross of this and the earlier estados. */
  brutoAcumulado: number;
};

export type PagosResumen = {
  lineas: PagoLinea[];
  bruto: number;
  retenido: number;
  anticipoDevuelto: number;
  neto: number;
  /** Net already paid out (state «pagado»). */
  pagado: number;
  anticipo: number;
  /** The retention cap in pesos. */
  topeRetencion: number;
};

/** The estados de pago of the contract, in order of number. A draft is not counted: it is not owed yet. */
export function resumirPagos(cadena: Pick<Cadena, 'adjudicacion' | 'ordenes' | 'pagos' | 'supuestos'>): PagosResumen {
  const { supuestos } = cadena;
  const contrato = contratoVigente(cadena);
  const anticipo = round((cadena.adjudicacion.monto * supuestos.anticipoPct) / 100);
  const tope = round((contrato * supuestos.retencionTopePct) / 100);
  const ordered = [...cadena.pagos].filter((pago) => pago.estado !== 'borrador').sort((a, b) => a.numero - b.numero);
  let acumulado = 0;
  let retenido = 0;
  let devuelto = 0;
  const lineas = ordered.map((pago) => {
    acumulado += pago.bruto;
    const retencion = Math.max(0, Math.min(round((pago.bruto * supuestos.retencionPct) / 100), tope - retenido));
    const devolucion = contrato > 0 ? Math.min(round((anticipo * pago.bruto) / contrato), anticipo - devuelto) : 0;
    retenido += retencion;
    devuelto += devolucion;
    return { pago, devolucionAnticipo: devolucion, retencion, neto: pago.bruto - devolucion - retencion, brutoAcumulado: acumulado };
  });
  return {
    lineas,
    bruto: acumulado,
    retenido,
    anticipoDevuelto: devuelto,
    neto: sum(lineas, (linea) => linea.neto),
    pagado: sum(lineas.filter((linea) => linea.pago.estado === 'pagado'), (linea) => linea.neto),
    anticipo,
    topeRetencion: tope,
  };
}

/** Financial progress: what was certified over the contract of today, 0 to 100. */
export function avanceFinanciero(cadena: Pick<Cadena, 'adjudicacion' | 'ordenes' | 'pagos' | 'supuestos'>): number {
  const contrato = contratoVigente(cadena);
  return contrato > 0 ? Math.min(100, (resumirPagos(cadena).bruto / contrato) * 100) : 0;
}

/** Physical progress: the last one reported in an estado de pago that is not a draft. 0 before the first estado. */
export function avanceFisico(cadena: Pick<Cadena, 'pagos'>): number {
  const last = [...cadena.pagos].filter((pago) => pago.estado !== 'borrador').sort((a, b) => b.numero - a.numero)[0];
  return last ? last.avanceFisico : 0;
}

// ---------------------------------------------------------------- term

/** The day the work starts: the entrega de terreno when it exists (real, then plan), otherwise the day of the award. */
export function inicioObra(cadena: Pick<Cadena, 'adjudicacion' | 'hitos'>): Day {
  const terreno = cadena.hitos.find((hito) => hito.etapa === 'inicio' && /terreno/i.test(hito.titulo));
  return terreno?.real ?? terreno?.plan ?? cadena.adjudicacion.fecha;
}

/** The contractual end: the start plus the term of the contract plus the days that approved órdenes add. */
export function finContractual(cadena: Pick<Cadena, 'adjudicacion' | 'hitos' | 'ordenes'>): Day {
  const extra = sum(cadena.ordenes.filter((orden) => orden.estado === 'aprobada'), (orden) => orden.plazoDias);
  return addDays(addMonths(inicioObra(cadena), cadena.adjudicacion.plazoMeses), extra);
}

/** Days of delay of the chain: the worst milestone, met late or still open past its plan. 0 when none is late. */
export function atrasoMaximo(cadena: Pick<Cadena, 'hitos'>, today: Day): number {
  return Math.max(0, ...cadena.hitos.map((hito) => leerHito(hito, today).atrasoDias));
}

// ---------------------------------------------------------------- cost

export type DesviacionCosto = {
  presupuestado: number;
  proyectado: number;
  /** Positive when it costs more than budgeted. */
  diferencia: number;
  /** Over the budget, in %. `null` while nothing is budgeted. */
  porcentaje: number | null;
};

/**
 * Cost against budget. Construction is projected to the contract of today minus the multas; a stage that is met is
 * what it really cost; any other is the larger of its budget and what has been spent so far.
 */
export function desviacionCosto(cadena: Cadena): DesviacionCosto {
  let presupuestado = 0;
  let proyectado = 0;
  for (const etapa of ETAPAS) {
    const costo = cadena.costos[etapa];
    const budget = costo.presupuestado ?? 0;
    presupuestado += budget;
    if (etapa === 'construccion') proyectado += contratoVigente(cadena) - sum(cadena.multas, (multa) => multa.monto);
    else {
      const hitos = hitosDe(cadena, etapa);
      const cumplida = hitos.length > 0 && hitos.every((hito) => hito.estado === 'cumplido');
      proyectado += cumplida ? costo.real : Math.max(budget, costo.real);
    }
  }
  const diferencia = proyectado - presupuestado;
  return { presupuestado, proyectado, diferencia, porcentaje: presupuestado > 0 ? (diferencia / presupuestado) * 100 : null };
}

/** The cost of each stage with what was really spent: in construction, the gross certified so far. */
export function costoReal(cadena: Cadena, etapa: EtapaId): number {
  return etapa === 'construccion' ? resumirPagos(cadena).bruto : cadena.costos[etapa].real;
}

// ---------------------------------------------------------------- sales

export const precioPesos = (unidad: Pick<Unidad, 'precioUf'>, valorUf: number) => round(unidad.precioUf * valorUf);

export type VentasResumen = {
  unidades: number;
  promesadas: number;
  escrituradas: number;
  entregadas: number;
  /** Units with a promesa or beyond, over all of them, 0 to 100. */
  porcentajePromesado: number;
  totalUf: number;
  promesadoUf: number;
  /** Price per m² in UF over the units that are not available; `null` without m². */
  ufPorM2: number | null;
  m2: number;
};

export function resumirVentas(cadena: Pick<Cadena, 'unidades'>): VentasResumen {
  const { unidades } = cadena;
  const vendidas = unidades.filter((unidad) => unidad.estado !== 'disponible');
  const m2Vendidos = sum(vendidas, (unidad) => unidad.m2);
  return {
    unidades: unidades.length,
    promesadas: unidades.filter((unidad) => unidad.estado === 'promesada').length,
    escrituradas: unidades.filter((unidad) => unidad.estado === 'escriturada').length,
    entregadas: unidades.filter((unidad) => unidad.estado === 'entregada').length,
    porcentajePromesado: unidades.length === 0 ? 0 : round((vendidas.length / unidades.length) * 100),
    totalUf: sum(unidades, (unidad) => unidad.precioUf),
    promesadoUf: sum(vendidas, (unidad) => unidad.precioUf),
    ufPorM2: m2Vendidos > 0 ? sum(vendidas, (unidad) => unidad.precioUf) / m2Vendidos : null,
    m2: sum(unidades, (unidad) => unidad.m2),
  };
}

/** The unit price in UF over its m². `null` without area. */
export const ufPorM2 = (unidad: Pick<Unidad, 'precioUf' | 'm2'>): number | null => (unidad.m2 > 0 ? unidad.precioUf / unidad.m2 : null);

// ---------------------------------------------------------------- legal guarantees

/** Days before the end of a guarantee in which it shows as about to expire. */
export const POR_VENCER_DIAS = 90;

export type GarantiaEstado = 'vigente' | 'por-vencer' | 'vencida' | 'sin-fecha';

export type Garantia = {
  id: 'estructura' | 'instalaciones' | 'terminaciones';
  label: string;
  anos: number;
  /** What the years are counted from, in words. */
  desde: string;
  /** The day the count starts. For the terminaciones, the earliest registration of a unit. */
  inicio: Day | null;
  vence: Day | null;
  dias: number | null;
  estado: GarantiaEstado;
};

function leerPlazo(inicio: Day | null, anos: number, today: Day): Pick<Garantia, 'inicio' | 'vence' | 'dias' | 'estado'> {
  if (!inicio) return { inicio: null, vence: null, dias: null, estado: 'sin-fecha' };
  const vence = addYears(inicio, anos);
  const dias = diffDays(today, vence);
  return { inicio, vence, dias, estado: dias < 0 ? 'vencida' : dias <= POR_VENCER_DIAS ? 'por-vencer' : 'vigente' };
}

/**
 * The legal guarantees of the first seller (art. 18 of the LGUC, Ley 20.016). Estructura and instalaciones count from the
 * recepción definitiva of the work. The terminaciones count from the registration of each unit in the name of its buyer,
 * so the row shows the unit whose guarantee ends first. The years are the assumptions of the chain, editable.
 */
export function garantias(cadena: Pick<Cadena, 'supuestos' | 'recepcionDefinitiva' | 'unidades'>, today: Day): Garantia[] {
  const { supuestos, recepcionDefinitiva } = cadena;
  const inscritas = cadena.unidades.filter((unidad) => unidad.fechaInscripcion).map((unidad) => unidad.fechaInscripcion as Day).sort();
  return [
    { id: 'estructura', label: 'Estructura soportante', anos: supuestos.anosEstructura, desde: 'la recepción definitiva', ...leerPlazo(recepcionDefinitiva, supuestos.anosEstructura, today) },
    { id: 'instalaciones', label: 'Elementos constructivos e instalaciones', anos: supuestos.anosInstalaciones, desde: 'la recepción definitiva', ...leerPlazo(recepcionDefinitiva, supuestos.anosInstalaciones, today) },
    { id: 'terminaciones', label: 'Terminaciones y acabados', anos: supuestos.anosTerminaciones, desde: 'la inscripción de cada unidad', ...leerPlazo(inscritas[0] ?? null, supuestos.anosTerminaciones, today) },
  ];
}

export type GarantiaUnidad = { unidad: Unidad; vence: Day | null; dias: number | null; estado: GarantiaEstado };

/** The guarantee of terminaciones unit by unit, the one that ends first on top. */
export function garantiasTerminaciones(cadena: Pick<Cadena, 'supuestos' | 'unidades'>, today: Day): GarantiaUnidad[] {
  return cadena.unidades
    .map((unidad) => {
      const plazo = leerPlazo(unidad.fechaInscripcion, cadena.supuestos.anosTerminaciones, today);
      return { unidad, vence: plazo.vence, dias: plazo.dias, estado: plazo.estado };
    })
    .sort((a, b) => (a.vence ?? '9999-12-31').localeCompare(b.vence ?? '9999-12-31'));
}

// ---------------------------------------------------------------- cash flow of the mandante

export type FlujoMes = {
  mes: string;
  egresos: number;
  ingresos: number;
  neto: number;
  acumulado: number;
  /** The month is after today: the figure is a projection. */
  proyectado: boolean;
};

export type FlujoMandante = {
  meses: FlujoMes[];
  egresos: number;
  ingresos: number;
  /** Units that sell but have no day of escritura, so their income is not in any month. */
  sinFecha: number;
  /** The lowest accumulated balance: the cash the mandante has to put in. */
  minimo: number;
};

/**
 * What goes out and what comes in, month by month. Out: the advance, the net of each estado de pago, and the rest of the
 * contract spread in a straight line to the contractual end with the same retention (`buildFlujo` of the Flujo tab), the
 * retention coming back the month after the end. In: each unit that is promesada or beyond, at its price in pesos, in the
 * month of its escritura; without a day of escritura it does not enter any month.
 */
export function flujoMandante(cadena: Cadena, today: Day): FlujoMandante {
  const egresos = new Map<string, number>();
  const ingresos = new Map<string, number>();
  const add = (map: Map<string, number>, month: string, amount: number) => map.set(month, (map.get(month) ?? 0) + amount);

  const resumen = resumirPagos(cadena);
  const contrato = contratoVigente(cadena);
  add(egresos, monthOf(inicioObra(cadena)), resumen.anticipo);
  for (const linea of resumen.lineas) add(egresos, monthOf(linea.pago.pagadoEl ?? linea.pago.fecha), linea.neto);

  const restante = contrato - resumen.bruto;
  if (restante > 0) {
    const ultimo = resumen.lineas.length > 0 ? monthOf(resumen.lineas[resumen.lineas.length - 1].pago.fecha) : monthOf(inicioObra(cadena));
    const fin = monthOf(finContractual(cadena));
    const primero = shiftMonth(ultimo, 1);
    const meses = Math.max(1, (Number(fin.slice(0, 4)) - Number(primero.slice(0, 4))) * 12 + Number(fin.slice(5)) - Number(primero.slice(5)) + 1);
    const tope = Math.max(0, resumen.topeRetencion - resumen.retenido);
    const anticipoPendiente = resumen.anticipo - resumen.anticipoDevuelto;
    const plan = buildFlujo(
      restante,
      {
        months: meses,
        advancePercent: 0,
        retentionPercent: cadena.supuestos.retencionPct,
        retentionCapPercent: (tope / restante) * 100,
        returnAfter: null,
        curve: 'linear',
        manualAmount: null,
        useManual: false,
      },
      'CLP',
    );
    let devuelto = 0;
    for (const row of plan.rows) {
      const mes = shiftMonth(primero, Math.max(0, row.month - 1));
      if (row.kind === 'estado') {
        const last = row.month === meses;
        const devolucion = last ? anticipoPendiente - devuelto : Math.min(round((anticipoPendiente * row.gross) / restante), anticipoPendiente - devuelto);
        devuelto += devolucion;
        add(egresos, mes, row.gross - devolucion - row.retention + row.retentionReturned);
      } else if (row.kind === 'devolucion') add(egresos, shiftMonth(primero, row.month - 1), row.retentionReturned);
    }
    // What was already withheld comes back with the rest, in the month the retention is paid back.
    if (resumen.retenido > 0) add(egresos, shiftMonth(primero, meses), resumen.retenido);
  } else if (resumen.retenido > 0) {
    add(egresos, shiftMonth(monthOf(finContractual(cadena)), 1), resumen.retenido);
  }

  let sinFecha = 0;
  for (const unidad of cadena.unidades) {
    if (unidad.estado === 'disponible') continue;
    if (!unidad.fechaEscritura) sinFecha += 1;
    else add(ingresos, monthOf(unidad.fechaEscritura), precioPesos(unidad, cadena.supuestos.valorUf));
  }

  const keys = [...new Set([...egresos.keys(), ...ingresos.keys()])].sort();
  const thisMonth = monthOf(today);
  let acumulado = 0;
  let minimo = 0;
  const filas = keys.map((mes) => {
    const out = egresos.get(mes) ?? 0;
    const inn = ingresos.get(mes) ?? 0;
    acumulado += inn - out;
    minimo = Math.min(minimo, acumulado);
    return { mes, egresos: out, ingresos: inn, neto: inn - out, acumulado, proyectado: mes > thisMonth };
  });
  return { meses: filas, egresos: sum(filas, (f) => f.egresos), ingresos: sum(filas, (f) => f.ingresos), sinFecha, minimo };
}

export type Margen = {
  ingresos: number;
  costoContrato: number;
  costosMandante: number;
  margen: number;
  /** Over the income, in %. */
  porcentaje: number;
};

/**
 * The projected margin: every unit at its price (also the ones still available, at the list price) minus the contract of
 * today less the multas, minus the other costs of the mandante. `null` while there are no units to sell.
 */
export function margenProyectado(cadena: Cadena): Margen | null {
  if (cadena.unidades.length === 0) return null;
  const ingresos = sum(cadena.unidades, (unidad) => precioPesos(unidad, cadena.supuestos.valorUf));
  const costoContrato = contratoVigente(cadena) - sum(cadena.multas, (multa) => multa.monto);
  const costosMandante = cadena.supuestos.costosMandante;
  const margen = ingresos - costoContrato - costosMandante;
  return { ingresos, costoContrato, costosMandante, margen, porcentaje: ingresos > 0 ? (margen / ingresos) * 100 : 0 };
}

// ---------------------------------------------------------------- indicators and alerts

export type Indicadores = {
  cadena: Avance;
  fisico: number;
  financiero: number;
  costo: DesviacionCosto;
  plazo: { atrasoDias: number; finContractual: Day };
  margen: Margen | null;
};

export function indicadores(cadena: Cadena, today: Day): Indicadores {
  return {
    cadena: avanceCadena(cadena),
    fisico: avanceFisico(cadena),
    financiero: avanceFinanciero(cadena),
    costo: desviacionCosto(cadena),
    plazo: { atrasoDias: atrasoMaximo(cadena, today), finContractual: finContractual(cadena) },
    margen: margenProyectado(cadena),
  };
}

export type Alerta = { id: string; nivel: 'alta' | 'media'; etapa: EtapaId; texto: string };

/** Points where the chain asks for attention, the most serious first. */
export function alertas(cadena: Cadena, today: Day): Alerta[] {
  const found: Alerta[] = [];
  for (const hito of cadena.hitos) {
    const lectura = leerHito(hito, today);
    if (lectura.vista === 'atrasado') {
      found.push({ id: `hito:${hito.id}`, nivel: lectura.atrasoDias > 30 ? 'alta' : 'media', etapa: hito.etapa, texto: `«${hito.titulo}» lleva ${lectura.atrasoDias} días de atraso (plan ${formatDay(hito.plan)}).` });
    }
  }
  const fisico = avanceFisico(cadena);
  const financiero = avanceFinanciero(cadena);
  if (financiero - fisico > 5) {
    found.push({ id: 'pagos-adelantados', nivel: 'alta', etapa: 'construccion', texto: `Se ha certificado el ${round(financiero)} % del contrato y la obra avanza el ${round(fisico)} %: revisa los estados de pago.` });
  }
  const pendientes = ordenesPendientes(cadena);
  if (pendientes.length > 0) {
    const monto = sum(pendientes, (orden) => orden.monto);
    found.push({ id: 'ordenes-pendientes', nivel: 'media', etapa: 'construccion', texto: `${pendientes.length} ${pendientes.length === 1 ? 'orden de cambio espera' : 'órdenes de cambio esperan'} tu respuesta, por ${pesos(monto)}.` });
  }
  const costo = desviacionCosto(cadena);
  if (costo.porcentaje !== null && costo.porcentaje > 5) {
    found.push({ id: 'costo', nivel: 'alta', etapa: 'construccion', texto: `El costo proyectado supera el presupuesto en ${costo.porcentaje.toFixed(1).replace('.', ',')} %.` });
  }
  for (const linea of resumirPagos(cadena).lineas) {
    if (linea.pago.estado === 'aprobado' && diffDays(linea.pago.fecha, today) > 30) {
      found.push({ id: `pago:${linea.pago.id}`, nivel: 'media', etapa: 'construccion', texto: `El estado de pago N° ${linea.pago.numero} está aprobado y sin pagar hace más de 30 días.` });
    }
  }
  for (const garantia of garantias(cadena, today)) {
    if (garantia.estado === 'por-vencer' || garantia.estado === 'vencida') {
      const texto = garantia.estado === 'vencida' ? `venció el ${formatDay(garantia.vence)}` : `vence el ${formatDay(garantia.vence)}`;
      found.push({ id: `garantia:${garantia.id}`, nivel: garantia.estado === 'vencida' ? 'media' : 'alta', etapa: 'postventa', texto: `La garantía legal de ${garantia.label.toLowerCase()} ${texto}.` });
    }
  }
  const abiertos = cadena.reclamos.filter((reclamo) => !reclamo.cierre);
  if (abiertos.length > 0) {
    found.push({ id: 'reclamos', nivel: 'media', etapa: 'postventa', texto: `${abiertos.length} ${abiertos.length === 1 ? 'reclamo abierto' : 'reclamos abiertos'}.` });
  }
  return found.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'alta' ? -1 : 1));
}
