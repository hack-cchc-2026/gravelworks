import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../app/paths';
import { setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});

const tabs = () => screen.getByRole('navigation', { name: 'Secciones del proyecto' });
const stages = () => screen.getByRole('group', { name: 'Etapas del proyecto' });

describe('ProjectTabs', () => {
  it('marks Hojas on the project and moves to the itemizado', async () => {
    const { router } = renderApp(paths.project(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });

    expect(within(tabs()).getByRole('link', { name: 'Hojas' })).toHaveAttribute('aria-current', 'page');
    // Itemizado is in another stage: the tabs of Medir do not list it.
    expect(within(tabs()).queryByRole('link', { name: 'Itemizado' })).not.toBeInTheDocument();

    await userEvent.setup().click(within(stages()).getByRole('button', { name: 'Presupuestar' }));
    await screen.findByRole('table', {}, { timeout: 5000 });
    expect(router.state.location.pathname).toBe(paths.itemizado(PROJECT_ID));
    expect(within(tabs()).getByRole('link', { name: 'Itemizado' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs()).queryByRole('link', { name: 'Hojas' })).not.toBeInTheDocument();
  });

  it('lists Gestión, Pendientes, Versiones and Cotizaciones in Licitar and opens them', async () => {
    const { router } = renderApp(paths.pendientes(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('list', { name: 'Pendientes' }, { timeout: 5000 });
    expect(within(tabs()).getAllByRole('link').map((link) => link.textContent)).toEqual(['Gestión', 'Entregables', 'Norma', 'Pendientes', 'Revisión', 'Versiones', 'Cotizaciones']);

    await act(() => userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Versiones' })));
    expect(router.state.location.pathname).toBe(paths.versiones(PROJECT_ID));
    expect(within(tabs()).getByRole('link', { name: 'Versiones' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs()).getByRole('link', { name: 'Pendientes' })).not.toHaveAttribute('aria-current');
  });

  it('opens Materiales from the group Costos and marks both', async () => {
    const { router } = renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table', {}, { timeout: 5000 });
    expect(within(tabs()).getAllByRole('link').map((link) => link.textContent)).toEqual(['Itemizado', 'Costos', 'Presupuesto', 'Propuesta']);
    // The itemizado is a group of its own: no second row.
    expect(screen.queryByRole('navigation', { name: /^Vistas de/ })).not.toBeInTheDocument();

    await act(() => userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Costos' })));
    expect(router.state.location.pathname).toBe(paths.precios(PROJECT_ID));
    const costos = () => screen.getByRole('navigation', { name: 'Vistas de Costos' });
    expect(within(costos()).getAllByRole('link').map((link) => link.textContent)).toEqual(['Precios unitarios', 'Materiales', 'Gastos generales']);

    await act(() => userEvent.setup().click(within(costos()).getByRole('link', { name: 'Materiales' })));
    await screen.findByRole('heading', { name: 'Por partida' }, { timeout: 5000 });
    expect(router.state.location.pathname).toBe(paths.materiales(PROJECT_ID));
    expect(within(costos()).getByRole('link', { name: 'Materiales' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs()).getByRole('link', { name: 'Costos' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs()).getByRole('link', { name: 'Itemizado' })).not.toHaveAttribute('aria-current');
  });

  it('marks the group Propuesta on Notas and lists its two views', async () => {
    renderApp(paths.notas(PROJECT_ID), { client: fixtureClient() });
    const propuesta = await screen.findByRole('navigation', { name: 'Vistas de Propuesta' }, { timeout: 5000 });
    expect(within(propuesta).getAllByRole('link').map((link) => link.textContent)).toEqual(['Propuesta', 'Notas']);
    expect(within(propuesta).getByRole('link', { name: 'Notas' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs()).getByRole('link', { name: 'Propuesta' })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the project name as the title of the itemizado and goes back to the projects', async () => {
    const { router } = renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    expect(await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 })).toBeInTheDocument();

    await act(() => userEvent.setup().click(screen.getByRole('link', { name: 'Volver a proyectos' })));
    expect(router.state.location.pathname).toBe(paths.projects());
  });
});
