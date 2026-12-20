import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { fixtureClient, PROJECT_ID } from '../itemizado/testData';
import { setMaterialesStore } from '../materiales/store';
import { renderApp } from '../test/utils';
import { DISCLAIMER } from './assumptions';
import { setStructureStore } from './store';

beforeEach(() => {
  localStorage.clear();
  setMaterialesStore(null);
  setStructureStore(null);
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  renderApp(paths.estructura(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('heading', { name: 'Entradas' });
  return userEvent.setup();
}

async function write(user: ReturnType<typeof userEvent.setup>, name: string, text: string) {
  const field = screen.getByRole('textbox', { name });
  await user.clear(field);
  await user.click(field);
  await user.paste(text);
}

const table = () => within(screen.getByRole('region', { name: 'Tabla de cantidades' }));

describe('EstructuraScreen', () => {
  it('shows the notice, keeps its route with Supuestos in the place of its tab, and what is measured', async () => {
    await open();
    expect(screen.getByRole('note')).toHaveTextContent(DISCLAIMER);
    // Estructura has no tab of its own: Supuestos took its place, inside the group Presupuesto.
    const groups = within(screen.getByRole('navigation', { name: 'Secciones del proyecto' })).getAllByRole('link');
    expect(groups.map((tab) => tab.textContent)).toEqual(['Itemizado', 'Costos', 'Presupuesto', 'Propuesta']);
    // The fixture measures 100 m of wall and no slab.
    expect(await screen.findByRole('textbox', { name: 'Metros de muro' })).toHaveValue('100');
    expect(await screen.findByText('Medido en el itemizado.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'm² de losa' })).toHaveValue('');
    expect(await screen.findByText('No hay losas medidas en el itemizado: escribe el valor.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Altura de piso' })).toHaveValue('2,34');
    expect(screen.getByRole('combobox', { name: 'Grado de hormigón' })).toHaveValue('G25');
  });

  it('takes the levels and the height of a floor from the building in 3D', async () => {
    const level = (elevation: number) => ({ id: `n${elevation}`, name: 'Nivel', pageId: 'pg-101', zone: null, refs: [], elevation, conditionIds: null });
    localStorage.setItem(`gw:niveles:${PROJECT_ID}`, JSON.stringify({ levels: [level(0), level(2.5), level(5)] }));
    await open();
    expect(screen.getByRole('textbox', { name: 'Niveles' })).toHaveValue('3');
    expect(screen.getByRole('textbox', { name: 'Altura de piso' })).toHaveValue('2,5');
  });

  it('calculates the house of 2 levels of 70 m² and saves it for the project', async () => {
    const user = await open();
    await screen.findByRole('textbox', { name: 'Metros de muro' });
    await write(user, 'Niveles', '2');
    await write(user, 'm² de losa', '140');
    await write(user, 'Metros de muro', '40');
    // The hand case of predesign.test.ts: 37,272 m³ of concrete and 1.960 kg of steel in the slabs.
    const losas = table().getByRole('row', { name: /Losas/ });
    expect(within(losas).getByText('19,60')).toBeInTheDocument();
    expect(within(losas).getByText('1.960')).toBeInTheDocument();
    const total = table().getByRole('row', { name: /Total/ });
    expect(within(total).getByText('37,27')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:estructura:${PROJECT_ID}`) ?? '{}')).toMatchObject({ levels: 2, slabArea: 140, wallLength: 40 });
  });

  it('every assumption shows its origin and a changed one can go back', async () => {
    const user = await open();
    const row = (label: string) => screen.getByRole('textbox', { name: label }).closest('tr') as HTMLElement;
    expect(within(row('Espesor mínimo de muro de hormigón')).getByText('Supuesto')).toBeInTheDocument();
    expect(within(row('Alto de viga: luz dividida por')).getByText('Regla práctica')).toBeInTheDocument();
    expect(screen.getByText('Norma')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Sobrecarga de uso en vivienda' })).toHaveValue('2');
    await write(user, 'Espesor mínimo de muro de hormigón', '0,2');
    expect(JSON.parse(localStorage.getItem(`gw:estructura:${PROJECT_ID}`) ?? '{}').assumptions).toEqual({ wallMinThickness: 0.2 });
    await user.click(screen.getByRole('button', { name: 'Restablecer Espesor mínimo de muro de hormigón' }));
    expect(JSON.parse(localStorage.getItem(`gw:estructura:${PROJECT_ID}`) ?? '{}').assumptions).toEqual({});
  });

  it('adds the quantities to Materiales after asking, as estimates that do not touch the measured ones', async () => {
    const user = await open();
    await screen.findByRole('textbox', { name: 'Metros de muro' });
    await write(user, 'm² de losa', '140');
    await user.click(screen.getByRole('button', { name: 'Agregar a Materiales' }));
    const ask = screen.getByRole('alertdialog', { name: 'Agregar las cantidades a Materiales' });
    // Nothing is written until it is confirmed.
    expect(localStorage.getItem(`gw:materiales:${PROJECT_ID}`)).toBeNull();
    await user.click(within(ask).getByRole('button', { name: 'Cancelar' }));
    expect(localStorage.getItem(`gw:materiales:${PROJECT_ID}`)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Agregar a Materiales' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Agregar' }));
    expect(screen.getByRole('status')).toHaveTextContent(/Agregaste \d+ líneas a Materiales/);
    const saved = JSON.parse(localStorage.getItem(`gw:materiales:${PROJECT_ID}`) ?? '{}');
    expect(saved.items).toEqual([]);
    expect(saved.estimates.length).toBeGreaterThan(0);
    expect(saved.estimates.every((estimate: { source: string }) => estimate.source === 'estructura')).toBe(true);

    // The second time it says that it replaces the lines of the first.
    await user.click(screen.getByRole('button', { name: 'Agregar a Materiales' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent(`Reemplazan las ${saved.estimates.length} que agregaste antes.`);
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }));

    await user.click(screen.getByRole('link', { name: 'Ver Materiales' }));
    const list = within(await screen.findByRole('region', { name: 'Tabla de materiales' }));
    const concrete = list.getAllByRole('row').find((row) => /Hormigón/.test(row.textContent ?? ''));
    expect(concrete).toBeDefined();
    expect(within(concrete as HTMLElement).getByText('Predimensionado')).toBeInTheDocument();
    expect(within(concrete as HTMLElement).getByText('G25')).toBeInTheDocument();
  });
});
