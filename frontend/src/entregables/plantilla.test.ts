import { describe, expect, it } from 'vitest';
import { AVISO_SIMULADO, PLANTILLA_BASES, leerBasesSimulado } from './plantilla';
import { SOBRES_ENTREGABLE } from './types';

describe('leerBasesSimulado', () => {
  it('proposes the typical deliverables of a public tender of works, in the three envelopes', () => {
    const items = leerBasesSimulado('2026-12-28');
    expect(items).toHaveLength(PLANTILLA_BASES.length);
    for (const sobre of SOBRES_ENTREGABLE) expect(items.some((item) => item.sobre === sobre)).toBe(true);
    const nombres = items.map((item) => item.nombre).join('|');
    for (const parte of ['Boleta de garantía de seriedad', 'Declaración jurada', 'registro de contratistas', 'Experiencia', 'Currículos', 'programa de obra', 'Carta Gantt', 'Itemizado', 'Análisis de precios unitarios', 'Oferta económica']) {
      expect(nombres).toContain(parte);
    }
  });

  it('starts every item pending, without a person, marked as simulated, two days before the closing, with its source', () => {
    for (const item of leerBasesSimulado('2026-12-28')) {
      expect(item).toMatchObject({ estado: 'pendiente', responsableId: null, origen: 'simulada', vencimiento: '2026-12-26' });
      expect(item.fuente).toMatch(/^Bases (administrativas|técnicas), punto \d/);
      expect(item.requisito).not.toBe('');
    }
  });

  it('gives unique ids and no date while the closing is not set', () => {
    const items = leerBasesSimulado(null);
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
    expect(items.every((item) => item.vencimiento === null)).toBe(true);
  });

  it('has the label that says it is not a real reading', () => {
    expect(AVISO_SIMULADO).toBe('Lista típica de licitación de obra: revisa cada fuente con tus bases');
  });
});
