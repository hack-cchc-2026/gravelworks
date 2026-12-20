import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_SEED } from '../api/mock';
import { buildAlerts } from '../resumen/alerts';
import { parseGestion } from '../resumen/sources/gestion';
import { summarizeCotizaciones } from '../resumen/sources/cotizaciones';
import { ejemploGestion } from '../gestion/ejemplo';
import { ejemploEntregables } from '../entregables/ejemplo';
import { exampleState } from '../cotizaciones/example';
import { addDays, type Day } from '../gestion/dates';
import { cartaExtensionBoleta } from './borradores';
import { accionesDeBoletas, accionesDeCondiciones, accionesDeCotizaciones, accionesDeEntregables, accionesDeGestion, accionesDelEstudio, accionesDeProyecto, type DatosProyecto } from './fuentes';
import { construirAcciones, accionesPropuestas, setProyectosConocidos } from './motor';
import { crearAlmacenSubgerente } from './estado';
import { armarPortada } from './portada';
import { compararAcciones, prioridadDe, puntaje } from './prioridad';
import { FUENTES_REGISTRABLES, FUENTE_COSTOS, FUENTE_INMOBILIARIA, FUENTE_PLANOS, limpiarFuentes, nombresRegistrados, registrarFuente } from './registro';
import { AGENTES, type Accion } from './types';

// These suites read the sample projects, which the app seeds only against the in-memory API.
// CI exports VITE_API_MOCK=1; a local run may not, so the file pins it before any module reads IS_MOCK.
vi.hoisted(() => {
  vi.stubEnv('VITE_API_MOCK', '1');
});

const HOY: Day = '2026-12-19';
const ARAUCARIAS = { id: MOCK_SEED.buildingProjectId, nombre: 'Edificio Las Araucarias' };
const PUDAHUEL = { id: MOCK_SEED.projectId, nombre: 'Sede vecinal Pudahuel' };

function datosDeEjemplo(extra: Partial<DatosProyecto> = {}): DatosProyecto {
  return {
    proyecto: ARAUCARIAS,
    gestion: ejemploGestion(HOY),
    entregables: ejemploEntregables(HOY),
    cotizaciones: exampleState(HOY),
    condiciones: [],
    avance: null,
    consultasPendientes: [],
    gastos: null,
    notas: null,
    sinPrecio: null,
    comparablesListo: false,
    ...extra,
  };
}

beforeEach(() => {
  localStorage.clear();
  limpiarFuentes();
  setProyectosConocidos([ARAUCARIAS, PUDAHUEL]);
});

