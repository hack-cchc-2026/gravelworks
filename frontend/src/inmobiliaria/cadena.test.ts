import { beforeEach, describe, expect, it } from 'vitest';
import { MOCK_SEED, createMockClient } from '../api/mock';
import { readCartera } from '../cartera/store';
import { agregarOrden, agregarPago, cambiarEstadoPago, cambiarEstadoUnidad, quitarUnidad, siguienteNumero } from './acciones';
import { EJEMPLO_CONDOMINIO_ID, EJEMPLO_NOMBRE, ejemploCadena, seedInmobiliariaEjemplo } from './ejemplo';
import { alertas, avanceCadena, resumirVentas } from './model';
import { crearCadena } from './plantilla';
import { inmobiliariaKey, readCadena } from './store';
import { ETAPAS, type Cadena } from './types';

const TODAY = '2026-12-19';

describe('crearCadena', () => {
  const cadena = crearCadena({ fecha: '2026-12-01', contratista: 'Constructora Ficticia', monto: 800_000_000, plazoMeses: 10, origen: 'estudio' });

  it('carries the contract, the term and the award, and budgets the construction at the contract', () => {
    expect(cadena.adjudicacion).toEqual({ fecha: '2026-12-01', contratista: 'Constructora Ficticia', monto: 800_000_000, plazoMeses: 10, origen: 'estudio' });
    expect(cadena.costos.construccion).toEqual({ presupuestado: 800_000_000, real: 0 });
    expect(cadena.costos.postventa.presupuestado).toBeNull();
  });

  it('has milestones in every stage, none met, each with a day planned from the award', () => {
    for (const etapa of ETAPAS) expect(cadena.hitos.some((hito) => hito.etapa === etapa)).toBe(true);
    expect(cadena.hitos.every((hito) => hito.estado === 'pendiente' && hito.real === null && hito.plan !== null)).toBe(true);
    expect(new Set(cadena.hitos.map((hito) => hito.id)).size).toBe(cadena.hitos.length);
    expect(avanceCadena(cadena).porcentaje).toBe(0);
  });

  it('plans the milestones in order: the contract first, the postventa last', () => {
    const plan = (title: string) => cadena.hitos.find((hito) => hito.titulo === title)!.plan!;
    expect(plan('Contrato de construcción firmado') < plan('Entrega de terreno')).toBe(true);
    expect(plan('Entrega de terreno') < plan('Término de obra')).toBe(true);
    expect(plan('Término de obra') < plan('Recepción municipal definitiva')).toBe(true);
    expect(plan('Recepción municipal definitiva') < plan('Escrituras firmadas')).toBe(true);
    expect(plan('Escrituras firmadas') < plan('Cierre del proyecto')).toBe(true);
  });

  it('starts with the default assumptions and with the legal years of the LGUC', () => {
    expect(cadena.supuestos).toMatchObject({ anosEstructura: 10, anosInstalaciones: 5, anosTerminaciones: 3, retencionPct: 5 });
  });
});

describe('changes of the chain', () => {
  const base = crearCadena({ fecha: '2026-12-01', contratista: 'C', monto: 100_000_000, plazoMeses: 6, origen: 'manual' });

  it('numbers the estados and the órdenes one after the other, and does not touch the old chain', () => {
    const pago = { id: 'p', numero: siguienteNumero(base.pagos), periodo: '2026-12', fecha: TODAY, avanceFisico: 5, bruto: 10, estado: 'borrador' as const, pagadoEl: null };
    const next = agregarPago(base, pago);
    expect(siguienteNumero(next.pagos)).toBe(2);
    expect(base.pagos).toHaveLength(0);
    expect(cambiarEstadoPago(next, 'p', 'pagado', TODAY).pagos[0]).toMatchObject({ estado: 'pagado', pagadoEl: TODAY });
    expect(cambiarEstadoPago(cambiarEstadoPago(next, 'p', 'pagado', TODAY), 'p', 'aprobado', TODAY).pagos[0].pagadoEl).toBeNull();
    expect(agregarOrden(base, { id: 'o', numero: 1, tipo: 'orden-de-cambio', descripcion: '', monto: 1, plazoDias: 0, estado: 'pendiente', fecha: TODAY }).ordenes).toHaveLength(1);
  });

  it('keeps the dates of the sale along the way and drops them at the end', () => {
    const unidad = { id: 'u', nombre: 'U', m2: 50, precioUf: 3000, estado: 'disponible' as const, fechaPromesa: null, fechaEscritura: null, fechaInscripcion: null, fechaEntrega: null, credito: true };
    let cadena: Cadena = { ...base, unidades: [unidad] };
    cadena = cambiarEstadoUnidad(cadena, 'u', 'promesada', '2026-12-10');
    expect(cadena.unidades[0]).toMatchObject({ estado: 'promesada', fechaPromesa: '2026-12-10', fechaEscritura: null });
    cadena = cambiarEstadoUnidad(cadena, 'u', 'escriturada', '2027-03-01');
    expect(cadena.unidades[0]).toMatchObject({ estado: 'escriturada', fechaPromesa: '2026-12-10', fechaEscritura: '2027-03-01' });
    cadena = cambiarEstadoUnidad(cadena, 'u', 'entregada', '2027-03-20');
    expect(cadena.unidades[0]).toMatchObject({ estado: 'entregada', fechaInscripcion: '2027-03-20', fechaEntrega: '2027-03-20' });
    expect(resumirVentas(cadena).entregadas).toBe(1);
  });

  it('turns a planned escritura into the real one when the unit is escriturada earlier', () => {
    const unidad = { id: 'u', nombre: 'U', m2: 50, precioUf: 3000, estado: 'promesada' as const, fechaPromesa: '2026-11-01', fechaEscritura: '2027-10-10', fechaInscripcion: null, fechaEntrega: null, credito: true };
    expect(cambiarEstadoUnidad({ ...base, unidades: [unidad] }, 'u', 'escriturada', '2027-01-05').unidades[0].fechaEscritura).toBe('2027-01-05');
  });

  it('leaves a claim of a removed unit as a claim of the whole building', () => {
    const unidad = { id: 'u', nombre: 'U', m2: 50, precioUf: 3000, estado: 'entregada' as const, fechaPromesa: null, fechaEscritura: null, fechaInscripcion: null, fechaEntrega: null, credito: true };
    const cadena = { ...base, unidades: [unidad], reclamos: [{ id: 'r', unidadId: 'u', tipo: 'terminaciones' as const, descripcion: 'x', fecha: TODAY, cierre: null }] };
    const next = quitarUnidad(cadena, 'u');
    expect(next.unidades).toHaveLength(0);
    expect(next.reclamos[0].unidadId).toBeNull();
  });
});

