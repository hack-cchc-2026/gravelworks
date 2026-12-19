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

  it('opens Materiales from the tabs and marks it', async () => {
    const { router } = renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table', {}, { timeout: 5000 });

    await act(() => userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Materiales' })));
    await screen.findByRole('heading', { name: 'Por partida' }, { timeout: 5000 });
    expect(router.state.location.pathname).toBe(paths.materiales(PROJECT_ID));
    expect(within(tabs()).getByRole('link', { name: 'Materiales' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs()).getByRole('link', { name: 'Itemizado' })).not.toHaveAttribute('aria-current');
  });

  it('keeps the project name as the title of the itemizado and goes back to the projects', async () => {
    const { router } = renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    expect(await screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 })).toBeInTheDocument();

    await act(() => userEvent.setup().click(screen.getByRole('link', { name: 'Volver a proyectos' })));
    expect(router.state.location.pathname).toBe(paths.projects());
  });
});