describe('prioridad', () => {
  it('sube con la urgencia, el impacto en pesos y si bloquea la oferta', () => {
    expect(puntaje({ vence: addDays(HOY, -1) }, HOY)).toBe(4);
    expect(puntaje({ vence: addDays(HOY, 2) }, HOY)).toBe(3);
    expect(puntaje({ vence: addDays(HOY, 30) }, HOY)).toBe(0);
    expect(puntaje({ impacto: { monto: 1_000_000 } }, HOY)).toBe(1);
    expect(puntaje({ impacto: { monto: 5_000_000 } }, HOY)).toBe(2);
    expect(puntaje({ bloquea: true }, HOY)).toBe(3);
    expect(prioridadDe({ vence: addDays(HOY, -1), bloquea: true }, HOY)).toBe(1);
    expect(prioridadDe({ vence: addDays(HOY, 5) }, HOY)).toBe(3);
    expect(prioridadDe({ vence: addDays(HOY, 2) }, HOY)).toBe(2);
  });

  it('ordena por prioridad y después por el plazo más cercano', () => {
    const base = { area: 'estudio', agente: 'analista-de-bases', riesgo: 'alto', proyecto: ARAUCARIAS, titulo: '', porque: '', ejecutar: { tipo: 'link', to: '/' }, fuente: 'x' } as const;
    const a: Accion = { ...base, id: 'a', prioridad: 2, vence: '2026-12-25' };
    const b: Accion = { ...base, id: 'b', prioridad: 2, vence: '2026-12-22' };
    const c: Accion = { ...base, id: 'c', prioridad: 1, vence: '2026-12-30' };
    expect([a, b, c].sort((x, y) => compararAcciones(x, y, HOY)).map((item) => item.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('fuentes de la app, con los datos de ejemplo de Las Araucarias', () => {
  it('boleta: pide seguimiento al banco con el monto, la comisión y la carta con los datos reales', () => {
    const [accion] = accionesDeBoletas(datosDeEjemplo(), HOY);
    expect(accion).toBeDefined();
    expect(accion!.riesgo).toBe('alto');
    expect(accion!.area).toBe('garantias');
    expect(accion!.impacto?.monto).toBe(4_200_000);
    expect(accion!.porque).toContain('$4.200.000');
    expect(accion!.porque).toContain('$38.000');
    expect(accion!.borrador?.tipo).toBe('extension-boleta');
    expect(accion!.borrador?.cuerpo).toContain('BG-0041872');
    expect(accion!.borrador?.cuerpo).toContain('Banco Estado');
    expect(accion!.borrador?.cuerpo).toContain('que a esta fecha no tiene respuesta');
    expect(accion!.prioridad).toBe(1);
  });

  it('sin extensión pedida, la carta la solicita en lugar de dar seguimiento', () => {
    const gestion = ejemploGestion(HOY);
    gestion.boletas = [{ ...gestion.boletas[0]!, extensiones: [] }];
    const [accion] = accionesDeBoletas(datosDeEjemplo({ gestion }), HOY);
    expect(accion!.titulo).toContain('Pedir al banco');
    expect(accion!.borrador?.cuerpo).toContain('Les solicitamos extender');
  });

  it('tareas vencidas: un aviso a la persona, con los días de atraso', () => {
    const vencidas = accionesDeGestion(datosDeEjemplo(), HOY).filter((accion) => accion.id.includes(':vencida:'));
    expect(vencidas).toHaveLength(1);
    expect(vencidas[0]!.titulo).toContain('Responsable de adquisiciones');
    expect(vencidas[0]!.porque).toContain('Cotizar subcontratos de instalaciones');
    expect(vencidas[0]!.borrador?.cuerpo).toContain('hace 1 día');
    expect(vencidas[0]!.ejecutar.tipo).toBe('copiar');
  });

  it('con el correo de la persona, el aviso abre el correo', () => {
    const gestion = ejemploGestion(HOY);
    gestion.equipo = gestion.equipo.map((persona) => (persona.id === 'ej-compras' ? { ...persona, contacto: 'compras@empresa.example' } : persona));
    const aviso = accionesDeGestion(datosDeEjemplo({ gestion }), HOY).find((accion) => accion.id.includes(':vencida:'));
    expect(aviso!.ejecutar).toMatchObject({ tipo: 'mailto', para: 'compras@empresa.example' });
  });

  it('agenda el cierre en el calendario propio como acción de bajo riesgo', () => {
    const cierre = accionesDeGestion(datosDeEjemplo(), HOY).find((accion) => accion.id.startsWith('gestion:cierre'));
    expect(cierre).toMatchObject({ riesgo: 'bajo', ejecutar: { tipo: 'agendar', dia: addDays(HOY, 15) } });
  });

  it('entregables vencidos: uno por entregable, con su responsable', () => {
    const acciones = accionesDeEntregables(datosDeEjemplo(), HOY);
    expect(acciones).toHaveLength(2);
    expect(acciones.every((accion) => accion.bloquea && accion.prioridad === 1)).toBe(true);
    expect(acciones[0]!.borrador?.cuerpo).toContain('venció el');
  });

  it('cotizaciones: escribe al proveedor sin respuesta con el plazo y recuerda al que confirmó y no cotizó', () => {
    const acciones = accionesDeCotizaciones(datosDeEjemplo(), HOY);
    const sinRespuesta = acciones.find((accion) => accion.id.includes('sin-respuesta'));
    expect(sinRespuesta!.titulo).toContain('Proveedor Tres');
    expect(sinRespuesta!.borrador?.tipo).toBe('solicitud-cotizacion');
    expect(sinRespuesta!.borrador?.cuerpo).toContain(`El plazo para responder es el ${addDays(HOY, 15).split('-').reverse().join('-')}`);
    expect(sinRespuesta!.impacto?.monto).toBeGreaterThan(0);
    const recordatorio = acciones.find((accion) => accion.id.includes('sin-precios'));
    expect(recordatorio!.titulo).toContain('Contratista Dos');
    expect(recordatorio!.prioridad).toBeLessThanOrEqual(2);
    expect(acciones.some((accion) => accion.id.includes(':agenda:') && accion.riesgo === 'bajo')).toBe(true);
  });

  it('condiciones de cotización: aclara con el proveedor lo que cambia el precio', () => {
    const [accion] = accionesDeCondiciones(
      datosDeEjemplo({ condiciones: [{ id: 'a1', tipo: 'exclusion', tone: 'warning', requestId: 'ej-ceramica', inviteeId: 'ej-cer-a', texto: 'Proveedor Uno no incluye el flete.', detalle: [], itemIds: [] }] }),
      HOY,
    );
    expect(accion!.area).toBe('cotizaciones');
    expect(accion!.borrador?.cuerpo).toContain('no incluye el flete');
  });

  it('estudio: consultas al mandante, partidas sin precio, gastos y notas', () => {
    const acciones = accionesDelEstudio(
      datosDeEjemplo({ consultasPendientes: ['¿El radier lleva malla?', '¿Quién entrega el empalme eléctrico?'], sinPrecio: 14, gastos: { priced: 3, count: 8, partial: true, examples: 5 }, notas: { complete: 2, total: 9, own: 0 } }),
      HOY,
    );
    const consultas = acciones.find((accion) => accion.id.startsWith('consultas:'))!;
    expect(consultas.borrador?.cuerpo).toContain('1. ¿El radier lleva malla?');
    expect(consultas.borrador?.cuerpo).toContain('2. ¿Quién entrega el empalme eléctrico?');
    expect(acciones.find((accion) => accion.id.includes('sin-precio'))!.porque).toContain('14 filas del itemizado');
    expect(acciones.find((accion) => accion.id.includes(':gastos:'))!.porque).toContain('3 de 8');
    expect(acciones.find((accion) => accion.id.includes(':notas:'))!.porque).toContain('2 de 9');
    expect(acciones.some((accion) => accion.id.includes(':comparar:'))).toBe(true);
  });

  it('los números coinciden con las alertas del Resumen', () => {
    const datos = datosDeEjemplo();
    const alertas = buildAlerts(
      {
        projectId: ARAUCARIAS.id,
        // Los mismos datos de ejemplo, fechados en HOY, a ambos lados: los almacenes siembran con
        // la fecha real y la prueba fallaba al cambiar el día.
        gestion: parseGestion(datos.gestion)!,
        cotizaciones: datos.cotizaciones ? summarizeCotizaciones(datos.cotizaciones) : null,
        entregables: datos.entregables,
        sinPrecio: null,
        revisionNueva: null,
      },
      HOY,
    );
    const vencidasAlerta = alertas.find((alerta) => alerta.kind === 'vencidas')?.count ?? 0;
    const entregablesAlerta = alertas.find((alerta) => alerta.kind === 'entregables-vencidos')?.count ?? 0;
    expect(accionesDeGestion(datos, HOY).filter((accion) => accion.id.includes(':vencida:'))).toHaveLength(vencidasAlerta);
    expect(accionesDeEntregables(datos, HOY)).toHaveLength(entregablesAlerta);
  });

  it('los ids no dependen de la fecha: el mismo plan otro día es la misma acción', () => {
    const hoy = accionesDeProyecto(datosDeEjemplo(), HOY).map((accion) => accion.id).sort();
    const manana = accionesDeProyecto(datosDeEjemplo({ gestion: ejemploGestion(addDays(HOY, 1)), entregables: ejemploEntregables(addDays(HOY, 1)), cotizaciones: exampleState(addDays(HOY, 1)) }), addDays(HOY, 1)).map((accion) => accion.id).sort();
    expect(manana.filter((id) => hoy.includes(id)).length).toBeGreaterThanOrEqual(hoy.length - 2);
    expect(hoy.every((id) => !/\d{4}-\d{2}-\d{2}/.test(id))).toBe(true);
  });
});

describe('accionesPropuestas con los proyectos de la simulación', () => {
  it('la portada muestra entre 8 y 12 acciones reales de Las Araucarias y de los otros proyectos', () => {
    const acciones = accionesPropuestas({ hoy: HOY });
    const portada = armarPortada(acciones, crearAlmacenSubgerente(null).get(), HOY);
    expect(portada.delDia.length).toBeGreaterThanOrEqual(8);
    expect(portada.delDia.length).toBeLessThanOrEqual(12);
    expect(new Set(portada.delDia.map((accion) => accion.proyecto.id)).size).toBe(2);
    expect(acciones.some((accion) => accion.riesgo === 'bajo' && accion.ejecutar.tipo === 'agendar')).toBe(true);
    expect(portada.delDia.some((accion) => accion.prioridad === 1)).toBe(true);
    expect(new Set(acciones.map((accion) => accion.id)).size).toBe(acciones.length);
  });

  it('cada acción dice qué agente especialista se ocupa, y las de cada fuente van al agente que corresponde', () => {
    const acciones = accionesPropuestas({ hoy: HOY });
    expect(acciones.every((accion) => AGENTES.includes(accion.agente))).toBe(true);
    const de = (prefijo: string) => new Set(acciones.filter((accion) => accion.id.startsWith(prefijo)).map((accion) => accion.agente));
    expect(de('entregables:')).toEqual(new Set(['analista-documental']));
    expect(de('cotizaciones:')).toEqual(new Set(['especialista-en-presupuestos']));
    expect(de('boletas:')).toEqual(new Set(['analista-de-bases']));
  });

  it('con un proyecto, solo trae lo de ese proyecto', () => {
    const acciones = accionesPropuestas({ projectId: PUDAHUEL.id, hoy: HOY });
    expect(acciones.length).toBeGreaterThan(0);
    expect(acciones.every((accion) => accion.proyecto.id === PUDAHUEL.id)).toBe(true);
  });

  it('no usa «…», «Pronto» ni «sin dato» en ningún texto, borrador incluido', () => {
    const texto = JSON.stringify(accionesPropuestas({ hoy: HOY }));
    expect(texto).not.toMatch(/…|\.\.\./);
    expect(texto).not.toMatch(/pronto|sin dato/i);
  });

  it('una fuente registrada aporta acciones y una que falla no tumba a las demás', () => {
    const extra: Accion = { id: 'costos:x', prioridad: 1, area: 'costos', agente: 'especialista-en-presupuestos', riesgo: 'bajo', proyecto: ARAUCARIAS, titulo: 'Subió el cemento', porque: 'El cemento subió 8 % en 30 días.', ejecutar: { tipo: 'crear-tarea', titulo: 'Revisar el cemento', fecha: null }, fuente: FUENTE_COSTOS };
    registrarFuente(FUENTE_COSTOS, () => [extra]);
    registrarFuente(FUENTE_PLANOS, () => {
      throw new Error('rota');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const acciones = accionesPropuestas({ hoy: HOY });
    expect(acciones.map((accion) => accion.id)).toContain('costos:x');
    expect(acciones.length).toBeGreaterThan(8);
    expect(nombresRegistrados()).toEqual([FUENTE_COSTOS, FUENTE_PLANOS]);
    // Con un proyecto, la fuente registrada se filtra a ese proyecto.
    expect(accionesPropuestas({ projectId: PUDAHUEL.id, hoy: HOY }).map((accion) => accion.id)).not.toContain('costos:x');
  });

  it('las cinco fuentes registrables tienen nombre', () => {
    expect(FUENTES_REGISTRABLES).toContain(FUENTE_INMOBILIARIA);
    expect(FUENTES_REGISTRABLES).toHaveLength(5);
  });

  it('construirAcciones es pura: sin datos, no hay acciones', () => {
    expect(construirAcciones([], HOY, { hoy: HOY, proyectos: [] })).toEqual([]);
  });
});

describe('borradores', () => {
  it('la carta al banco usa los datos que le pasan', () => {
    const carta = cartaExtensionBoleta({ banco: 'Banco X', tipo: 'Seriedad de la oferta', numero: '77', monto: 1_500_000, beneficiario: 'Mandante', proyecto: 'Obra Y', vence: '2026-12-30', nuevoVencimiento: '2027-02-28', seguimiento: false, solicitadaEl: null, hoy: HOY });
    expect(carta.cuerpo).toContain('Banco X');
    expect(carta.cuerpo).toContain('$1.500.000');
    expect(carta.cuerpo).toContain('28-02-2027');
    expect(carta.asunto).toContain('N° 77');
  });
});
