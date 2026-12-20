// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { alertasContrato, cargaEquipo, estadoContrato, filtrarPorTipo, plazoDe, tareasPorPersona } from './carga';
import { HOY, contratista, dir, persona, proyecto, tarea } from './datosPrueba';

// HOY is 2026-12-18.
const ana = dir('d-ana', 'Ana Pérez');
const beto = dir('d-beto', 'Beto Soto');
const dibujante = contratista('d-dib', 'Dibujante', '2026-12-10');

const p1 = proyecto('p1', 'Edificio Norte', [persona('a1', 'Ana Pérez', 'Legal', { directorioId: 'd-ana' }), persona('b1', 'Beto Soto', 'Estudios', { directorioId: 'd-beto' })], [
  tarea('t1', { responsableId: 'a1', fecha: '2026-12-15', estado: 'en-curso' }),
  tarea('t2', { responsableId: 'a1', fecha: '2026-12-20' }),
  tarea('t3', { responsableId: 'a1', fecha: '2026-12-30' }),
  tarea('t4', { responsableId: 'a1', fecha: '2026-12-16', estado: 'entregada', entregado: 'doc.pdf' }),
  tarea('t5', { responsableId: 'b1', fecha: null }),
  tarea('t6', { responsableId: 'a1', fecha: '2026-12-17', propuesta: true }),
]);
// In this project the same people have other ids and the link is only by name.
const p2 = proyecto('p2', 'Bodega Sur', [persona('x', 'ana perez', 'Legal'), persona('y', 'Dibujante', 'Oficina técnica', { directorioId: 'd-dib' })], [
  tarea('u1', { responsableId: 'x', fecha: '2026-12-18' }),
  tarea('u2', { responsableId: 'y', fecha: '2026-12-14' }),
  tarea('u3', { responsableId: 'y', fecha: '2027-01-20' }),
  tarea('u4', { responsableId: null, fecha: '2026-12-01' }),
]);
const directorio = [ana, beto, dibujante];

describe('plazoDe', () => {
  it('tells late, today, this week, later and undated apart', () => {
    expect(plazoDe({ fecha: '2026-12-17' }, HOY)).toBe('vencida');
    expect(plazoDe({ fecha: '2026-12-18' }, HOY)).toBe('hoy');
    expect(plazoDe({ fecha: '2026-12-24' }, HOY)).toBe('semana');
    expect(plazoDe({ fecha: '2026-12-25' }, HOY)).toBe('despues');
    expect(plazoDe({ fecha: null }, HOY)).toBe('sin-fecha');
  });
});

describe('carga across projects', () => {
  it('adds the open tasks of one person from every project, matching by link or by name', () => {
    const porPersona = tareasPorPersona(directorio, [p1, p2]);
    // t4 is delivered, t6 is only proposed and u4 has nobody: none of them is Ana's task.
    expect(porPersona.get('d-ana')?.map((item) => item.tarea.id)).toEqual(['t1', 'u1', 't2', 't3']);
    expect(porPersona.get('d-ana')?.map((item) => item.proyecto)).toEqual(['Edificio Norte', 'Bodega Sur', 'Edificio Norte', 'Edificio Norte']);
    expect(porPersona.get('d-beto')?.map((item) => item.tarea.id)).toEqual(['t5']);
  });

  it('counts the open, the late and the ones due this week', () => {
    const cargas = cargaEquipo(directorio, [p1, p2], HOY);
    const deAna = cargas.find((carga) => carga.persona.id === 'd-ana');
    expect(deAna?.abiertas).toHaveLength(4);
    expect(deAna?.vencidas.map((item) => item.tarea.id)).toEqual(['t1']);
    // Today (u1) and in two days (t2) count; the one of the 30th does not.
    expect(deAna?.estaSemana.map((item) => item.tarea.id)).toEqual(['u1', 't2']);
    const deBeto = cargas.find((carga) => carga.persona.id === 'd-beto');
    expect(deBeto).toMatchObject({ vencidas: [], estaSemana: [] });
    expect(deBeto?.abiertas).toHaveLength(1);
  });

  it('lists people with no tasks too', () => {
    expect(cargaEquipo([dir('solo', 'Solo')], [p1, p2], HOY)[0].abiertas).toEqual([]);
  });
});

describe('filtrarPorTipo', () => {
  it('keeps everyone, only staff or only contractors', () => {
    const cargas = cargaEquipo(directorio, [p1, p2], HOY);
    expect(filtrarPorTipo(cargas, 'todos')).toHaveLength(3);
    expect(filtrarPorTipo(cargas, 'planta').map((carga) => carga.persona.nombre)).toEqual(['Ana Pérez', 'Beto Soto']);
    expect(filtrarPorTipo(cargas, 'contratista').map((carga) => carga.persona.nombre)).toEqual(['Dibujante']);
  });
});

describe('alertasContrato', () => {
  it('warns when a contractor has open tasks and the contract already ended', () => {
    const alertas = alertasContrato(cargaEquipo(directorio, [p1, p2], HOY), HOY);
    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({ termino: '2026-12-10', terminado: true });
    expect(alertas[0].persona.id).toBe('d-dib');
    expect(alertas[0].tareas.map((item) => item.tarea.id)).toEqual(['u2', 'u3']);
  });

  it('while the contract runs, warns only about the tasks dated after its end', () => {
    const vigente = contratista('d-dib', 'Dibujante', '2026-12-31');
    const alertas = alertasContrato(cargaEquipo([vigente], [p2], HOY), HOY);
    expect(alertas[0]).toMatchObject({ terminado: false });
    expect(alertas[0].tareas.map((item) => item.tarea.id)).toEqual(['u3']);
  });

  it('does not warn about staff, a contract without end or a contractor with nothing open', () => {
    const sinFin = contratista('d-dib', 'Dibujante', null);
    expect(alertasContrato(cargaEquipo([ana, sinFin], [p1, p2], HOY), HOY)).toEqual([]);
    const libre = contratista('d-libre', 'Libre', '2026-01-31');
    expect(alertasContrato(cargaEquipo([libre], [p1, p2], HOY), HOY)).toEqual([]);
  });
});

describe('estadoContrato', () => {
  it('reads the dates of the contract', () => {
    expect(estadoContrato(ana, HOY)).toBeNull();
    expect(estadoContrato(dibujante, HOY)).toBe('terminado');
    expect(estadoContrato(contratista('x', 'X', '2026-12-31'), HOY)).toBe('vigente');
    expect(estadoContrato(contratista('x', 'X', '2027-12-31', { contratoDesde: '2027-01-01' }), HOY)).toBe('por-iniciar');
    expect(estadoContrato(contratista('x', 'X', null, { contratoDesde: null }), HOY)).toBe('sin-fechas');
  });
});
