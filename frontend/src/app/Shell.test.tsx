import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { paths } from './paths';
import { COMPACT_BAR_QUERY } from './useMediaQuery';

const tools = () => screen.getByRole('banner').querySelector('.gw-shell__tools') as HTMLElement;

describe('Shell top bar', () => {
  it('shows no «Preguntar» and keeps no place for it on the views without the assistant', async () => {
    renderApp(paths.projects(), { client: fixtureClient() });
    await screen.findByRole('heading', { name: 'Proyectos' });

    expect(screen.queryByRole('button', { name: 'Preguntar' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('assistant_toggle')).not.toBeInTheDocument();
    // No invisible placeholder either: nothing in the bar carries the text.
    expect(tools()).not.toHaveTextContent('Preguntar');
    expect(tools().querySelector('[aria-hidden="true"].gw-btn')).toBeNull();
  });

  it('puts «Preguntar» before the search and the help in the editor', async () => {
    const { unmount } = renderApp(paths.projects(), { client: fixtureClient() });
    await screen.findByRole('heading', { name: 'Proyectos' });
    const childrenOutside = [...tools().children].map((child) => child.className);
    unmount();

    renderApp(paths.page(PROJECT_ID, 'pg-101'), { client: fixtureClient() });
    const ask = await screen.findByTestId('assistant_toggle', {}, { timeout: 5000 });
    expect(tools().firstElementChild).toBe(ask);
    // The rest of the bar is the same, in the same order: «Preguntar» is the only addition.
    const childrenInEditor = [...tools().children].map((child) => child.className);
    expect(childrenInEditor.slice(1)).toEqual(childrenOutside);
  });
});

/** A viewport as wide as `compact` says: only the compact bar's query answers to it (jsdom has no matchMedia). */
function stubViewport(compact: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: compact && query === COMPACT_BAR_QUERY,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

const searchField = () => screen.queryByRole('combobox', { name: 'Buscar proyectos, hojas y partidas' });

describe('Shell top bar on a phone-wide viewport', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('folds the search into a «Buscar» button that unfolds it, and Escape gives the focus back', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    renderApp(paths.projects(), { client: fixtureClient() });
    await screen.findByRole('heading', { name: 'Proyectos' });

    const toggle = screen.getByRole('button', { name: 'Buscar' });
    expect(tools()).toContainElement(toggle);
    expect(searchField()).not.toBeInTheDocument();

    await user.click(toggle);
    expect(searchField()).toHaveFocus();
    await user.keyboard('Torre');
    expect(searchField()).toHaveValue('Torre');

    await user.keyboard('{Escape}');
    expect(searchField()).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();

    // Unfolded again, it starts empty; «Cerrar la búsqueda» also folds it back to the button.
    await user.click(toggle);
    expect(searchField()).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Cerrar la búsqueda' }));
    expect(searchField()).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it('folds the search, cleared, when the focus leaves it', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    renderApp(paths.projects(), { client: fixtureClient() });
    await screen.findByRole('heading', { name: 'Proyectos' });

    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await user.keyboard('Torre');
    await user.click(screen.getByRole('heading', { name: 'Proyectos' }));
    expect(searchField()).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    expect(searchField()).toHaveValue('');
  });

  it('«/» unfolds the search and focuses its field', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    renderApp(paths.projects(), { client: fixtureClient() });
    await screen.findByRole('heading', { name: 'Proyectos' });

    await user.keyboard('/');
    expect(searchField()).toHaveFocus();
    expect(searchField()).toHaveValue('');
  });

  it('keeps «Preguntar» named by its aria-label when only its icon shows', async () => {
    stubViewport(true);
    renderApp(paths.page(PROJECT_ID, 'pg-101'), { client: fixtureClient() });
    const ask = await screen.findByRole('button', { name: 'Preguntar' }, { timeout: 5000 });
    expect(ask).toHaveAttribute('aria-label', 'Preguntar');
  });

  it('keeps the search field in the bar on a wide viewport', async () => {
    stubViewport(false);
    renderApp(paths.projects(), { client: fixtureClient() });
    await screen.findByRole('heading', { name: 'Proyectos' });

    expect(searchField()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buscar' })).not.toBeInTheDocument();
  });
});
