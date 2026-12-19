import { describe, expect, it } from 'vitest';
import { IS_MOCK } from '../api';
import { MOCK_SEED } from '../api/mock';
import { alertasBoletas } from '../boleta/alertas';
import { vigencia } from '../boleta/model';
import { calcularAlertas, resumenCorto } from './alertas';
import { addDays } from './dates';
import { defaultSeed, EJEMPLO_PROJECT_ID, ejemploGestion, sampleFor } from './ejemplo';
import { HOY } from './testData';

describe('the sample tender', () => {
  const state = ejemploGestion(HOY);

  it('is the sample building of the simulated app', () => {
    expect(EJEMPLO_PROJECT_ID).toBe(MOCK_SEED.buildingProjectId);
  });

  it('closes in 15 days, with a team of six and about ten tasks in different states', () => {
    expect(state.fechas.cierre).toBe(addDays(HOY, 15));
    expect(state.equipo).toHaveLength(6);
    expect(state.equipo.filter((p) => p.responsableEstudio)).toHaveLength(1);
    expect(state.tareas).toHaveLength(10);
    expect(new Set(state.tareas.map((t) => t.estado))).toEqual(new Set(['pendiente', 'solicitada', 'acuso', 'en-curso', 'entregada', 'bloqueada']));
  });

  it('has generic names by role and no real people', () => {
    for (const persona of state.equipo) expect(persona.nombre).toMatch(/^Responsable /);
    expect(state.equipo.every((p) => p.contacto === '')).toBe(true);
  });

  it('every task belongs to someone of the team and a delivered one says what was delivered', () => {
    const ids = new Set(state.equipo.map((p) => p.id));
    for (const t of state.tareas) {
      expect(t.responsableId && ids.has(t.responsableId)).toBe(true);
      expect(t.estado !== 'entregada' || t.entregado !== '').toBe(true);
    }
  });

  it('has a seriedad boleta already issued, with an extension waiting for the bank', () => {
    const pedir = state.tareas.find((t) => t.clave === 'boleta-pedir');
    expect(pedir).toMatchObject({ estado: 'entregada' });
    expect(state.boletas).toHaveLength(1);
    const [boleta] = state.boletas;
    expect(boleta).toMatchObject({ tipo: 'seriedad', estado: 'emitida', monto: 4_200_000, vigenciaExigida: 60 });
    expect(boleta.extensiones).toEqual([expect.objectContaining({ estado: 'solicitada', motivo: 'Postergación del cierre por aclaración N°3' })]);
    expect(boleta.documentos.map((d) => d.tipo)).toEqual(['solicitud', 'boleta', 'extension']);
    // Short against the bases until the bank approves the extension.
    expect(vigencia(boleta, state.fechas.cierre)?.cumple).toBe(false);
    expect(alertasBoletas(state.boletas, state.fechas.cierre, HOY).map((a) => [a.kind, a.tone])).toEqual([['boleta-vigencia', 'warning']]);
    expect(resumenCorto(state, HOY)).toContain('boleta en 2 días');
  });

  it('would fit once the extension is approved', () => {
    const [boleta] = state.boletas;
    const approved = { ...boleta, extensiones: boleta.extensiones.map((item) => ({ ...item, estado: 'aprobada' as const })) };
    expect(vigencia(approved, state.fechas.cierre)?.cumple).toBe(true);
  });

  it('shows a late task, an about-to-expire one and a receipt without progress', () => {
    const kinds = calcularAlertas(state, HOY).map((a) => a.kind);
    expect(kinds).toEqual(expect.arrayContaining(['vencida', 'por-vencer', 'acuso-sin-avance']));
    expect(kinds).not.toContain('boleta-pedir');
  });
});

describe('where the sample appears', () => {
  it('only in the simulated app, and only in its building project', () => {
    expect(sampleFor(EJEMPLO_PROJECT_ID, true, HOY)?.tareas).toHaveLength(10);
    expect(sampleFor(EJEMPLO_PROJECT_ID, false, HOY)).toBeNull();
    expect(sampleFor('otro-proyecto', true, HOY)).toBeNull();
  });

  it('the app decides by its own mode, with or without VITE_API_MOCK', () => {
    expect(defaultSeed(EJEMPLO_PROJECT_ID) !== null).toBe(IS_MOCK);
    expect(defaultSeed('p-1')).toBeNull();
  });
});
