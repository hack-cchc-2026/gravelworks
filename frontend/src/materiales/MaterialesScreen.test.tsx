import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api/client';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { fixtureClient, PROJECT_ID } from '../itemizado/testData';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';
import { setMaterialesStore } from './store';

beforeEach(() => {
  localStorage.clear();
  setMaterialesStore(null);
});
afterEach(() => vi.restoreAllMocks());

/** The materials tab inside the project layout, as the app routes it. */
function open(client: ApiClient = fixtureClient(), projectId = PROJECT_ID) {
  renderApp(paths.materiales(projectId), { client });
  return userEvent.setup();
}

const card = (name: string) => {
  const heading = screen.getByRole('heading', { name, level: 3 });
  const item = heading.closest('li');
  if (!item) throw new Error(`no card ${name}`);
  return item;
};

const totalsTable = () => within(screen.getByRole('region', { name: 'Tabla de materiales' }));

const totalRow = (name: RegExp) => {
  const row = totalsTable()
    .getAllByRole('row')
    .find((r) => name.test(r.textContent ?? ''));
  if (!row) throw new Error(`no total ${String(name)}`);
  return row;
};

async function addMaterial(user: ReturnType<typeof userEvent.setup>, partida: string, material: { name: string; grade?: string; rate: string; unit?: string; base?: string }) {
  await user.click(screen.getByRole('button', { name: `Agregar material a ${partida}` }));
  const index = within(card(partida)).getAllByRole('textbox', { name: /^Material de / }).length;
  const which = `${partida}, material ${index}`;
  const name = screen.getByRole('textbox', { name: `Material de ${which}` });
  expect(name).toHaveFocus();
  // Pasted, not typed key by key: each key re-renders the whole list, which is slow under a loaded CI.
  await user.paste(material.name);
  if (material.grade) await fill(user, screen.getByRole('textbox', { name: `Grado de ${which}` }), material.grade);
  if (material.base) await user.selectOptions(screen.getByRole('combobox', { name: `Base de ${which}` }), material.base);
  if (material.unit) await user.selectOptions(screen.getByRole('combobox', { name: `Unidad de ${which}` }), material.unit);
  await fill(user, screen.getByRole('textbox', { name: `Rendimiento de ${which}` }), material.rate);
  return which;
}

async function fill(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) {
  await user.click(field);
  await user.paste(text);
}

