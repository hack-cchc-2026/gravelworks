import { describe, expect, it } from 'vitest';
import { cumplirHito, cambiarEstadoUnidad, reabrirHito } from './acciones';
import {
  addMonths,
  addYears,
  alertas,
  atrasoMaximo,
  avanceCadena,
  avanceEtapa,
  avanceFinanciero,
  avanceFisico,
  contratoVigente,
  desviacionCosto,
  finContractual,
  flujoMandante,
  garantias,
  garantiasTerminaciones,
  indicadores,
  leerEtapa,
  leerHito,
  margenProyectado,
  resumirPagos,
  resumirVentas,
} from './model';
import { crearCadena } from './plantilla';
import type { Cadena, EstadoPago, Hito } from './types';

const TODAY = '2026-12-19';
const base = (): Cadena => crearCadena({ fecha: '2026-08-19', contratista: 'Constructora Ejemplo', monto: 1_000_000_000, plazoMeses: 12, origen: 'estudio' });

const pago = (n: number, bruto: number, patch: Partial<EstadoPago> = {}): EstadoPago => ({
  id: `p${n}`,
  numero: n,
  periodo: '2026-10',
  fecha: `2026-${String(9 + n).padStart(2, '0')}-28`,
  avanceFisico: 10 * n,
  bruto,
  estado: 'aprobado',
  pagadoEl: null,
  ...patch,
});

describe('dates', () => {
  it('adds months without overflowing short months and years without breaking 29 February', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
    expect(addYears('2028-02-29', 5)).toBe('2033-02-28');
  });
});

describe('hitos and progress', () => {
  it('reads a milestone from its dates: open past its plan is late, met late keeps its delay', () => {
    const hito: Hito = { id: 'h', etapa: 'inicio', titulo: 'x', responsable: '', plan: '2026-12-01', real: null, estado: 'pendiente', documentos: [] };
    expect(leerHito(hito, TODAY)).toEqual({ vista: 'atrasado', atrasoDias: 18 });
    expect(leerHito({ ...hito, plan: '2026-12-25' }, TODAY)).toEqual({ vista: 'pendiente', atrasoDias: 0 });
    expect(leerHito({ ...hito, plan: '2026-12-25', estado: 'en-curso' }, TODAY).vista).toBe('en-curso');
    expect(leerHito({ ...hito, estado: 'cumplido', real: '2026-12-05' }, TODAY)).toEqual({ vista: 'cumplido', atrasoDias: 4 });
    expect(leerHito({ ...hito, plan: null }, TODAY)).toEqual({ vista: 'pendiente', atrasoDias: 0 });
  });

  it('counts the progress of the chain and of each stage by milestones met', () => {
    let cadena = base();
    expect(avanceCadena(cadena)).toEqual({ hechos: 0, total: 23, porcentaje: 0 });
    for (const hito of cadena.hitos.filter((item) => item.etapa === 'adjudicacion')) cadena = cumplirHito(cadena, hito.id, '2026-09-01');
    expect(avanceEtapa(cadena, 'adjudicacion')).toEqual({ hechos: 4, total: 4, porcentaje: 100 });
    expect(avanceCadena(cadena).hechos).toBe(4);
    expect(leerEtapa(cadena, 'adjudicacion', TODAY)).toBe('cumplida');
    expect(leerEtapa(cadena, 'inicio', TODAY)).toBe('atrasada');
    expect(leerEtapa(cadena, 'postventa', TODAY)).toBe('pendiente');
  });

  it('starts the legal guarantees when the recepción definitiva is met, and stops when it is reopened', () => {
    const cadena = base();
    const recepcion = cadena.hitos.find((hito) => /Recepción municipal definitiva/.test(hito.titulo))!;
    const met = cumplirHito(cadena, recepcion.id, '2027-10-10');
    expect(met.recepcionDefinitiva).toBe('2027-10-10');
    expect(reabrirHito(met, recepcion.id).recepcionDefinitiva).toBeNull();
  });
});

