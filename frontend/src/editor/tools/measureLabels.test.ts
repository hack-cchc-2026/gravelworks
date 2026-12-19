import { describe, expect, it } from 'vitest';
import type { Page, Shape } from '../../api/types';
import type { FitRect } from '../fit';
import { countRadiusPx, nearestCountId, screenPx, type DrawableShape } from './geometry';
import {
  formatArea,
  formatLength,
  labelFits,
  LABEL_MIN_SCREEN_PX,
  labelSize,
  measureLabelsFor,
  metersPerPx,
} from './measureLabels';

/** 7200 x 4800 px at 200 dpi, 1:100 (0,12 in of paper per foot): 0,0127 m per pixel. */
const page: Page = {
  id: 'p',
  project_id: 'pr',
  page_number: 1,
  name: 'A-101',
  status: 'ready',
  width_px: 7200,
  height_px: 4800,
  dpi: 200,
  scale: { value: 12 / 100, custom_value: null, source: 'preset' },
  image_url: '/img',
};
const fit: FitRect = { offset: { x: 0, y: 0 }, width: 1200, height: 800 };
const EIGHT_M = 8 / (0.3048 / (200 * 0.12)) / 7200;

function shape(partial: Partial<Shape>): Shape {
  return { id: 's', page_id: 'p', condition_id: 'c', type: 'line', points: [], meta: {}, z_index: 0, ...partial };
}

describe('marks sized on screen', () => {
  it('keeps the radius in screen pixels whatever the zoom', () => {
    for (const zoom of [0.5, 1, 4]) {
      expect(screenPx(countRadiusPx(false), zoom) * zoom).toBeCloseTo(5);
      expect(screenPx(countRadiusPx(true), zoom) * zoom).toBeCloseTo(7);
    }
  });

  it('finds the count mark within 10 screen pixels of the pointer, the nearest one', () => {
    const mark = (id: string, x: number): DrawableShape => ({
      color: '#000',
      shape: shape({ id, type: 'countItem', points: [{ x, y: 0.5 }] }),
    });
    const items = [mark('a', 0.5), mark('b', 0.5 + 6 / 1200)];
    const at = (dx: number) => ({ x: 0.5 + dx / 1200, y: 0.5 });
    expect(nearestCountId(items, at(4), fit, 1)).toBe('b');
    expect(nearestCountId(items, at(-9), fit, 1)).toBe('a');
    expect(nearestCountId(items, at(-12), fit, 1)).toBeNull();
    // Zoomed in, the same distance on the plan is farther on screen.
    expect(nearestCountId(items, at(-9), fit, 2)).toBeNull();
  });
});

describe('measure labels', () => {
  it('formats with two decimals and a decimal comma', () => {
    expect(formatLength(8)).toBe('8,00 m');
    expect(formatLength(12.345)).toBe('12,35 m');
    expect(formatArea(123.45)).toBe('123,45 m²');
  });

  it('hides a label that does not fit the stretch (40 px)', () => {
    expect(LABEL_MIN_SCREEN_PX).toBe(40);
    expect(labelFits(39.9)).toBe(false);
    expect(labelFits(40)).toBe(true);
  });

  it('converts with the scale of the sheet and needs one', () => {
    expect(metersPerPx(page)).toBeCloseTo(0.0127);
    expect(metersPerPx({ ...page, scale: null })).toBeNull();
    expect(metersPerPx({ ...page, dpi: null })).toBeNull();
  });

  it('writes the length of a line on it, in metres', () => {
    const line = shape({ points: [{ x: 0.1, y: 0.5 }, { x: 0.1 + EIGHT_M, y: 0.5 }] });
    const [label] = measureLabelsFor(line, page, fit, 1, false);
    expect(label.text).toBe('8,00 m');
    expect(label.x).toBeCloseTo((0.1 + EIGHT_M / 2) * 1200);
    expect(label.y).toBeCloseTo(400);
  });

  it('hides the label when the segment is shorter than 40 px on screen', () => {
    const line = shape({ points: [{ x: 0.1, y: 0.5 }, { x: 0.1 + EIGHT_M, y: 0.5 }] });
    // 8 m are 105 px at zoom 1: 52 px at 0.5 still fits, 31 px at 0.3 does not.
    expect(measureLabelsFor(line, page, fit, 0.5, false)).toHaveLength(1);
    expect(measureLabelsFor(line, page, fit, 0.3, false)).toHaveLength(0);
    // Zoomed in the label is back.
    expect(measureLabelsFor(line, page, fit, 4, false)).toHaveLength(1);
  });

  it('writes the total on the longest segment, and every segment once selected', () => {
    const points = [
      { x: 0.1, y: 0.5 },
      { x: 0.1 + EIGHT_M, y: 0.5 },
      { x: 0.1 + EIGHT_M, y: 0.5 + (EIGHT_M / 2) * (7200 / 4800) },
    ];
    const line = shape({ points });
    const rest = measureLabelsFor(line, page, fit, 1, false);
    expect(rest.map((l) => l.text)).toEqual(['12,00 m']);
    const detailed = measureLabelsFor(line, page, fit, 1, true);
    expect(detailed.map((l) => l.text)).toEqual(['8,00 m\nTotal 12,00 m', '4,00 m']);
  });

  it('writes the surface of an area at its centre, minus its backouts', () => {
    const side = 10 / 0.0127 / 7200;
    const x = 0.2;
    const y = 0.2;
    const sideY = (10 / 0.0127) / 4800;
    const ring = [
      { x, y },
      { x: x + side, y },
      { x: x + side, y: y + sideY },
      { x, y: y + sideY },
    ];
    const area = shape({ type: 'polygon', points: ring });
    const [label] = measureLabelsFor(area, page, fit, 1, false);
    expect(label.text).toBe('100,00 m²');
    expect(label.x).toBeCloseTo((x + side / 2) * 1200);
    expect(label.y).toBeCloseTo((y + sideY / 2) * 800);

    const hole = [
      { x: x + side / 4, y: y + sideY / 4 },
      { x: x + side / 2, y: y + sideY / 4 },
      { x: x + side / 2, y: y + sideY / 2 },
      { x: x + side / 4, y: y + sideY / 2 },
    ];
    const holed = shape({ type: 'polygon', points: ring, meta: { backouts: [hole] } });
    expect(measureLabelsFor(holed, page, fit, 1, false)[0].text).toBe('93,75 m²');
  });

  it('writes nothing for counts or without a scale', () => {
    const count = shape({ type: 'countItem', points: [{ x: 0.5, y: 0.5 }] });
    expect(measureLabelsFor(count, page, fit, 1, true)).toEqual([]);
    const line = shape({ points: [{ x: 0.1, y: 0.5 }, { x: 0.4, y: 0.5 }] });
    expect(measureLabelsFor(line, { ...page, scale: null }, fit, 1, true)).toEqual([]);
  });

  it('sizes the background from the text', () => {
    expect(labelSize('8,00 m').width).toBeLessThan(labelSize('123,45 m²').width);
    expect(labelSize('8,00 m\nTotal 12,00 m').height).toBeGreaterThan(labelSize('8,00 m').height);
  });
});
