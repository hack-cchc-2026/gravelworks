import { afterEach, describe, expect, it } from 'vitest';
import { MAX_PROPUESTAS, propuestasDe } from '../assistant/viewAgent/acciones';
import { comoPropuesta, conectarPanel } from './panel';
import type { Accion } from './types';

const accion = (patch: Partial<Accion> = {}): Accion => ({
  id: 'a1',
  prioridad: 'urgente',
  area: 'licitar',
  agente: 'gestor-de-consultas',
  riesgo: 'bajo',
  proyecto: { id: 'p1', nombre: 'Proyecto' },
  titulo: 'Pedir la carta de la boleta',
  porque: 'Vence en 3 días.',
  ejecutar: { tipo: 'link', to: '/projects/p1/gestion' },
  fuente: 'boletas',
  ...patch,
}) as Accion;

describe('the Orquestador in the panel of each view', () => {
  let desconectar: (() => void) | null = null;
  afterEach(() => desconectar?.());

  it('shows what, why and where: the tab of the cause first, then the link of the action', () => {
    expect(comoPropuesta(accion({ ver: '/projects/p1/resumen' }))).toEqual({ id: 'a1', titulo: 'Pedir la carta de la boleta', porque: 'Vence en 3 días.', to: '/projects/p1/resumen' });
    expect(comoPropuesta(accion()).to).toBe('/projects/p1/gestion');
    expect(comoPropuesta(accion({ ejecutar: { tipo: 'copiar', texto: 'x' } })).to).toBeUndefined();
  });

  it('once connected, the panel asks the motor and never shows more than three', () => {
    desconectar = conectarPanel();
    const propuestas = propuestasDe('5eed0000-0000-4000-8000-000000000002');
    expect(Array.isArray(propuestas)).toBe(true);
    expect(propuestas.length).toBeLessThanOrEqual(MAX_PROPUESTAS);
  });
});