describe('contract, estados de pago and retention', () => {
  it('adds only the approved changes to the contract', () => {
    const cadena = {
      ...base(),
      ordenes: [
        { id: 'o1', numero: 1, tipo: 'orden-de-cambio' as const, descripcion: '', monto: 20_000_000, plazoDias: 10, estado: 'aprobada' as const, fecha: '2026-11-01' },
        { id: 'o2', numero: 2, tipo: 'aumento-de-obra' as const, descripcion: '', monto: 50_000_000, plazoDias: 5, estado: 'pendiente' as const, fecha: '2026-11-02' },
        { id: 'o3', numero: 3, tipo: 'aumento-de-obra' as const, descripcion: '', monto: 70_000_000, plazoDias: 5, estado: 'rechazada' as const, fecha: '2026-11-03' },
      ],
    };
    expect(contratoVigente(cadena)).toBe(1_020_000_000);
  });

  it('withholds 5 % of each estado up to the cap and gives the advance back in proportion', () => {
    const cadena = { ...base(), pagos: [pago(1, 100_000_000, { estado: 'pagado', pagadoEl: '2026-11-05' }), pago(2, 200_000_000)] };
    const resumen = resumirPagos(cadena);
    // Advance 10 % of 1.000 M = 100 M, given back as 10 % of each gross.
    expect(resumen.lineas.map((linea) => [linea.retencion, linea.devolucionAnticipo, linea.neto])).toEqual([
      [5_000_000, 10_000_000, 85_000_000],
      [10_000_000, 20_000_000, 170_000_000],
    ]);
    expect(resumen.bruto).toBe(300_000_000);
    expect(resumen.retenido).toBe(15_000_000);
    expect(resumen.pagado).toBe(85_000_000);
    expect(avanceFinanciero(cadena)).toBeCloseTo(30);
    expect(avanceFisico(cadena)).toBe(20);
  });

  it('stops withholding at the cap of the contract', () => {
    const cadena = { ...base(), supuestos: { ...base().supuestos, retencionPct: 10, retencionTopePct: 2 }, pagos: [pago(1, 150_000_000), pago(2, 150_000_000)] };
    const resumen = resumirPagos(cadena);
    expect(resumen.topeRetencion).toBe(20_000_000);
    expect(resumen.lineas.map((linea) => linea.retencion)).toEqual([15_000_000, 5_000_000]);
  });

  it('does not count a draft estado de pago', () => {
    const cadena = { ...base(), pagos: [pago(1, 100_000_000, { estado: 'borrador', avanceFisico: 50 })] };
    expect(resumirPagos(cadena).bruto).toBe(0);
    expect(avanceFisico(cadena)).toBe(0);
  });
});

describe('term and cost', () => {
  it('ends the contract at the start plus the term plus the approved days', () => {
    const cadena = base();
    // Entrega de terreno planned 30 days after the award: 18-09-2026; twelve months later.
    expect(finContractual(cadena)).toBe('2027-09-18');
    const extended = { ...cadena, ordenes: [{ id: 'o', numero: 1, tipo: 'aumento-de-obra' as const, descripcion: '', monto: 0, plazoDias: 12, estado: 'aprobada' as const, fecha: '2026-11-01' }] };
    expect(finContractual(extended)).toBe('2027-09-30');
  });

  it('reads the delay of the chain from its worst milestone', () => {
    expect(atrasoMaximo(base(), TODAY)).toBeGreaterThan(0);
    expect(atrasoMaximo({ hitos: [] }, TODAY)).toBe(0);
  });

  it('projects the cost: the contract of today minus the multas for the construction, and the larger of budget and spent for the rest', () => {
    const cadena: Cadena = {
      ...base(),
      costos: { ...base().costos, inicio: { presupuestado: 10_000_000, real: 12_000_000 }, comercializacion: { presupuestado: 50_000_000, real: 20_000_000 } },
      ordenes: [{ id: 'o', numero: 1, tipo: 'orden-de-cambio', descripcion: '', monto: 30_000_000, plazoDias: 0, estado: 'aprobada', fecha: '2026-11-01' }],
      multas: [{ id: 'm', descripcion: '', monto: 5_000_000, fecha: '2026-11-10' }],
    };
    const costo = desviacionCosto(cadena);
    expect(costo.presupuestado).toBe(1_000_000_000 + 10_000_000 + 50_000_000);
    expect(costo.proyectado).toBe(1_025_000_000 + 12_000_000 + 50_000_000);
    expect(costo.diferencia).toBe(27_000_000);
    expect(costo.porcentaje).toBeCloseTo((27 / 1060) * 100, 5);
  });

  it('has no percentage while nothing is budgeted', () => {
    const cadena = { ...base(), costos: Object.fromEntries(Object.keys(base().costos).map((k) => [k, { presupuestado: null, real: 0 }])) as Cadena['costos'] };
    expect(desviacionCosto(cadena).porcentaje).toBeNull();
  });
});