describe('what is saved', () => {
  it('reads back what it wrote', () => {
    const cadena = ejemploCadena(TODAY);
    expect(readCadena(JSON.stringify(cadena))).toEqual(cadena);
  });

  it('reads nothing from empty, broken or foreign text', () => {
    for (const raw of [null, '', '{', 'null', '[]', '"x"', '{"adjudicacion":{}}', '{"adjudicacion":{"fecha":"2026-02-31"}}']) expect(readCadena(raw)).toBeNull();
  });

  it('cleans what does not look right instead of failing', () => {
    const raw = JSON.stringify({
      adjudicacion: { fecha: '2026-12-01', contratista: 3, monto: -5, plazoMeses: 0, origen: 'otro' },
      supuestos: { valorUf: -1, retencionPct: 500, anosEstructura: 2.5 },
      hitos: [{ id: 'a', titulo: 'Sin día', etapa: 'nada', estado: 'cumplido' }, { id: 'b' }, 7],
      pagos: [{ id: 'p', fecha: 'mañana' }],
      unidades: [{ id: 'u', nombre: '  ' }],
    });
    const cadena = readCadena(raw)!;
    expect(cadena.adjudicacion).toEqual({ fecha: '2026-12-01', contratista: '', monto: 0, plazoMeses: 12, origen: 'manual' });
    expect(cadena.supuestos).toMatchObject({ valorUf: 39_000, retencionPct: 5, anosEstructura: 10 });
    // A milestone met without its day goes back to «en curso» and takes the first stage.
    expect(cadena.hitos).toEqual([{ id: 'a', titulo: 'Sin día', etapa: 'adjudicacion', responsable: '', plan: null, real: null, estado: 'en-curso', documentos: [] }]);
    expect(cadena.pagos).toEqual([]);
    expect(cadena.unidades).toEqual([]);
    expect(cadena.costos.construccion).toEqual({ presupuestado: null, real: 0 });
  });
});

describe('the sample condominium', () => {
  it('has the id of the third sample project of the simulated API and its name', async () => {
    expect(EJEMPLO_CONDOMINIO_ID).toBe(MOCK_SEED.condominiumProjectId);
    const api = createMockClient({ seed: true, condominium: true });
    const projects = await api.listProjects();
    expect(projects.map((project) => project.name)).toContain(EJEMPLO_NOMBRE);
    // It lists last: the other two samples keep their place, and without the option they are the only two.
    expect((await createMockClient({ seed: true }).listProjects()).map((project) => project.name)).not.toContain(EJEMPLO_NOMBRE);
    expect(projects[projects.length - 1].id).toBe(EJEMPLO_CONDOMINIO_ID);
  });

  it('was awarded four months ago, with two estados, one change order, 40 % promised and one late milestone with its alert', () => {
    const cadena = ejemploCadena(TODAY);
    expect(cadena.adjudicacion.fecha).toBe('2026-08-19');
    expect(cadena.pagos).toHaveLength(2);
    expect(cadena.ordenes).toHaveLength(1);
    expect(resumirVentas(cadena).porcentajePromesado).toBe(40);
    expect(alertas(cadena, TODAY).filter((alerta) => alerta.id.startsWith('hito:'))).toHaveLength(1);
    expect(JSON.stringify(cadena)).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  beforeEach(() => localStorage.clear());

  it('seeds the chain and the state «Adjudicada» once, and never over what is saved', () => {
    seedInmobiliariaEjemplo(localStorage, TODAY);
    expect(readCadena(localStorage.getItem(inmobiliariaKey(EJEMPLO_CONDOMINIO_ID)))).toEqual(ejemploCadena(TODAY));
    expect(readCartera(localStorage.getItem('gw:cartera')).projects[EJEMPLO_CONDOMINIO_ID]?.estado).toBe('adjudicada');

    localStorage.setItem('gw:cartera', JSON.stringify({ projects: { [EJEMPLO_CONDOMINIO_ID]: { estado: 'perdida' } }, me: null }));
    localStorage.setItem(inmobiliariaKey(EJEMPLO_CONDOMINIO_ID), 'null');
    seedInmobiliariaEjemplo(localStorage, TODAY);
    expect(readCartera(localStorage.getItem('gw:cartera')).projects[EJEMPLO_CONDOMINIO_ID]?.estado).toBe('perdida');
    expect(localStorage.getItem(inmobiliariaKey(EJEMPLO_CONDOMINIO_ID))).toBe('null');
  });
});
