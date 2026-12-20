import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { COMPACT_BAR_QUERY } from '../app/useMediaQuery';
import { openMenu } from '../test/menus';
import { renderApp } from '../test/utils';
import { resetCapasStore } from './store';

// jsdom has no WebGL: the scene says what it was asked to draw.
vi.mock('../vista3d/Vista3DScene', () => ({
  Vista3DScene: (props: { solids: { id: string }[]; runs?: { id: string; discipline: string; height: number }[] }) => (
    <div data-testid="escena" data-solids={props.solids.length} data-runs={props.runs?.length ?? 0} data-run-height={props.runs?.[0]?.height ?? ''} />
  ),
}));

const project = MOCK_SEED.buildingProjectId;
const floorB = MOCK_SEED.buildingPageIds[1];

beforeEach(() => {
  localStorage.clear();
  resetCapasStore();
});

describe('Capas in the editor', () => {
  it('lists the sheets of the same level with their specialty, and the cruce with what cannot be verified', async () => {
    renderApp(paths.page(project, floorB), { client: createMockClient({ seed: true }) });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Capas' }));
    const panel = await screen.findByRole('dialog', { name: 'Capas' });
    expect(within(panel).getByRole('combobox', { name: 'Especialidad de esta hoja' })).toHaveValue('arquitectura');
    // Every layer says its specialty in words, not only in colour.
    for (const label of ['Eléctrica', 'Sanitaria', 'Pavimentación y urbanización']) expect(within(panel).getAllByText(label).length).toBeGreaterThan(0);
    expect(within(panel).getByRole('checkbox', { name: /Mostrar ELE-101/ })).toBeChecked();
    await user.click(within(panel).getByRole('checkbox', { name: /Mostrar ELE-101/ }));
    expect(within(panel).getByRole('checkbox', { name: /Mostrar ELE-101/ })).not.toBeChecked();
    expect(JSON.parse(localStorage.getItem(`gw:capas:${project}`) as string).sheets[MOCK_SEED.layerPageIds[0]].visible).toBe(false);

    const findings = await within(panel).findByRole('list', { name: 'Descuadres' });
    expect(within(findings).getAllByRole('listitem')).toHaveLength(3);
    const rules = within(panel).getByRole('list', { name: 'Reglas del cruce' });
    expect(within(rules).getAllByText(/No verificable con estas hojas/)).toHaveLength(2);
  });

  it('asks before taking an alignment away', async () => {
    localStorage.setItem(`gw:capas:${project}`, JSON.stringify({ sheets: { [MOCK_SEED.layerPageIds[0]]: { refs: [{ layer: { x: 0.1, y: 0.1 }, base: { x: 0.1, y: 0.1 } }, { layer: { x: 0.8, y: 0.8 }, base: { x: 0.8, y: 0.8 } }] } }, heights: {} }));
    renderApp(paths.page(project, floorB), { client: createMockClient({ seed: true }) });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Capas' }));
    const panel = await screen.findByRole('dialog', { name: 'Capas' });
    await user.click(within(panel).getByRole('button', { name: 'Quitar alineación' }));
    expect(within(panel).getByRole('alertdialog', { name: 'Quitar la alineación' })).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Conservar' }));
    expect(JSON.parse(localStorage.getItem(`gw:capas:${project}`) as string).sheets[MOCK_SEED.layerPageIds[0]].refs).toHaveLength(2);
    await user.click(within(panel).getByRole('button', { name: 'Quitar alineación' }));
    await user.click(within(panel).getByRole('button', { name: 'Quitar' }));
    expect(JSON.parse(localStorage.getItem(`gw:capas:${project}`) as string).sheets[MOCK_SEED.layerPageIds[0]].refs).toEqual([]);
  });
});

describe('Itemizado by specialty', () => {
  it('groups the partidas by the sheet where they were measured and filters by specialty', async () => {
    renderApp(paths.itemizado(project), { client: createMockClient({ seed: true }) });
    const user = userEvent.setup();
    // The seed also has the itemizado of a tender, which the screen shows first: the manual takeoff is one click away.
    await user.click(await screen.findByRole('button', { name: 'Mediciones manuales' }));
    const filter = await screen.findByRole('group', { name: 'Especialidad' });
    const table = await screen.findByRole('table');
    await waitFor(() => expect(within(table).getByText(/Eléctrica · 3 partidas/)).toBeInTheDocument());
    expect(within(table).getByText(/Sanitaria · 3 partidas/)).toBeInTheDocument();
    expect(within(table).getByText('Canalización eléctrica PVC 20 mm')).toBeInTheDocument();

    await user.click(within(filter).getByRole('button', { name: 'Eléctrica' }));
    expect(within(table).getByText('Canalización eléctrica PVC 20 mm')).toBeInTheDocument();
    expect(within(table).queryByText('Muro de hormigón e=20 cm')).not.toBeInTheDocument();
    expect(within(filter).getByRole('button', { name: 'Eléctrica' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('3D filter by specialty', () => {
  it('draws the runs of the installations and the filter hides or keeps them', async () => {
    renderApp(`${paths.vista3d(project, floorB)}`, { client: createMockClient({ seed: true }) });
    const user = userEvent.setup();
    const scene = await screen.findByTestId('escena');
    // The filter lives in «Opciones», so the bar keeps its one row.
    await user.click(await screen.findByRole('button', { name: /Opciones/ }));
    const filter = await screen.findByRole('group', { name: 'Especialidad' });
    await waitFor(() => expect(Number(screen.getByTestId('escena').getAttribute('data-runs'))).toBeGreaterThan(0));
    const solids = Number(scene.getAttribute('data-solids'));
    expect(solids).toBeGreaterThan(0);
    expect(within(filter).getAllByRole('button').map((b) => b.textContent)).toEqual(['Todo', 'Arquitectura', 'Instalaciones']);

    await user.click(within(filter).getByRole('button', { name: 'Instalaciones' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-solids', '0');
    expect(Number(screen.getByTestId('escena').getAttribute('data-runs'))).toBeGreaterThan(0);
    await user.click(within(filter).getByRole('button', { name: 'Arquitectura' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-runs', '0');
    expect(Number(screen.getByTestId('escena').getAttribute('data-solids'))).toBe(solids);
  });

  it('on a phone, where there is no «Opciones», the filter is in the ⋮ of the head', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === COMPACT_BAR_QUERY, media: query, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
    renderApp(paths.vista3d(project, floorB), { client: createMockClient({ seed: true }) });
    const user = userEvent.setup();
    await waitFor(() => expect(Number(screen.getByTestId('escena').getAttribute('data-runs'))).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: /Opciones/ })).not.toBeInTheDocument();
    const menu = await openMenu(user, 'Más acciones', screen.getByTestId('project-actions'));
    await user.click(within(menu).getByRole('menuitem', { name: 'Ver solo Instalaciones' }));
    expect(screen.getByTestId('escena')).toHaveAttribute('data-solids', '0');
    vi.unstubAllGlobals();
  });

  it('lets the typical height of an installation be edited', async () => {
    renderApp(paths.vista3d(project, floorB), { client: createMockClient({ seed: true }) });
    const input = await screen.findByRole('spinbutton', { name: 'Altura de Eléctrica en metros' });
    expect(input).toHaveValue(2.3);
    fireEvent.change(input, { target: { value: '2.6' } });
    await waitFor(() => expect(Number(screen.getByTestId('escena').getAttribute('data-run-height'))).toBeCloseTo(2.6));
    expect(JSON.parse(localStorage.getItem(`gw:capas:${project}`) as string).heights.electrica).toBeCloseTo(2.6);
  });
});