describe('sales', () => {
  const unidades = (estados: string[]): Cadena['unidades'] =>
    estados.map((estado, index) => ({
      id: `u${index}`,
      nombre: `U${index}`,
      m2: 50,
      precioUf: 3_000,
      estado: estado as Cadena['unidades'][number]['estado'],
      fechaPromesa: null,
      fechaEscritura: null,
      fechaInscripcion: null,
      fechaEntrega: null,
      credito: false,
    }));

  it('counts the units promised or beyond, and the price per m² of those', () => {
    const resumen = resumirVentas({ unidades: unidades(['promesada', 'promesada', 'disponible', 'disponible', 'disponible']) });
    expect(resumen.porcentajePromesado).toBe(40);
    expect(resumen.promesadas).toBe(2);
    expect(resumen.ufPorM2).toBe(60);
    expect(resumirVentas({ unidades: [] })).toMatchObject({ porcentajePromesado: 0, ufPorM2: null });
  });

  it('clears the days of the sale when a unit goes back to available', () => {
    const cadena = { ...base(), unidades: unidades(['entregada']) };
    const back = cambiarEstadoUnidad(cadena, 'u0', 'disponible', TODAY).unidades[0];
    expect(back).toMatchObject({ estado: 'disponible', fechaPromesa: null, fechaEscritura: null, fechaInscripcion: null, fechaEntrega: null });
  });

  it('gives a margin only when there are units, with the contract less the multas and the other costs', () => {
    expect(margenProyectado(base())).toBeNull();
    const cadena: Cadena = {
      ...base(),
      supuestos: { ...base().supuestos, valorUf: 40_000, costosMandante: 100_000_000 },
      unidades: unidades(['promesada', 'disponible']),
      multas: [{ id: 'm', descripcion: '', monto: 10_000_000, fecha: '2026-11-10' }],
    };
    const margen = margenProyectado(cadena)!;
    expect(margen.ingresos).toBe(2 * 3_000 * 40_000);
    expect(margen.costoContrato).toBe(990_000_000);
    expect(margen.margen).toBe(240_000_000 - 990_000_000 - 100_000_000);
    expect(margen.porcentaje).toBeCloseTo((margen.margen / 240_000_000) * 100);
  });
});

describe('legal guarantees (art. 18 LGUC)', () => {
  it('counts 10 and 5 years from the recepción definitiva and 3 from the registration of each unit', () => {
    const cadena: Cadena = {
      ...base(),
      recepcionDefinitiva: '2026-12-10',
      unidades: [
        { id: 'a', nombre: 'A', m2: 50, precioUf: 1, estado: 'entregada', fechaPromesa: null, fechaEscritura: null, fechaInscripcion: '2027-02-01', fechaEntrega: null, credito: false },
        { id: 'b', nombre: 'B', m2: 50, precioUf: 1, estado: 'entregada', fechaPromesa: null, fechaEscritura: null, fechaInscripcion: '2027-01-15', fechaEntrega: null, credito: false },
        { id: 'c', nombre: 'C', m2: 50, precioUf: 1, estado: 'disponible', fechaPromesa: null, fechaEscritura: null, fechaInscripcion: null, fechaEntrega: null, credito: false },
      ],
    };
    const [estructura, instalaciones, terminaciones] = garantias(cadena, TODAY);
    expect(estructura).toMatchObject({ vence: '2036-12-10', anos: 10, estado: 'vigente' });
    expect(instalaciones).toMatchObject({ vence: '2031-12-10', anos: 5 });
    // The one that ends first: unit B, registered on 15-01-2027.
    expect(terminaciones).toMatchObject({ inicio: '2027-01-15', vence: '2030-01-15', anos: 3 });
    expect(garantiasTerminaciones(cadena, TODAY).map((row) => [row.unidad.id, row.vence, row.estado])).toEqual([
      ['b', '2030-01-15', 'vigente'],
      ['a', '2030-02-01', 'vigente'],
      ['c', null, 'sin-fecha'],
    ]);
  });

  it('marks as about to expire inside 90 days, as expired after, and as not running without the recepción', () => {
    const cadena = { ...base(), supuestos: { ...base().supuestos, anosInstalaciones: 1 }, recepcionDefinitiva: '2026-03-01' };
    expect(garantias(cadena, '2026-12-19')[1].estado).toBe('por-vencer');
    expect(garantias(cadena, '2027-03-02')[1].estado).toBe('vencida');
    expect(garantias({ ...cadena, recepcionDefinitiva: null }, TODAY).map((g) => g.estado)).toEqual(['sin-fecha', 'sin-fecha', 'sin-fecha']);
  });

  it('uses the years that the person edited', () => {
    const cadena = { ...base(), supuestos: { ...base().supuestos, anosEstructura: 7 }, recepcionDefinitiva: '2026-12-10' };
    expect(garantias(cadena, TODAY)[0]).toMatchObject({ anos: 7, vence: '2033-12-10' });
  });
});

