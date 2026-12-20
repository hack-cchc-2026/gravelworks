// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, type Day } from '../gestion/dates';
import { autoEjecutar, deshacerHecha, ejecutarAccion, mailtoUrl, type Dependencias } from './ejecutar';
import { crearAlmacenSubgerente, descartar, leerEstado, marcarVistas, posponer, setAutonomia, type AlmacenSubgerente } from './estado';
import { armarPortada, MAX_DEL_DIA, proyectosEnRiesgo } from './portada';
import { asuntoResumen, icsDelSubgerente, loQueViene, textoResumenDelDia } from './resumenDia';
import type { Accion } from './types';

const HOY: Day = '2026-12-19';
const PROYECTO = { id: 'p1', nombre: 'Edificio Las Araucarias' };

const accion = (id: string, extra: Partial<Accion> = {}): Accion => ({
  id,
  prioridad: 2,
  area: 'estudio',
  agente: 'analista-de-bases',
  riesgo: 'alto',
  proyecto: PROYECTO,
  titulo: `Titulo ${id}`,
  porque: 'Porque sí, 3 días.',
  ejecutar: { tipo: 'copiar', texto: 'texto' },
  fuente: 'x',
  ...extra,
});

let almacen: AlmacenSubgerente;
let deps: Dependencias;

beforeEach(() => {
  almacen = crearAlmacenSubgerente(null);
  deps = {
    abrir: vi.fn(),
    copiar: vi.fn(),
    crearTarea: vi.fn(() => 'tarea-1'),
    quitarTarea: vi.fn(),
    crearConsulta: vi.fn(() => 'consulta-1'),
    quitarConsulta: vi.fn(),
    ahora: () => new Date('2026-12-19T12:00:00Z'),
  };
});

describe('posponer y descartar', () => {
  it('lo pospuesto vuelve mañana y lo descartado no vuelve', () => {
    const acciones = [accion('a'), accion('b')];
    almacen.update((estado) => posponer(estado, 'a', HOY));
    almacen.update((estado) => descartar(estado, 'b', new Date('2026-12-19T12:00:00Z')));
    expect(armarPortada(acciones, almacen.get(), HOY).pendientes).toHaveLength(0);
    expect(armarPortada(acciones, almacen.get(), addDays(HOY, 1)).pendientes.map((item) => item.id)).toEqual(['a']);
  });

  it('se guarda en gw:subgerente y se lee igual', () => {
    const memoria = new Map<string, string>();
    const storage = { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => void memoria.set(k, v) } as unknown as Storage;
    const guardado = crearAlmacenSubgerente(storage);
    guardado.update((estado) => posponer(estado, 'a', HOY));
    expect(memoria.get('gw:subgerente')).toContain('"a"');
    expect(crearAlmacenSubgerente(storage).get().pospuestas).toEqual({ a: addDays(HOY, 1) });
    expect(leerEstado('{roto')).toEqual(leerEstado(null));
  });
});

