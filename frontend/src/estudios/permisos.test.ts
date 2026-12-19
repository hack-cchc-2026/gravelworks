import { describe, expect, it } from 'vitest';
import { avancePermiso, documentosDe, marcados, PLANTILLAS, REVISAR_OGUC } from './permisos';
import { PERMISOS } from './tipos';

describe('the documents of a permit', () => {
  it('has a template for each permit and none for the other types', () => {
    for (const tipo of PERMISOS) expect(documentosDe(tipo, null).length).toBeGreaterThan(3);
    expect(documentosDe('licitacion-publica', null)).toEqual([]);
    expect(documentosDe('sin-definir', null)).toEqual([]);
  });

  it('names the building permit documents the Dirección gave, and marks every other name to check', () => {
    const lista = PLANTILLAS['permiso-edificacion'];
    const exactos = lista.filter((item) => !item.revisar).map((item) => item.nombre);
    expect(exactos).toEqual([
      'Solicitud firmada por el propietario y el arquitecto',
      'Certificado de informaciones previas',
      'Planos de arquitectura',
      'Cuadro de superficies',
    ]);
    expect(lista.filter((item) => item.revisar).length).toBeGreaterThan(0);
    expect(REVISAR_OGUC).toBe('Revisar contra la OGUC vigente');
  });

  it('has unique ids inside each list', () => {
    for (const tipo of PERMISOS) {
      const ids = PLANTILLAS[tipo].map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('uses the own list of the project when it has one', () => {
    const propia = [{ id: 'x', nombre: 'Otro', revisar: false }];
    expect(documentosDe('permiso-edificacion', propia)).toBe(propia);
  });

  it('measures progress by the ticked documents, ignoring ones that are no longer in the list', () => {
    const lista = PLANTILLAS['anteproyecto'];
    expect(avancePermiso(lista, [])).toBe(0);
    expect(avancePermiso(lista, lista.map((item) => item.id))).toBe(100);
    expect(avancePermiso(lista, [lista[0].id, 'ya-no-existe', lista[0].id])).toBe(Math.round(100 / lista.length));
    expect(marcados(lista, ['ya-no-existe'])).toBe(0);
    expect(avancePermiso([], ['cip'])).toBeNull();
  });
});
