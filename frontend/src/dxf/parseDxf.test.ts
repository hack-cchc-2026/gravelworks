// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DxfReadError, parseDxf } from './parseDxf';

/** DXF mínimo con las entidades dadas (pares código/valor). */
function dxf(entities: string[], blocks: string[] = []): string {
  const pairs = [
    '0', 'SECTION', '2', 'ENTITIES', ...entities,
    '0', 'ENDSEC',
    ...(blocks.length ? ['0', 'SECTION', '2', 'BLOCKS', ...blocks, '0', 'ENDSEC'] : []),
    '0', 'EOF',
  ];
  return pairs.join('\n');
}

describe('parseDxf', () => {
  it('reads a LINE as a two-point polyline on its layer', () => {
    const drawing = parseDxf(dxf(['0', 'LINE', '8', 'MUROS', '10', '0', '20', '0', '11', '10', '21', '5']));
    expect(drawing.shapes).toEqual([
      { kind: 'polyline', points: [{ x: 0, y: 0 }, { x: 10, y: 5 }], closed: false, layer: 'MUROS' },
    ]);
    expect(drawing.bounds).toEqual({ minX: 0, minY: 0, maxX: 10, maxY: 5 });
    expect(drawing.skipped).toBe(0);
  });

  it('keeps a closed LWPOLYLINE closed and samples an arc for a bulge', () => {
    // Cuadrado de 10 con el lado superior reemplazado por medio círculo (bulge 1 = semicírculo).
    const drawing = parseDxf(dxf([
      '0', 'LWPOLYLINE', '8', '0', '90', '3', '70', '1',
      '10', '0', '20', '0',
      '10', '10', '20', '0',
      '10', '10', '20', '10', '42', '1',
    ]));
    const shape = drawing.shapes[0];
    expect(shape.kind).toBe('polyline');
    if (shape.kind !== 'polyline') return;
    expect(shape.closed).toBe(true);
    expect(shape.points.length).toBeGreaterThan(3);
    // El arco del cierre (10,10)→(0,0) con bulge 1 sale del segmento recto: llega más allá de y=10.
    const maxY = Math.max(...shape.points.map((p) => p.y));
    expect(maxY).toBeGreaterThan(11);
  });

  it('reads a CIRCLE with its radius', () => {
    const drawing = parseDxf(dxf(['0', 'CIRCLE', '8', '0', '10', '2', '20', '3', '40', '1.5']));
    expect(drawing.shapes).toEqual([{ kind: 'circle', center: { x: 2, y: 3 }, radius: 1.5, layer: '0' }]);
    expect(drawing.bounds).toEqual({ minX: 0.5, minY: 1.5, maxX: 3.5, maxY: 4.5 });
  });

  it('draws a block through an INSERT with its position and scale', () => {
    const block = ['0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '1', '21', '0'];
    const drawing = parseDxf(dxf(['0', 'INSERT', '8', '0', '2', 'PUERTA', '10', '100', '20', '50', '41', '2', '42', '2'], [
      '0', 'BLOCK', '2', 'PUERTA', '10', '0', '20', '0', ...block, '0', 'ENDBLK',
    ]));
    expect(drawing.shapes).toEqual([
      { kind: 'polyline', points: [{ x: 100, y: 50 }, { x: 102, y: 50 }], closed: false, layer: '0' },
    ]);
  });

  it('places a centered TEXT on its alignment point, not on its start', () => {
    // halign 1 = centrado: el punto que manda es el endPoint (10,0); el inicio (0,0) quedaría a la izquierda.
    const drawing = parseDxf(dxf(['0', 'TEXT', '8', '0', '10', '0', '20', '0', '11', '10', '21', '0', '40', '2', '1', 'SALA', '72', '1']));
    expect(drawing.shapes).toEqual([
      expect.objectContaining({ kind: 'text', at: { x: 10, y: 0 }, anchor: 'middle', height: 2, text: 'SALA' }),
    ]);
  });

  it('counts entities it does not draw instead of failing', () => {
    const drawing = parseDxf(dxf(['0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '1', '21', '1', '0', 'SOLID', '8', '0']));
    expect(drawing.shapes).toHaveLength(1);
    expect(drawing.skipped).toBe(1);
  });

  it('rejects a file with no drawable geometry', () => {
    expect(() => parseDxf(dxf([]))).toThrow(DxfReadError);
  });
});