describe('hacer una acción', () => {
  it('aprobar un correo abre el mailto con el texto editado y queda en «Ya hecho hoy»', () => {
    const correo = accion('m', { ejecutar: { tipo: 'mailto', para: 'a@b.cl', asunto: 'Asunto', cuerpo: 'Original' } });
    ejecutarAccion(correo, almacen, deps, HOY, 'aprobada', { cuerpo: 'Editado' });
    expect(deps.abrir).toHaveBeenCalledWith(mailtoUrl({ para: 'a@b.cl', asunto: 'Asunto', cuerpo: 'Editado' }));
    const portada = armarPortada([correo], almacen.get(), HOY);
    expect(portada.pendientes).toHaveLength(0);
    expect(portada.hechasHoy.map((hecha) => hecha.id)).toEqual(['m']);
  });

  it('copiar usa el borrador editado', () => {
    const copia = accion('c', { borrador: { tipo: 'correo', asunto: 'Hola', cuerpo: 'Uno' }, ejecutar: { tipo: 'copiar', texto: 'Uno' } });
    ejecutarAccion(copia, almacen, deps, HOY, 'aprobada', { cuerpo: 'Dos' });
    expect(deps.copiar).toHaveBeenCalledWith('Asunto: Hola\n\nDos');
  });

  it('crear la tarea y la consulta, y poder deshacerlas', () => {
    const tarea = accion('t', { riesgo: 'bajo', ejecutar: { tipo: 'crear-tarea', titulo: 'Revisar', fecha: null } });
    const hecha = ejecutarAccion(tarea, almacen, deps, HOY, 'aprobada')!;
    expect(deps.crearTarea).toHaveBeenCalledWith('p1', { titulo: 'Revisar', fecha: null, nota: '' }, HOY);
    deshacerHecha(hecha, almacen, deps);
    expect(deps.quitarTarea).toHaveBeenCalledWith('p1', 'tarea-1');
    const consulta = accion('q', { riesgo: 'bajo', ejecutar: { tipo: 'crear-consulta', texto: '¿Hay planos de la red seca?' } });
    const hechaConsulta = ejecutarAccion(consulta, almacen, deps, HOY, 'aprobada')!;
    deshacerHecha(hechaConsulta, almacen, deps);
    expect(deps.quitarConsulta).toHaveBeenCalledWith('p1', 'consulta-1');
  });

  it('si el módulo no deja crear la tarea, no queda anotada como hecha', () => {
    deps.crearTarea = vi.fn(() => null);
    expect(ejecutarAccion(accion('t', { riesgo: 'bajo', ejecutar: { tipo: 'crear-tarea', titulo: 'x', fecha: null } }), almacen, deps, HOY, 'aprobada')).toBeNull();
    expect(almacen.get().hechas).toHaveLength(0);
  });
});

describe('autonomía de bajo riesgo', () => {
  const agenda = accion('ag', { riesgo: 'bajo', area: 'garantias', prioridad: 3, ejecutar: { tipo: 'agendar', titulo: 'Vence la boleta', dia: '2027-01-05' } });
  const correo = accion('co', { riesgo: 'alto', ejecutar: { tipo: 'mailto', asunto: 'a', cuerpo: 'b' } });
  const aviso = accion('lk', { riesgo: 'bajo', ejecutar: { tipo: 'link', to: '/x' } });

  it('hace solo lo de bajo riesgo que ocurre dentro de la app, y nunca un correo ni un enlace', () => {
    const hechas = autoEjecutar([agenda, correo, aviso], almacen, deps, HOY);
    expect(hechas.map((hecha) => hecha.id)).toEqual(['ag']);
    expect(deps.abrir).not.toHaveBeenCalled();
    expect(almacen.get().agenda).toHaveLength(1);
  });

  it('es idempotente: llamarla otra vez no repite nada', () => {
    autoEjecutar([agenda], almacen, deps, HOY);
    expect(autoEjecutar([agenda], almacen, deps, HOY)).toHaveLength(0);
    expect(almacen.get().agenda).toHaveLength(1);
    expect(almacen.get().hechas).toHaveLength(1);
  });

  it('deshacer quita la fecha del calendario y no se vuelve a hacer sola', () => {
    const [hecha] = autoEjecutar([agenda], almacen, deps, HOY);
    deshacerHecha(hecha!, almacen, deps);
    expect(almacen.get().agenda).toHaveLength(0);
    expect(autoEjecutar([agenda], almacen, deps, HOY)).toHaveLength(0);
    expect(armarPortada([agenda], almacen.get(), HOY).hechasSolo).toHaveLength(0);
  });

  it('con la autonomía apagada en el área, espera la aprobación', () => {
    almacen.update((estado) => setAutonomia(estado, 'garantias', false));
    expect(autoEjecutar([agenda], almacen, deps, HOY)).toHaveLength(0);
    expect(armarPortada([agenda], almacen.get(), HOY).pendientes).toHaveLength(1);
  });
});

