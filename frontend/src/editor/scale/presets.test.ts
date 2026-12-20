// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { findPreset, PRESETS, ratioLabel, sameScale, scaleLabel } from './presets';

const labels = (group: string) => PRESETS.filter((p) => p.group === group).map((p) => p.label);

describe('scale presets', () => {
  it('lists the metric scales first, as 12/N', () => {
    expect(labels('metric')).toEqual(['1:10', '1:20', '1:25', '1:50', '1:75', '1:100', '1:125', '1:200', '1:250', '1:500', '1:1000']);
    expect(findPreset(0.12)?.label).toBe('1:100');
    expect(PRESETS.find((p) => p.label === '1:10')?.value).toBe(1.2);
    expect(PRESETS.find((p) => p.label === '1:50')?.value).toBe(12 / 50);
  });

  it('lists the 12 architectural scales from the smallest drawing to the largest, in inches per foot', () => {
    const architectural = PRESETS.filter((p) => p.group === 'architectural');
    expect(architectural.map((p) => p.label)).toEqual([
      '1/32" = 1\'-0"',
      '1/16" = 1\'-0"',
      '3/32" = 1\'-0"',
      '1/8" = 1\'-0"',
      '3/16" = 1\'-0"',
      '1/4" = 1\'-0"',
      '3/8" = 1\'-0"',
      '1/2" = 1\'-0"',
      '3/4" = 1\'-0"',
      '1" = 1\'-0"',
      '1-1/2" = 1\'-0"',
      '3" = 1\'-0"',
    ]);
    expect(architectural.map((p) => p.value)).toEqual([0.03125, 0.0625, 0.09375, 0.125, 0.1875, 0.25, 0.375, 0.5, 0.75, 1, 1.5, 3]);
    expect(architectural.map((p) => ratioLabel(p.value))).toEqual([
      '1:384', '1:192', '1:128', '1:96', '1:64', '1:48', '1:32', '1:24', '1:16', '1:12', '1:8', '1:4',
    ]);
  });

  it('lists the 7 civil scales as the unrounded quotient 1/N', () => {
    const civil = PRESETS.filter((p) => p.group === 'civil');
    expect(civil.map((p) => p.label)).toEqual(['1" = 10\'', '1" = 20\'', '1" = 30\'', '1" = 40\'', '1" = 50\'', '1" = 60\'', '1" = 100\'']);
    expect(civil.find((p) => p.label === '1" = 20\'')?.value).toBe(0.05);
    expect(civil.find((p) => p.label === '1" = 30\'')?.value).toBe(1 / 30);
    expect(civil.map((p) => ratioLabel(p.value))).toEqual(['1:120', '1:240', '1:360', '1:480', '1:600', '1:720', '1:1200']);
  });

  it('has 30 presets with distinct values and ids', () => {
    expect(PRESETS).toHaveLength(30);
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(30);
    for (const a of PRESETS) {
      for (const b of PRESETS) if (a !== b) expect(sameScale(a.value, b.value)).toBe(false);
    }
  });

  it('finds a preset within a relative tolerance only', () => {
    expect(findPreset(0.25 * (1 + 1e-12))?.label).toBe('1/4" = 1\'-0"');
    expect(findPreset(0.25 * (1 + 1e-6))).toBeNull();
    expect(findPreset(0)).toBeNull();
    expect(findPreset(Number.NaN)).toBeNull();
  });
});

describe('scaleLabel', () => {
  it('is null without a scale: never 1', () => {
    expect(scaleLabel(null)).toBeNull();
  });

  it('shows the preset label, also for a calibrated value that is a preset', () => {
    expect(scaleLabel({ value: 0.12, custom_value: null, source: 'preset' })).toBe('1:100');
    expect(scaleLabel({ value: 0.25, custom_value: null, source: 'calibrated' })).toBe('1/4" = 1\'-0"');
  });

  it('shows «Calibrada 1:N» for a calibrated value that is not a preset', () => {
    expect(scaleLabel({ value: 0.238095, custom_value: 0.238095, source: 'calibrated' })).toBe('Calibrada 1:50');
    expect(scaleLabel({ value: 12 / 333, custom_value: 12 / 333, source: 'calibrated' })).toBe('Calibrada 1:333');
  });

  it('falls back to the ratio for a value that matches no preset and was not calibrated', () => {
    expect(scaleLabel({ value: 12 / 300, custom_value: null, source: 'preset' })).toBe('1:300');
  });
});
