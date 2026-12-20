// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { beamSection, columnSide, columnsPerLevel, padFooting, roundUp, slabLoads, slabThickness, stripFooting, wallVolume } from './formulas';

/*
 * By hand, the same house the predesign test uses: 2 levels of 70 m², span 4 m, floor height 2,34 m, G25 (f'c 25 MPa),
 * soil of 200 kPa, housing (live 2,0 kPa), 20 m of wall per level.
 */
describe('roundUp', () => {
  it('rounds up to the step without float noise', () => {
    expect(roundUp(0.1333, 0.01)).toBe(0.14);
    expect(roundUp(0.15, 0.05)).toBe(0.15);
    expect(roundUp(0.151, 0.05)).toBe(0.2);
    expect(roundUp(0.3, 0.05)).toBe(0.3);
  });
});

describe('slab', () => {
  it('thickness is span / 30 up to 1 cm: 4 / 30 = 0,1333 -> 0,14 m', () => {
    expect(slabThickness(4, 30, 0.12)).toBe(0.14);
  });
  it('a short span falls to the minimum, and L/35 gives less than L/30', () => {
    expect(slabThickness(3, 30, 0.12)).toBe(0.12);
    expect(slabThickness(6, 35, 0.12)).toBe(0.18);
    expect(slabThickness(6, 30, 0.12)).toBe(0.2);
  });
  it('loads: 25 x 0,14 = 3,5 kPa of self weight + 1,0 finishes = 4,5 dead; + 2,0 live = 6,5', () => {
    const loads = slabLoads(0.14, 2, 25, 1);
    expect(loads.selfWeight).toBeCloseTo(3.5, 10);
    expect(loads.dead).toBeCloseTo(4.5, 10);
    expect(loads.service).toBeCloseTo(6.5, 10);
  });
});

describe('beam', () => {
  it('span 4 m: 4 / 11 = 0,364 -> 0,40 m high; width max(0,20; 0,5 x 0,40) = 0,20; stem 0,40 - 0,14 = 0,26', () => {
    const beam = beamSection(4, 11, 0.5, 0.2, 0.14);
    expect(beam.height).toBe(0.4);
    expect(beam.width).toBe(0.2);
    expect(beam.stem).toBeCloseTo(0.26, 10);
  });
  it('a long span makes a wider beam', () => {
    // 8 / 11 = 0,727 -> 0,75 m; width 0,375 -> 0,40 m
    const beam = beamSection(8, 11, 0.5, 0.2, 0.2);
    expect(beam.height).toBe(0.75);
    expect(beam.width).toBe(0.4);
  });
});

describe('columns', () => {
  it('count: 70 m² per level, 20 m of wall carry 20 x 2 = 40 m²; 30 m² left / 16 m² per column = 1,875 -> 2', () => {
    expect(columnsPerLevel(70, 20, 4, 16)).toBe(2);
  });
  it('walls that carry the whole floor leave no column', () => {
    expect(columnsPerLevel(70, 60, 4, 16)).toBe(0);
  });
  it('side: 208 kN / (0,35 x 25 MPa = 8.750 kPa) = 0,0238 m² -> 0,154 m -> 0,20, but not below 0,25 m', () => {
    expect(columnSide(208, 25, 0.35, 0.25)).toBe(0.25);
  });
  it('a heavy column grows past the minimum: 2.000 kN / 8.750 kPa = 0,2286 m² -> 0,478 m -> 0,50 m', () => {
    expect(columnSide(2000, 25, 0.35, 0.25)).toBe(0.5);
  });
});

describe('foundations', () => {
  it('strip: line load 2 x (6,5 x 2 + 25 x 0,15 x 2,34) = 43,55 kN/m; x 1,1 / 200 = 0,24 m -> minimum 0,40 m wide, 0,30 m high', () => {
    const line = 2 * (6.5 * 2 + 25 * 0.15 * 2.34);
    expect(line).toBeCloseTo(43.55, 10);
    expect(stripFooting(line, 200, 0.15, 1.1, 0.4, 0.3)).toEqual({ width: 0.4, height: 0.3 });
  });
  it('strip on soft soil: 43,55 x 1,1 / 50 kPa = 0,958 -> 1,00 m wide; overhang (1,00 - 0,15) / 2 = 0,425 -> 0,45 m, which is above the 0,30 minimum', () => {
    expect(stripFooting(43.55, 50, 0.15, 1.1, 0.4, 0.3)).toEqual({ width: 1, height: 0.45 });
  });
  it('pad: 208 kN x 1,1 / 200 = 1,144 m² -> side 1,0696 -> 1,10 m; overhang (1,10 - 0,25) / 2 = 0,425 -> 0,45 m high', () => {
    expect(padFooting(208, 200, 0.25, 1.1, 0.8, 0.4)).toEqual({ side: 1.1, height: 0.45 });
  });
  it('a light pad keeps its minimum', () => {
    expect(padFooting(20, 200, 0.25, 1.1, 0.8, 0.4)).toEqual({ side: 0.8, height: 0.4 });
  });
});

describe('wall', () => {
  it('40 m x 2,34 m x 0,15 m with 15 % of openings = 93,6 x 0,85 x 0,15 = 11,934 m³', () => {
    expect(wallVolume(40, 2.34, 0.15, 15)).toBeCloseTo(11.934, 10);
  });
});