describe('portada', () => {
  const muchas = Array.from({ length: 14 }, (_, i) => accion(`x${i}`, { prioridad: i < 3 ? 1 : 2, area: i % 2 === 0 ? 'estudio' : 'equipo', proyecto: i < 7 ? PROYECTO : { id: 'p2', nombre: 'Sede vecinal' } }));

  it('recorta a lo más importante de hoy y deja las demás', () => {
    const portada = armarPortada(muchas, almacen.get(), HOY);
    expect(portada.delDia).toHaveLength(MAX_DEL_DIA);
    expect(portada.restantes).toHaveLength(14 - MAX_DEL_DIA);
  });

  it('filtra por proyecto y por área, y solo ofrece las áreas que tienen algo', () => {
    expect(armarPortada(muchas, almacen.get(), HOY, { projectId: 'p2' }).pendientes.every((a) => a.proyecto.id === 'p2')).toBe(true);
    expect(armarPortada(muchas, almacen.get(), HOY, { area: 'equipo' }).pendientes.every((a) => a.area === 'equipo')).toBe(true);
    expect(armarPortada(muchas, almacen.get(), HOY).areas.sort()).toEqual(['equipo', 'estudio']);
  });

  it('con el almacén vacío toda prioridad 1 es nueva, y deja de serlo al abrir la portada', () => {
    expect(armarPortada(muchas, almacen.get(), HOY).nuevasUrgentes).toHaveLength(3);
    almacen.update((estado) => marcarVistas(estado, ['x0', 'x1', 'x2'], new Date('2026-12-19T12:00:00Z')));
    expect(armarPortada(muchas, almacen.get(), HOY).nuevasUrgentes).toHaveLength(0);
  });

  it('resume una línea por proyecto en riesgo', () => {
    const riesgo = proyectosEnRiesgo(armarPortada(muchas, almacen.get(), HOY).pendientes);
    expect(riesgo).toHaveLength(1);
    expect(riesgo[0]!.urgentes).toBe(3);
  });
});

describe('resumen del día y .ics', () => {
  it('arma el texto con lo hecho solo, lo pendiente y lo que viene', () => {
    const pendientes = [accion('a', { prioridad: 1, impacto: { monto: 4_200_000 }, vence: '2026-12-22' })];
    const hecha = ejecutarAccion(accion('ag', { riesgo: 'bajo', ejecutar: { tipo: 'agendar', titulo: 'Cierre', dia: '2026-12-24' } }), almacen, deps, HOY, 'auto')!;
    const venideros = loQueViene([], almacen.get().agenda, HOY);
    const texto = textoResumenDelDia({ hoy: HOY, pendientes, hechasSolo: [hecha], venideros });
    expect(texto).toContain('Lo que hice solo:');
    expect(texto).toContain('[Urgente] Titulo a');
    expect(texto).toContain('Impacto: $4.200.000');
    expect(texto).toContain('Plazo: 22-12-2026');
    expect(texto).toContain('Cierre');
    expect(asuntoResumen(HOY)).toContain('19-12-2026');
  });

  it('el .ics trae el plazo de cada acción pendiente y lo agendado', () => {
    const ics = icsDelSubgerente({ eventos: [], agenda: [{ id: 'agenda:ag', titulo: 'Cierre', dia: '2026-12-24', descripcion: '', proyecto: PROYECTO }], pendientes: [accion('a', { vence: '2026-12-22' })], ahora: new Date('2026-12-19T12:00:00Z') });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261222');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261224');
  });
});

describe('lo deshecho', () => {
  it('vuelve a la lista de pendientes, a la espera de la persona, y no se repite solo', () => {
    const agenda = accion('ag2', { riesgo: 'bajo', ejecutar: { tipo: 'agendar', titulo: 'Vence', dia: '2027-01-05' } });
    const [hecha] = autoEjecutar([agenda], almacen, deps, HOY);
    deshacerHecha(hecha!, almacen, deps);
    expect(armarPortada([agenda], almacen.get(), HOY).pendientes.map((item) => item.id)).toEqual(['ag2']);
    expect(autoEjecutar([agenda], almacen, deps, HOY)).toHaveLength(0);
  });
});
