import { describe, expect, it } from 'vitest';
import { ROLES, roleOf, VIEW_ROLES } from './roles';

describe('the specialist of each view', () => {
  it('follows the map of the product', () => {
    expect(roleOf('hojas')).toBe('Analista documental');
    expect(roleOf('versiones')).toBe('Analista documental');
    expect(roleOf('entregables')).toBe('Analista documental');
    expect(roleOf('licitacion')).toBe('Analista de bases');
    expect(roleOf('itemizado')).toBe('Especialista en itemizados');
    expect(roleOf('editor')).toBe('Cubicador');
    expect(roleOf('vista3d')).toBe('Cubicador');
    expect(roleOf('estructura')).toBe('Motor de cálculo');
    for (const id of ['presupuesto', 'materiales', 'cotizaciones', 'flujo', 'gastos']) expect(roleOf(id)).toBe('Especialista en presupuestos');
    expect(roleOf('pendientes')).toBe('Gestor de consultas');
    for (const id of ['resumen', 'gestion']) expect(roleOf(id)).toBe('Orquestador');
  });

  it('only uses roles of the list, and falls to the Orquestador for a view it does not know', () => {
    for (const role of Object.values(VIEW_ROLES)) expect(ROLES).toContain(role);
    expect(roleOf('una-vista-nueva')).toBe('Orquestador');
  });

  it('never says the word subgerente', () => {
    expect(JSON.stringify([ROLES, VIEW_ROLES]).toLowerCase()).not.toContain('subgerente');
  });
});
