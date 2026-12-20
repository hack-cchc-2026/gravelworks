import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_SEED, createMockClient } from '../api/mock';
import { paths } from '../app/paths';
import { setPriceStore } from '../itemizado/prices';
import { PAGES, PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { chooseFromMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { setSupersededStore } from './superseded';

const BUILDING = MOCK_SEED.buildingProjectId;
const [FLOOR_A, FLOOR_B, FOUNDATIONS] = MOCK_SEED.buildingPageIds;

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  setSupersededStore(null);
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const view = renderApp(paths.versiones(BUILDING));
  await screen.findByRole('table', { name: undefined }, { timeout: 5000 });
  return { ...view, user: userEvent.setup() };
}

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

const rowOf = (name: RegExp) => {
  const row = screen.getAllByRole('row').find((r) => name.test(r.textContent ?? ''));
  if (!row) throw new Error(`no row ${String(name)}`);
  return row;
};

describe('CompararScreen', () => {
  it('proposes the two revisions of the same sheet code, old one first', async () => {
    await open();
    expect(screen.getByRole('combobox', { name: 'Antes' })).toHaveValue(FLOOR_A);
    expect(screen.getByRole('combobox', { name: 'Después' })).toHaveValue(FLOOR_B);
  });

  it('shows the quantity before and after, the signed difference and the percentage', async () => {
    await open();
    const partition = rowOf(/Tabique e=10 cm · Largo/);
    expect(within(partition).getByText('52,30')).toBeInTheDocument();
    expect(within(partition).getByText('57,10')).toBeInTheDocument();
    expect(within(partition).getByText('+4,80')).toBeInTheDocument();
    expect(within(partition).getByText('+9,2 %')).toBeInTheDocument();

    const fixtures = rowOf(/Artefactos sanitarios/);
    expect(within(fixtures).getByText('24')).toBeInTheDocument();
    expect(within(fixtures).getByText('22')).toBeInTheDocument();
    expect(within(fixtures).getByText('-2')).toBeInTheDocument();
    expect(within(fixtures).getByText('Cambió')).toBeInTheDocument();
  });

  it('hides the rows without change until asked for all', async () => {
    const { user } = await open();
    expect(screen.queryByText(/Puertas/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Todas' }));
    expect(screen.getByText(/Puertas/)).toBeInTheDocument();
    expect(within(rowOf(/Puertas/)).queryByText('Cambió')).not.toBeInTheDocument();
  });

  it('shows the effect on the direct cost of the rows that have a price, and says which have none', async () => {
    const client = createMockClient({ seed: true });
    const tabique = (await client.listConditions(BUILDING)).find((c) => c.name.startsWith('Tabique'));
    localStorage.setItem(`gw:prices:${BUILDING}`, JSON.stringify({ prices: { [`${tabique?.id}|lineLength.LM`]: 10000 }, currency: 'CLP' }));
    renderApp(paths.versiones(BUILDING), { client });
    await screen.findByRole('table', {}, { timeout: 5000 });
    expect(within(rowOf(/Tabique e=10 cm · Largo/)).getByText('+$48.000')).toBeInTheDocument();
    expect(within(rowOf(/Efecto en costo directo/)).getByText('+$48.000')).toBeInTheDocument();
    expect(screen.getByText(/no tienen precio y no suman al efecto/)).toBeInTheDocument();
  });

  it('picks a row to highlight its partida in the plans, and picks it back off', async () => {
    const { user } = await open();
    const pick = screen.getByRole('button', { name: /Resaltar Artefactos sanitarios/ });
    expect(pick).toHaveAttribute('aria-pressed', 'false');
    await user.click(pick);
    expect(pick).toHaveAttribute('aria-pressed', 'true');
    await user.click(pick);
    expect(pick).toHaveAttribute('aria-pressed', 'false');
  });

  it('says to choose two different sheets when both are the same one', async () => {
    const { user } = await open();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Después' }), FLOOR_A);
    expect(await screen.findByText('Elige dos hojas distintas para compararlas.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Usar solo la versión nueva' })).toBeDisabled();
  });

  it('compares any two sheets, with a partida that appears or disappears told apart', async () => {
    const { user } = await open();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Después' }), FOUNDATIONS);
    await screen.findByRole('table');
    expect(within(rowOf(/Radier/)).getByText('Nueva')).toBeInTheDocument();
    expect(within(rowOf(/Losa/)).getByText('Eliminada')).toBeInTheDocument();
  });

  it('marks the old sheet as replaced and can take it back', async () => {
    const { user } = await open();
    const button = screen.getByRole('button', { name: 'Usar solo la versión nueva' });
    await user.click(button);

    expect(JSON.parse(localStorage.getItem(`gw:versiones:${BUILDING}`) ?? '{}')).toEqual({ superseded: [FLOOR_A] });
    expect(await screen.findByText('El itemizado no suma la hoja Antes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sumar ambas versiones' }));
    expect(JSON.parse(localStorage.getItem(`gw:versiones:${BUILDING}`) ?? '{}')).toEqual({ superseded: [] });
  });

  it('downloads the report of changes as CSV', async () => {
    const { user } = await open();
    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((made: Blob) => {
      blob = made;
      return 'blob:cambios';
    });
    URL.revokeObjectURL = vi.fn();
    let fileName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      fileName = this.download;
    });

    // The toggle of the versions stays visible; the download is in the ⋮ of the head.
    expect(within(screen.getByTestId('project-actions')).queryByRole('button', { name: 'Descargar CSV' })).not.toBeInTheDocument();
    await chooseFromMenu(user, 'Más acciones', 'Descargar CSV', screen.getByTestId('project-actions'));
    expect(fileName).toBe('edificio-las-araucarias-cambios.csv');
    const text = new TextDecoder().decode(await readBlob(blob as Blob));
    expect(text).toContain('Partida;Medida;Unidad;Antes;Después;Diferencia');
    expect(text).toContain('Artefactos sanitarios;Cantidad;un;24;22;-2;-8,3;;;Cambió');
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:cambios'));
  });

  it('asks for another sheet when the project has only one', async () => {
    renderApp(paths.versiones(PROJECT_ID), { client: fixtureClient({ listPages: async () => structuredClone(PAGES.slice(0, 1)) }) });
    expect(await screen.findByText('Sube la revisión nueva del plano para comparar versiones.', {}, { timeout: 5000 })).toBeInTheDocument();
  });
});