describe('MaterialesScreen', () => {
  it('lists every condition with its quantities, and no materials yet', async () => {
    open();
    expect(await screen.findByRole('heading', { name: 'Muro perimetral', level: 3 })).toBeInTheDocument();
    expect(within(card('Muro perimetral')).getByText('100,00')).toBeInTheDocument();
    expect(within(card('Muro perimetral')).getByText('250,00')).toBeInTheDocument();
    // Cielo is not measured: its quantity is «—», never a number.
    expect(within(card('Cielo')).getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Agrega materiales en cada partida; aquí se suman.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Descargar CSV/ })).toBeDisabled();
  });

  it('declares a material and shows base quantity × rate, its total and its element', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    const which = await addMaterial(user, 'Radier', { name: 'Hormigón', grade: 'G25', rate: '0,1', unit: 'm³' });
    // 40,50 m² × 0,1 m³/m² = 4,05 m³.
    expect(within(card('Radier')).getByText('4,05')).toBeInTheDocument();
    expect(within(card('Radier')).getByText('m³/m²')).toBeInTheDocument();
    const row = totalRow(/Hormigón/);
    expect(within(row).getByText('G25')).toBeInTheDocument();
    // Fundaciones 4,05, the quantity and the total.
    expect(within(row).getAllByText('4,05')).toHaveLength(3);
    expect(within(within(row).getByRole('list', { name: 'Por elemento de Hormigón G25' })).getByText('Fundaciones')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: `Rendimiento de ${which}` })).toHaveValue('0,1');
  });

  it('adds the same material and grade across conditions, broken down by element', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    await addMaterial(user, 'Radier', { name: 'Malla', grade: 'C139', rate: '1', unit: 'm²' });
    await addMaterial(user, 'Muro perimetral', { name: 'malla ', grade: 'c139', rate: '1', unit: 'm²', base: 'surfaceAreaSingleSide.SM' });

    expect(totalsTable().getAllByRole('row').slice(1)).toHaveLength(1);
    const c139 = totalRow(/C139/i);
    expect(within(c139).getAllByText('290,50')).toHaveLength(2);
    const byElement = within(within(c139).getByRole('list', { name: /^Por elemento/ }));
    expect(byElement.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Fundaciones 40,50', 'Muros 250,00']);
  });

  it('keeps another grade of the same material on its own line', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    await addMaterial(user, 'Radier', { name: 'Malla', grade: 'C139', rate: '1', unit: 'm²' });
    await addMaterial(user, 'Muro perimetral', { name: 'Malla', grade: 'C188', rate: '1', unit: 'm²', base: 'surfaceAreaSingleSide.SM' });

    expect(totalsTable().getAllByRole('row').slice(1)).toHaveLength(2);
    expect(within(totalRow(/C139/)).getAllByText('40,50')).toHaveLength(3);
    expect(within(totalRow(/C188/)).getAllByText('250,00')).toHaveLength(3);
  });

  it('moves a condition to another element', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    await addMaterial(user, 'Radier', { name: 'Hormigón', grade: 'G20', rate: '0,1', unit: 'm³' });
    expect(screen.getByRole('combobox', { name: 'Elemento de Radier' })).toHaveValue('fundaciones');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Elemento de Radier' }), 'losas');
    const list = within(totalRow(/Hormigón/)).getByRole('list', { name: /^Por elemento/ });
    expect(list).toHaveTextContent('Losas 4,05');
    expect(list).not.toHaveTextContent('Fundaciones');
  });

  it('says «Falta especificar» without a grade, and specifies a finish by brand, model and colour', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    const which = await addMaterial(user, 'Radier', { name: 'Cerámica', rate: '1', unit: 'm²' });
    expect(within(totalRow(/Cerámica/)).getByText('Falta especificar')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: `Tipo de ${which}` }), 'terminacion');
    await user.type(screen.getByRole('textbox', { name: `Marca de ${which}` }), 'Cordillera');
    await user.type(screen.getByRole('textbox', { name: `Modelo de ${which}` }), 'Atenas');
    expect(within(totalRow(/Cerámica/)).getByText('Falta especificar')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: `Color de ${which}` }), 'Gris');
    expect(within(totalRow(/Cerámica/)).getByText('Cordillera · Atenas · Gris')).toBeInTheDocument();
    expect(screen.queryByText('Falta especificar')).not.toBeInTheDocument();
  });

  it('applies the waste of a material to its total', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    await addMaterial(user, 'Radier', { name: 'Arena', grade: 'Gruesa', rate: '1', unit: 'm²' });
    await user.type(screen.getByRole('textbox', { name: 'Pérdida de Arena Gruesa en m²' }), '10');
    const row = totalRow(/Arena/);
    expect(within(row).getAllByText('40,50')).toHaveLength(2);
    expect(within(row).getByText('44,55')).toBeInTheDocument();
  });

  it('refuses a waste over 100 % and keeps the total as it was', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    await addMaterial(user, 'Radier', { name: 'Cerámica', rate: '1', unit: 'm²' });
    await user.type(screen.getByRole('textbox', { name: 'Pérdida de Cerámica sin especificar en m²' }), '1000');
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe un número entre 0 y 100.');
    // "100" was valid on the way, so it was kept; "1000" was not saved.
    expect(within(totalRow(/Cerámica/)).getByText('81,00')).toBeInTheDocument();
  });

  it('shows «—» and the reason when a base is not measured, never a partial sum', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Cielo', level: 3 });
    await addMaterial(user, 'Radier', { name: 'Yeso', grade: 'ST', rate: '1', unit: 'm²' });
    await addMaterial(user, 'Cielo', { name: 'Yeso', grade: 'ST', rate: '1', unit: 'm²' });

    expect(within(card('Cielo')).getByText('Falta fijar la escala en A-102')).toHaveClass('gw-badge--warning');
    const row = totalRow(/Yeso/);
    // Otros (Cielo), the quantity and the total are «—»; Fundaciones (Radier) is measured and keeps its own.
    expect(within(row).getAllByText('—')).toHaveLength(3);
    expect(within(row).getAllByText('40,50')).toHaveLength(1);
    expect(within(row).getByText('Cielo: Falta fijar la escala en A-102')).toBeInTheDocument();
  });

  it('marks an incomplete material and leaves it out of the totals', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    await user.click(screen.getByRole('button', { name: 'Agregar material a Radier' }));
    await user.type(screen.getByRole('textbox', { name: 'Material de Radier, material 1' }), 'Hormigón');
    expect(within(card('Radier')).getByText('Falta el rendimiento')).toBeInTheDocument();
    expect(screen.getByText('1 material sin completar no suma.')).toBeInTheDocument();
    expect(screen.getByText('Agrega materiales en cada partida; aquí se suman.')).toBeInTheDocument();
  });

  it('asks before removing a material, and Cancelar keeps it', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    const which = await addMaterial(user, 'Radier', { name: 'Hormigón', rate: '0,1', unit: 'm³' });

    await user.click(screen.getByRole('button', { name: `Quitar ${which}` }));
    const confirm = screen.getByRole('alertdialog', { name: 'Quitar material' });
    expect(within(confirm).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('textbox', { name: `Material de ${which}` })).toHaveValue('Hormigón');
    expect(screen.getByRole('button', { name: `Quitar ${which}` })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: `Quitar ${which}` }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitar' }));
    expect(screen.queryByRole('textbox', { name: `Material de ${which}` })).not.toBeInTheDocument();
    expect(screen.getByText('Agrega materiales en cada partida; aquí se suman.')).toBeInTheDocument();
  });

  it('saves the materials in the browser', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    await addMaterial(user, 'Radier', { name: 'Hormigón', rate: '0,1', unit: 'm³' });
    expect(JSON.parse(localStorage.getItem(`gw:materiales:${PROJECT_ID}`) ?? '{}').items).toHaveLength(1);
  });

  it('puts «Descargar CSV» and the count of materials in the project head', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    const actions = within(screen.getByTestId('project-actions'));
    expect(actions.getByRole('button', { name: /Descargar CSV/ })).toBeDisabled();
    await addMaterial(user, 'Radier', { name: 'Hormigón', rate: '0,1', unit: 'm³' });
    expect(actions.getByRole('button', { name: /Descargar CSV/ })).toBeEnabled();
    expect(within(screen.getByTestId('project-note')).getByText('1 material en la obra.')).toBeInTheDocument();
  });

  it('downloads the CSV named after the project', async () => {
    const user = open();
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    await addMaterial(user, 'Radier', { name: 'Hormigón', rate: '0,1', unit: 'm³' });
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:x');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByRole('button', { name: /Descargar CSV/ }));
    expect(click).toHaveBeenCalledTimes(1);
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('sede-vecinal-pudahuel-materiales.csv');
    expect(createObjectURL.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
  });

  it('shows the empty state when the project has no conditions', async () => {
    open(fixtureClient({ listConditions: async () => [], listQuantities: async () => [] }));
    expect(await screen.findByRole('heading', { name: 'Todavía no hay partidas' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver las hojas' })).toHaveAttribute('href', `/projects/${PROJECT_ID}`);
  });

  it('shows the error by its code, never the server text, and retries', async () => {
    let fail = true;
    const raw = Object.assign(new Error('raw server text'), { code: 'internal', status: 500 });
    const user = open(
      fixtureClient({
        listConditions: async () => {
          if (fail) throw raw;
          return [];
        },
      }),
    );
    const alert = await screen.findByRole('alert');
    expect(alert).not.toHaveTextContent('raw server text');
    fail = false;
    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'Todavía no hay partidas' })).toBeInTheDocument();
  });

  it('with the sample building, lists its sixteen conditions with their measured quantities', async () => {
    open(createMockClient({ seed: true }), MOCK_SEED.buildingProjectId);
    expect(await screen.findByRole('heading', { name: 'Muro de hormigón e=20 cm', level: 3 }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 }).filter((h) => h.closest('li'))).toHaveLength(16);
    expect(within(card('Losa e=15 cm')).queryByText('—')).not.toBeInTheDocument();
  });
});
