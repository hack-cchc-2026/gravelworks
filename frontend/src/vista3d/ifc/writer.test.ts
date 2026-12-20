// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CONDITIONS, PILAR, PILAR_SHAPE, RADIER, MURO, MURO_SHAPE, RADIER_SHAPE, makeCondition, makePage } from '../fixtures';
import { liftSheet, type BoxSolid, type Lift, type WallSolid } from '../geometry';
import { buildIfc, countKind, exportableCount, ifcGuid, type IfcMeta } from './writer';

const DATE = new Date('2026-12-18T15:30:00Z');

const META: IfcMeta = {
  projectName: 'Edificio Las Araucarias',
  sheetName: 'A-101 Planta piso tipo',
  date: DATE,
  conditions: CONDITIONS,
};

const wall = (overrides: Partial<WallSolid> = {}): WallSolid => ({
  id: 'w1:0',
  shapeId: 'w1',
  conditionId: 'c-muro',
  base: 0,
  flags: [],
  kind: 'wall',
  a: { x: 1, y: 1 },
  b: { x: 11, y: 1 },
  length: 10,
  height: 2.4,
  thickness: 0.2,
  ...overrides,
});

const box = (overrides: Partial<BoxSolid> = {}): BoxSolid => ({
  id: 'b1',
  shapeId: 'b1',
  conditionId: 'c-pilar',
  base: 0,
  flags: [],
  kind: 'box',
  center: { x: 3, y: 3 },
  width: 0.3,
  depth: 0.3,
  height: 2.4,
  ...overrides,
});

const lift = (...solids: Lift['solids']): Lift => ({ solids, pending: [], sheet: { width: 20, depth: 10 }, bounds: null });

const sampleLift = () => liftSheet(makePage(), [MURO_SHAPE, RADIER_SHAPE, PILAR_SHAPE], CONDITIONS);

