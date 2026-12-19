import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../../api/client';
import { createMockClient } from '../../api/mock';
import { simulateMeasurements } from '../../api/mockQuantities';
import type { Page, Shape } from '../../api/types';
import { paths } from '../../app/paths';
import { optionsOf } from '../../test/menus';
import { renderApp } from '../../test/utils';
import { CONDITIONS, MURO_SHAPE, PILAR_SHAPE, PROJECT_ID, RADIER_SHAPE, makePage } from '../fixtures';
import type { Solid } from '../geometry';
import { createLocalStorageLevelsStore, getLevelsStore, setLevelsStore } from './store';
import type { Level } from './types';

// jsdom has no WebGL: the scene is replaced by a div that says what it was asked to draw.
vi.mock('../Vista3DScene', () => ({
  Vista3DScene: (props: { solids: Solid[]; showFloor: boolean; sheet: unknown }) => (
    <div data-testid="escena" data-floor={String(props.showFloor)} data-sheet={String(props.sheet)} data-solids={props.solids.map((solid) => solid.id).join(',')} />
  ),
}));

const downloads = vi.hoisted(() => ({ names: [] as string[] }));
vi.mock('../recording', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../recording')>()),
  downloadBlob: (_blob: Blob, name: string) => {
    downloads.names.push(name);
  },
}));

const FIRST = makePage({ id: 'pg-1', name: 'A-101 Planta primer nivel', page_number: 1 });
const SECOND = makePage({ id: 'pg-2', name: 'A-102 Planta segundo nivel', page_number: 2 });
const ELEVATIONS = makePage({ id: 'pg-3', name: 'A-201 Elevaciones', page_number: 3 });
const PAGES: Page[] = [FIRST, SECOND, ELEVATIONS];
const shapesOf = (page: Page): Shape[] => (page.id === 'pg-3' ? [] : [MURO_SHAPE, RADIER_SHAPE, PILAR_SHAPE].map((shape) => ({ ...shape, page_id: page.id })));

function client(): ApiClient {
  return {
    ...createMockClient(),
    getProject: async () => ({ id: PROJECT_ID, name: 'Edificio Pudahuel', created_at: '2026-12-18T15:00:00Z' }),
    listPages: async () => structuredClone(PAGES),
    listConditions: async () => structuredClone(CONDITIONS),
    getTakeoff: async (pageId) => {
      const page = PAGES.find((item) => item.id === pageId) as Page;
      const shapes = shapesOf(page);
      const measurements = CONDITIONS.flatMap((condition) => simulateMeasurements(page, condition, shapes.filter((shape) => shape.condition_id === condition.id)));
      return { page, shapes, measurements };
    },
  };
}

async function openBuilding() {
  const user = userEvent.setup();
  renderApp(paths.vista3d(PROJECT_ID), { client: client() });
  await user.click(await screen.findByRole('button', { name: 'Edificio' }));
  return user;
}

beforeEach(() => {
  setLevelsStore(createLocalStorageLevelsStore(null));
});

afterEach(() => {
  setLevelsStore(null);
  downloads.names.length = 0;
});