describe('cash flow of the mandante', () => {
  const cadena = (): Cadena => ({
    ...base(),
    pagos: [pago(1, 100_000_000, { estado: 'pagado', pagadoEl: '2026-11-05', fecha: '2026-10-28' })],
    unidades: [
      { id: 'a', nombre: 'A', m2: 60, precioUf: 4_000, estado: 'promesada', fechaPromesa: '2026-11-01', fechaEscritura: '2027-10-10', fechaInscripcion: null, fechaEntrega: null, credito: true },
      { id: 'b', nombre: 'B', m2: 60, precioUf: 4_000, estado: 'promesada', fechaPromesa: '2026-11-01', fechaEscritura: null, fechaInscripcion: null, fechaEntrega: null, credito: true },
    ],
  });

  it('pays out exactly the contract less nothing: advance plus the net of every estado plus the retention back', () => {
    const flujo = flujoMandante(cadena(), TODAY);
    expect(flujo.egresos).toBe(1_000_000_000);
  });

  it('puts the income in the month of the escritura and counts the units without a day apart', () => {
    const flujo = flujoMandante(cadena(), TODAY);
    expect(flujo.ingresos).toBe(4_000 * 39_000);
    expect(flujo.sinFecha).toBe(1);
    expect(flujo.meses.find((mes) => mes.mes === '2027-10')?.ingresos).toBe(156_000_000);
    expect(flujo.meses.every((mes) => mes.acumulado === flujo.meses.slice(0, flujo.meses.indexOf(mes) + 1).reduce((acc, m) => acc + m.neto, 0))).toBe(true);
    expect(flujo.minimo).toBeLessThan(0);
  });

  it('marks as projected the months after today', () => {
    const meses = flujoMandante(cadena(), TODAY).meses;
    expect(meses.find((mes) => mes.mes === '2026-11')?.proyectado).toBe(false);
    expect(meses[meses.length - 1].proyectado).toBe(true);
  });

  it('still adds up to the contract when the work is already billed in full', () => {
    const full = { ...base(), pagos: [pago(1, 1_000_000_000, { estado: 'pagado', pagadoEl: '2026-11-05' })] };
    expect(flujoMandante(full, TODAY).egresos).toBe(1_000_000_000);
  });
});

describe('indicators and alerts', () => {
  it('gathers the indicators of the chain', () => {
    const cadena: Cadena = { ...base(), pagos: [pago(1, 100_000_000, { avanceFisico: 12 })] };
    const result = indicadores(cadena, TODAY);
    expect(result.cadena.total).toBe(23);
    expect(result.fisico).toBe(12);
    expect(result.financiero).toBeCloseTo(10);
    expect(result.plazo.finContractual).toBe('2027-09-18');
    expect(result.margen).toBeNull();
  });

  it('warns when what was certified goes ahead of the work, with a late milestone and a pending change', () => {
    const cadena: Cadena = {
      ...base(),
      pagos: [pago(1, 300_000_000, { avanceFisico: 10 })],
      ordenes: [{ id: 'o', numero: 1, tipo: 'orden-de-cambio', descripcion: '', monto: 10_000_000, plazoDias: 0, estado: 'pendiente', fecha: '2026-12-01' }],
    };
    const ids = alertas(cadena, TODAY).map((alerta) => alerta.id);
    expect(ids).toContain('pagos-adelantados');
    expect(ids).toContain('ordenes-pendientes');
    expect(ids.some((id) => id.startsWith('hito:'))).toBe(true);
  });

  it('warns about a guarantee about to expire and about open claims', () => {
    const cadena: Cadena = {
      ...base(),
      supuestos: { ...base().supuestos, anosInstalaciones: 1 },
      recepcionDefinitiva: '2026-03-01',
      reclamos: [{ id: 'r', unidadId: null, tipo: 'instalaciones', descripcion: 'x', fecha: '2026-12-01', cierre: null }],
    };
    const ids = alertas(cadena, TODAY).map((alerta) => alerta.id);
    expect(ids).toContain('garantia:instalaciones');
    expect(ids).toContain('reclamos');
  });
});