describe('buildIfc: the file', () => {
  const text = buildIfc(sampleLift(), META);

  it('is a STEP file for IFC4', () => {
    expect(text.startsWith('ISO-10303-21;')).toBe(true);
    expect(text).toContain("FILE_SCHEMA(('IFC4'));");
    expect(text.trimEnd().endsWith('END-ISO-10303-21;')).toBe(true);
  });

  it('defines every entity it references, once', () => {
    const defined = [...text.matchAll(/^#(\d+)=/gm)].map((m) => m[1]);
    expect(new Set(defined).size).toBe(defined.length);
    const used = new Set([...text.matchAll(/#(\d+)/g)].map((m) => m[1]));
    for (const id of used) expect(defined).toContain(id);
  });

  it('writes the structure and the elements of the sheet', () => {
    for (const entity of ['IFCPROJECT(', 'IFCSITE(', 'IFCBUILDING(', 'IFCBUILDINGSTOREY(']) expect(text).toContain(entity);
    expect(text.match(/=IFCWALL\(/g)).toHaveLength(2);
    expect(text.match(/=IFCSLAB\(/g)).toHaveLength(1);
    expect(text.match(/=IFCCOLUMN\(/g)).toHaveLength(1);
    expect(text).toContain('IFCARBITRARYPROFILEDEFWITHVOIDS(');
    expect(text).toContain("IFCPROPERTYSET(");
    expect(text).toContain("'GravelWorks',$,(");
    expect(text).toContain('.BASESLAB.');
  });

  it('keeps the file ASCII, with the accents escaped', () => {
    expect(text).toMatch(/^[\x20-\x7e\n]*$/);
    expect(text).toContain("'Edificio Las Araucarias'");
    expect(buildIfc(lift(wall()), { ...META, projectName: "Liceo Maipú l'Étoile" })).toContain("'Liceo Maip\\X2\\00FA\\X0\\ l''\\X2\\00C9\\X0\\toile'");
  });

  it('is reproducible: same input, same text', () => {
    expect(buildIfc(sampleLift(), META)).toBe(text);
  });

  it('colors every element with the color of its partida', () => {
    expect(text).toContain('IFCSTYLEDITEM(');
    // #D9480F
    expect(text).toMatch(/IFCCOLOURRGB\(\$,0\.85098\d*,0\.28235\d*,0\.0588\d*\)/);
    expect(text).toContain("IFCSURFACESTYLE('Muro perimetral',.BOTH.");
  });

  it('names the storey after the sheet, or Piso 1', () => {
    expect(text).toContain("IFCBUILDINGSTOREY(");
    expect(text).toContain("'A-101 Planta piso tipo'");
    expect(buildIfc(lift(wall()), { ...META, sheetName: '  ' })).toContain("'Piso 1'");
  });
});

describe('buildIfc: quantities', () => {
  it('gives a 10 x 2,4 x 0,2 m wall a volume of 4,8', () => {
    const text = buildIfc(lift(wall()), META);
    expect(text).toContain("IFCQUANTITYVOLUME('NetVolume',$,$,4.8,$)");
    expect(text).toContain("IFCQUANTITYVOLUME('GrossVolume',$,$,4.8,$)");
    expect(text).toContain("IFCQUANTITYLENGTH('Length',$,$,10.,$)");
    expect(text).toContain("IFCQUANTITYLENGTH('Height',$,$,2.4,$)");
    expect(text).toContain("IFCQUANTITYLENGTH('Width',$,$,0.2,$)");
    expect(text).toContain("IFCQUANTITYAREA('GrossSideArea',$,$,24.,$)");
  });

  it('writes the net area and volume of a slab with a hole', () => {
    const text = buildIfc(sampleLift(), META);
    // 12,7 x 10,16 m minus 2,54 x 2,032 m, 20,32 cm thick
    const area = 12.7 * 10.16 - 2.54 * 2.032;
    expect(text).toContain(`IFCQUANTITYAREA('NetArea',$,$,${area.toFixed(9).replace(/0+$/, '')},$)`);
    expect(text).toContain(`IFCQUANTITYVOLUME('NetVolume',$,$,${(area * 0.2032).toFixed(9).replace(/0+$/, '')},$)`);
  });

  it('does not write as a measure what came from a default', () => {
    const marker = box({ width: 0.4, depth: 0.4, height: 0.4, flags: ['marker'] });
    const thin = wall({ thickness: 0.15, flags: ['default_thickness'] });
    const text = buildIfc(lift(marker, thin), META);
    expect(text).not.toContain("IFCQUANTITYVOLUME('NetVolume'");
    expect(text).not.toContain("IFCQUANTITYLENGTH('Width'");
    expect(text).toContain("IFCQUANTITYAREA('GrossSideArea'");
    expect(text).toContain('Espesor supuesto');
    expect(text).toContain('Marcador de 0,4 m');
  });

  it('does not give a marker door overall dimensions', () => {
    const conditions = [{ id: 'c-puerta', name: 'Puerta', color: '#111111' }];
    const marker = box({ conditionId: 'c-puerta', width: 0.4, depth: 0.4, height: 0.4, flags: ['marker'] });
    const real = box({ id: 'b2', conditionId: 'c-puerta', width: 0.9, depth: 0.1, height: 2.1 });
    const text = buildIfc(lift(marker, real), { ...META, conditions });
    expect(text).toMatch(/=IFCDOOR\([^\n]*,'b1',\$,\$,\.DOOR\./);
    expect(text).toMatch(/=IFCDOOR\([^\n]*,'b2',2\.1,0\.9,\.DOOR\./);
  });

  it('leaves out flat solids: they have no volume', () => {
    const flat = wall({ id: 'f:0', height: 0, flags: ['flat'] });
    expect(exportableCount(lift(flat, wall()))).toBe(1);
    expect(buildIfc(lift(flat), META).match(/=IFCWALL\(/g)).toBeNull();
  });
});

describe('buildIfc: classes of the count items', () => {
  it('classifies by the name of the partida', () => {
    expect(countKind('Pilar 30x30')).toBe('column');
    expect(countKind('Columnas')).toBe('column');
    expect(countKind('Puerta P1')).toBe('door');
    expect(countKind('Luminaria')).toBe('proxy');
    expect(countKind('Pilarcito')).toBe('proxy');
  });

  it('writes a door, a column and a proxy', () => {
    const conditions = [
      { id: 'c-pilar', name: 'Pilar', color: '#2F9E44' },
      { id: 'c-puerta', name: 'Puerta', color: '#111111' },
      { id: 'c-luz', name: 'Luminaria', color: '#FFD43B' },
    ];
    const text = buildIfc(lift(box(), box({ id: 'b2', conditionId: 'c-puerta' }), box({ id: 'b3', conditionId: 'c-luz' })), { ...META, conditions });
    expect(text.match(/=IFCCOLUMN\(/g)).toHaveLength(1);
    expect(text.match(/=IFCDOOR\(/g)).toHaveLength(1);
    expect(text.match(/=IFCBUILDINGELEMENTPROXY\(/g)).toHaveLength(1);
  });
});

describe('ifcGuid', () => {
  const ALPHABET = /^[0-9A-Za-z_$]{22}$/;

  it('makes 22 characters of the IFC alphabet, the first one 0 to 3', () => {
    for (const key of ['a', 'element:s-muro:0', '5eed0000-0000-4000-8000-000000000002']) {
      expect(ifcGuid(key)).toMatch(ALPHABET);
      expect('0123'.includes(ifcGuid(key)[0])).toBe(true);
    }
  });

  it('is stable for the same id', () => {
    expect(ifcGuid('element:s-muro:0')).toBe(ifcGuid('element:s-muro:0'));
  });

  it('is unique across a whole file', () => {
    const conditions = [makeCondition({ id: 'c-muro', kind: 'linear', name: 'Muro' })];
    const solids = Array.from({ length: 300 }, (_, i) => wall({ id: `s${i}:0`, shapeId: `s${i}` }));
    const text = buildIfc(lift(...solids), { ...META, conditions });
    const guids = [...text.matchAll(/^#\d+=IFC[A-Z]+\('([0-9A-Za-z_$]{22})',/gm)].map((m) => m[1]);
    expect(guids.length).toBeGreaterThan(300 * 4);
    expect(new Set(guids).size).toBe(guids.length);
  });
});

describe('with the fixtures', () => {
  it('uses the partidas of the sample', () => {
    expect([MURO.name, RADIER.name, PILAR.name]).toEqual(['Muro perimetral', 'Radier', 'Pilar']);
    expect(exportableCount(sampleLift())).toBe(4);
  });

  it('puts a point of the sheet where it was, seen from above', () => {
    // y goes down the sheet and Y goes up: the first point of the wall (0,2 / 0,25 of 1000 x 800 px at 2,54 cm per px)
    const text = buildIfc(sampleLift(), META);
    const y = 800 * 0.0254 - 200 * 0.0254;
    expect(text).toContain(`IFCCARTESIANPOINT((5.08,${y.toFixed(9).replace(/0+$/, '')},0.))`);
  });

  it('stamps the file with the date it was given', () => {
    expect(buildIfc(lift(wall()), { ...META, date: new Date('2026-01-02T03:04:05Z') })).toContain("'2026-01-02T03:04:05'");
  });
});