describe('Edificio in the 3D view', () => {
  it('starts on one sheet, as before', async () => {
    renderApp(paths.vista3d(PROJECT_ID), { client: client() });
    expect(await screen.findByRole('button', { name: 'Hoja' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('complementary', { name: 'Partidas de la hoja' })).toBeInTheDocument();
  });

  it('opens the building from a link with ?vista=edificio', async () => {
    renderApp(`${paths.vista3d(PROJECT_ID)}?vista=edificio`, { client: client() });
    expect(await screen.findByRole('button', { name: 'Edificio' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('complementary', { name: 'Niveles y partidas del edificio' })).toBeInTheDocument();
  });

  it('without levels says how to make them, and «Sugerir niveles» makes one per floor plan', async () => {
    const user = await openBuilding();
    const side = await screen.findByRole('complementary', { name: 'Niveles y partidas del edificio' });
    expect(within(side).getByText(/Todavía no hay niveles/)).toBeInTheDocument();
    expect(screen.getByText(/Arma los niveles del edificio/)).toBeInTheDocument();

    await user.click(within(side).getByRole('button', { name: 'Sugerir niveles' }));
    expect(within(side).getByText('Primer nivel')).toBeInTheDocument();
    expect(within(side).getByText('Segundo nivel')).toBeInTheDocument();
    expect(within(side).getByText(/A-102 Planta segundo nivel · cota 2,50 m/)).toBeInTheDocument();
    expect(getLevelsStore().get(PROJECT_ID).levels).toHaveLength(2);

    const scene = await screen.findByTestId('escena');
    const ids = scene.dataset.solids?.split(',') ?? [];
    // Two stretches of wall, the slab and the pilar on each level, with the id of its level.
    expect(ids).toHaveLength(8);
    expect(new Set(ids.map((id) => id.split(':')[0])).size).toBe(2);
    // No single sheet lies under a building.
    expect(scene.dataset.floor).toBe('false');
    expect(scene.dataset.sheet).toBe('null');
    expect((await optionsOf(user)).getByRole('checkbox', { name: 'Plano de piso' })).toBeDisabled();
  });

  it('adds up what the backend measured on every level', async () => {
    const levels: Level[] = [
      { id: 'n1', name: 'Primer nivel', pageId: 'pg-1', zone: null, refs: [], elevation: 0, conditionIds: null },
      { id: 'n2', name: 'Segundo nivel', pageId: 'pg-2', zone: null, refs: [], elevation: 3.048, conditionIds: null },
    ];
    getLevelsStore().set(PROJECT_ID, { levels });
    await openBuilding();
    const side = await screen.findByRole('complementary', { name: 'Niveles y partidas del edificio' });
    // 22,86 m of wall on each sheet.
    expect(await within(side).findByText('45,72')).toBeInTheDocument();
    expect(within(side).getByText(/una hoja partida en zonas, una sola vez/)).toBeInTheDocument();
    expect(within(side).getByText(/Sin cubierta medida/)).toBeInTheDocument();
  });

  it('lifts a level of one partida at its own elevation and says which partida it takes', async () => {
    const levels: Level[] = [
      { id: 'n1', name: 'Primer nivel', pageId: 'pg-1', zone: null, refs: [], elevation: 0, conditionIds: null },
      { id: 'n2', name: 'Cubierta', pageId: 'pg-1', zone: null, refs: [], elevation: 3.2, conditionIds: ['c-radier'] },
    ];
    getLevelsStore().set(PROJECT_ID, { levels });
    await openBuilding();
    const side = await screen.findByRole('complementary', { name: 'Niveles y partidas del edificio' });
    expect(await within(side).findByText(/solo Radier/)).toBeInTheDocument();
    const solids = (await screen.findByTestId('escena')).dataset.solids?.split(',') ?? [];
    expect(solids.filter((id) => id.startsWith('n2:'))).toEqual(['n2:s-radier']);
    expect(solids.some((id) => id === 'n1:s-radier')).toBe(false);
    expect(within(side).getByText(/Cubierta queda 15 cm sobre los muros de Primer nivel/)).toBeInTheDocument();
  });

  it('orders and removes levels', async () => {
    const user = await openBuilding();
    const side = await screen.findByRole('complementary', { name: 'Niveles y partidas del edificio' });
    await user.click(within(side).getByRole('button', { name: 'Sugerir niveles' }));
    await user.click(within(side).getByRole('button', { name: 'Bajar Primer nivel en la lista' }));
    expect(getLevelsStore().get(PROJECT_ID).levels.map((level) => level.name)).toEqual(['Segundo nivel', 'Primer nivel']);
    await user.click(within(side).getByRole('button', { name: 'Quitar Segundo nivel' }));
    expect(getLevelsStore().get(PROJECT_ID).levels.map((level) => level.name)).toEqual(['Primer nivel']);
  });

  it('edits a level in its dialog: name and elevation, saved only with «Guardar»', async () => {
    getLevelsStore().set(PROJECT_ID, { levels: [{ id: 'n1', name: 'Primer nivel', pageId: 'pg-1', zone: null, refs: [], elevation: 0, conditionIds: null }] });
    const user = await openBuilding();
    await user.click(await screen.findByRole('button', { name: 'Editar Primer nivel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar Primer nivel' });
    const elevation = within(dialog).getByRole('textbox', { name: 'Cota del piso (m)' });
    await user.clear(elevation);
    await user.type(elevation, '2,4');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(getLevelsStore().get(PROJECT_ID).levels[0].elevation).toBe(2.4);
  });

  it('downloads the maqueta of the whole building, named «edificio»', async () => {
    getLevelsStore().set(PROJECT_ID, {
      levels: [
        { id: 'n1', name: 'Primer nivel', pageId: 'pg-1', zone: null, refs: [], elevation: 0, conditionIds: null },
        { id: 'n2', name: 'Segundo nivel', pageId: 'pg-2', zone: null, refs: [], elevation: 3.048, conditionIds: null },
      ],
    });
    const user = await openBuilding();
    const head = await screen.findByTestId('project-actions');
    const stl = await within(head).findByRole('button', { name: 'Maqueta imprimible (STL)' });
    await waitFor(() => expect(stl).toHaveAttribute('aria-disabled', 'false'));
    expect(stl).toHaveAttribute('title', expect.stringContaining('Sin cubierta medida'));
    await user.click(stl);
    expect(downloads.names[0]).toMatch(/^edificio-pudahuel-edificio-maqueta-1-\d+\.stl$/);
    expect(within(head).getByRole('status')).toHaveTextContent('Sin cubierta medida.');
  });
});
