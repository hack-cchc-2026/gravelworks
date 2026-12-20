// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { maquetaFileName, quantitiesFileName, sheetFileName, slug } from './filenames';

describe('slug', () => {
  it('drops accents and spaces', () => {
    expect(slug('Liceo Maipú')).toBe('liceo-maipu');
    expect(slug('  Sede vecinal / Ñuñoa (2)  ')).toBe('sede-vecinal-nunoa-2');
  });

  it('falls back when nothing usable is left', () => {
    expect(slug('???')).toBe('archivo');
    expect(slug('', 'hoja')).toBe('hoja');
  });

  it('keeps long names short and never ends with a dash', () => {
    const long = slug(`${'a'.repeat(59)} bbbb`);
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith('-')).toBe(false);
  });
});

describe('file names', () => {
  it('names the quantities and the sheet after the project', () => {
    expect(quantitiesFileName('Liceo Maipú', 'xlsx')).toBe('liceo-maipu-cantidades.xlsx');
    expect(quantitiesFileName('Liceo Maipú', 'csv')).toBe('liceo-maipu-cantidades.csv');
    expect(sheetFileName('Liceo Maipú', 'A-101 Planta general')).toBe('liceo-maipu-a-101-planta-general.pdf');
    expect(sheetFileName('Liceo Maipú', 'A-101 Planta general', 'dxf')).toBe('liceo-maipu-a-101-planta-general.dxf');
  });

  it('names the IFC model after the project and the sheet', () => {
    expect(sheetFileName('Edificio Las Araucarias', 'A-101 Planta piso tipo (rev. A)', 'ifc')).toBe('edificio-las-araucarias-a-101-planta-piso-tipo-rev-a.ifc');
    expect(sheetFileName(undefined, undefined, 'ifc')).toBe('proyecto-hoja.ifc');
  });

  it('uses a neutral name while the project or the sheet is loading', () => {
    expect(quantitiesFileName(undefined, 'csv')).toBe('proyecto-cantidades.csv');
    expect(sheetFileName(undefined, undefined)).toBe('proyecto-hoja.pdf');
  });
});

describe('maquetaFileName', () => {
  it('puts the project, the sheet and the scale in the name', () => {
    expect(maquetaFileName('Quinta Monroy', 'A-101 Planta', 100, 'stl')).toBe('quinta-monroy-a-101-planta-maqueta-1-100.stl');
    expect(maquetaFileName(undefined, undefined, 50, '3mf')).toBe('proyecto-hoja-maqueta-1-50.3mf');
  });
});
