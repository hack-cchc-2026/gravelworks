// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ARTICULOS, DESTINOS, OGUC_PDF, REGLAS, TEMAS } from './rules';

describe('the catalog of OGUC rules', () => {
  it('has between 15 and 25 rules, each one once', () => {
    expect(REGLAS.length).toBeGreaterThanOrEqual(15);
    expect(REGLAS.length).toBeLessThanOrEqual(25);
    expect(new Set(REGLAS.map((r) => r.id)).size).toBe(REGLAS.length);
  });

  it('gives every rule an exact article of the OGUC, a short quote and a link to the official text', () => {
    for (const regla of REGLAS) {
      expect(regla.articulo, regla.id).toMatch(/^OGUC art\. 4\.\d+\.\d+(, (numeral \d+|inciso final))?$/);
      expect(regla.cita.trim().split(/\s+/).length, `${regla.id} quote length`).toBeLessThanOrEqual(25);
      expect(regla.cita.length, regla.id).toBeGreaterThan(10);
      expect(regla.fuente.startsWith(`${OGUC_PDF}#page=`), regla.id).toBe(true);
      expect(regla.aplicaA.length, regla.id).toBeGreaterThan(0);
      expect(
        regla.aplicaA.every((destino) => DESTINOS.includes(destino)),
        regla.id,
      ).toBe(true);
      expect(TEMAS).toContain(regla.tema);
    }
  });

  it('points to the official consolidated text of MINVU', () => {
    expect(OGUC_PDF).toBe(
      'https://www.minvu.gob.cl/wp-content/uploads/2019/05/OGUC-Octubre-2026-D.S.-N%C2%B068-D.O.-02-10-2026_JCB_RLP-22-10-26.pdf',
    );
  });

  it('counts 16 rules over 13 distinct articles', () => {
    expect(REGLAS.length).toBe(16);
    expect(ARTICULOS).toBe(13);
  });

  it('uses the pages of the October 2026 text (D.S. 68)', () => {
    const pages = Object.fromEntries(REGLAS.map((regla) => [regla.id, Number(regla.fuente.split('#page=')[1])]));
    expect(pages).toEqual({
      'altura-habitable': 241,
      'altura-docente': 332,
      'altura-evacuacion': 292,
      'pasillo-ancho': 297,
      'escalera-ancho': 294,
      'escalera-huella': 295,
      'escalera-contrahuella': 295,
      'rampa-evacuacion': 297,
      'puerta-libre': 249,
      'puerta-escape': 298,
      'puerta-docente': 341,
      'puerta-docente-vano': 341,
      'ventana-minima': 241,
      'ventilacion-doceava': 242,
      'pasillo-publico': 246,
      'rampa-accesible': 246,
    });
  });

  it('covers the five themes', () => {
    expect(new Set(REGLAS.map((r) => r.tema))).toEqual(new Set(TEMAS));
  });

  it('never states a value that is not in the quote or the limit of the rule', () => {
    const doors = REGLAS.find((r) => r.id === 'puerta-libre');
    expect(doors?.cita).toContain('0,90 m');
    expect(REGLAS.find((r) => r.id === 'altura-habitable')?.cita).toContain('2,30 m');
    expect(REGLAS.find((r) => r.id === 'altura-docente')?.cita).toContain('2,20 m');
    expect(REGLAS.find((r) => r.id === 'altura-evacuacion')?.cita).toContain('2,10 m');
  });
});
