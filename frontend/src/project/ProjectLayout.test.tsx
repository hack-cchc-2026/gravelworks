import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { networkError } from '../api/errors';
import { paths } from '../app/paths';
import { setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
});

const tabs = () => screen.getByRole('navigation', { name: 'Secciones del proyecto' });
const actions = () => screen.getByTestId('project-actions');
const note = () => screen.getByTestId('project-note');
const title = () => screen.findByRole('heading', { level: 1, name: 'Sede vecinal Pudahuel' }, { timeout: 5000 });
const goToStage = (name: string) => act(() => userEvent.setup().click(screen.getByRole('button', { name })));

describe('ProjectLayout', () => {
  it('keeps the same head and tabs while the tab changes', async () => {
    const { router } = renderApp(paths.project(PROJECT_ID), { client: fixtureClient() });
    const h1 = await title();
    const nav = tabs();
    const back = screen.getByRole('link', { name: 'Volver a proyectos' });

    await goToStage('Presupuestar');
    await screen.findByRole('table', {}, { timeout: 5000 });
    await goToStage('Licitar');
    // Licitar opens on Gestión, its first tab; Pendientes is one tab away.
    await screen.findByRole('heading', { level: 2, name: 'Fechas clave' }, { timeout: 5000 });
    await act(() => userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Pendientes' })));
    await screen.findByRole('list', { name: 'Pendientes' });
    await goToStage('Medir');
    await screen.findByRole('list', { name: 'Hojas' });

    expect(router.state.location.pathname).toBe(paths.project(PROJECT_ID));
    // The very same DOM nodes: nothing was mounted again.
    expect(screen.getByRole('heading', { level: 1 })).toBe(h1);
    expect(tabs()).toBe(nav);
    expect(screen.getByRole('link', { name: 'Volver a proyectos' })).toBe(back);
  });

  it('shows each tab in the actions slot of the head and removes it when the tab is left', async () => {
    renderApp(paths.project(PROJECT_ID), { client: fixtureClient() });
    await title();
    // One visible action per head; the rest is in its ⋮ («Más acciones»).
    expect(await within(actions()).findByRole('button', { name: 'Subir planos' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Más acciones' })).toHaveAttribute('aria-haspopup', 'menu');
    expect(within(actions()).queryByRole('button', { name: 'Exportar' })).not.toBeInTheDocument();

    await goToStage('Presupuestar');
    await screen.findByRole('table', {}, { timeout: 5000 });
    expect(within(actions()).getByRole('group', { name: 'Moneda' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Descargar' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Más acciones' })).toBeInTheDocument();
    expect(within(actions()).queryByRole('button', { name: 'Subir planos' })).not.toBeInTheDocument();

    await goToStage('Licitar');
    // Licitar opens on Gestión, its first tab; Pendientes is one tab away.
    await screen.findByRole('heading', { level: 2, name: 'Fechas clave' }, { timeout: 5000 });
    await act(() => userEvent.setup().click(within(tabs()).getByRole('link', { name: 'Pendientes' })));
    await screen.findByRole('list', { name: 'Pendientes' });
    expect(within(actions()).getByRole('button', { name: 'Copiar' })).toBeInTheDocument();
    expect(within(actions()).getByRole('button', { name: 'Más acciones' })).toBeInTheDocument();
    expect(within(actions()).queryByRole('group', { name: 'Moneda' })).not.toBeInTheDocument();
  });

  it('shows the note of the tab at the right of the tabs', async () => {
    renderApp(paths.pendientes(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('list', { name: 'Pendientes' }, { timeout: 5000 });
    expect(note()).toHaveTextContent(/pendiente/);

    await goToStage('Presupuestar');
    await screen.findByRole('table', {}, { timeout: 5000 });
    // The itemizado has no note: the note of the previous tab goes away with it.
    expect(note()).toBeEmptyDOMElement();
  });

  it('does not wrap the editor of a sheet: it is full screen, without head, tabs or slots', async () => {
    renderApp(paths.page(PROJECT_ID, 'pg-101'), { client: fixtureClient() });
    expect(await screen.findByRole('button', { name: 'Preguntar' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByTestId('project-actions')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Secciones del proyecto' })).not.toBeInTheDocument();
  });

  it('shows the error with a retry and keeps the head when the project does not load', async () => {
    renderApp(paths.itemizado(PROJECT_ID), {
      client: fixtureClient({
        getProject: async () => {
          throw networkError();
        },
      }),
    });
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent('No se pudo conectar con el servidor.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(tabs()).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a proyectos' })).toBeInTheDocument();
  });
});
