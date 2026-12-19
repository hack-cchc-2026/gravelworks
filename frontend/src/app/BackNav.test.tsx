import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setSupersededStore } from '../comparar/superseded';
import { setPriceStore } from '../itemizado/prices';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { InAppHistory } from './inAppHistory';
import { paths } from './paths';

beforeEach(() => {
  localStorage.clear();
  setPriceStore(null);
  setSupersededStore(null);
});

describe('InAppHistory', () => {
  it('has nothing to go back to on the entry the person came in by', () => {
    const history = new InAppHistory();
    history.visit('a', 'POP');
    history.mark('a', '/projects');
    expect(history.stepsBack('a', '/projects')).toBeNull();
  });

  it('goes back one entry to another screen, and skips the entries of the same screen', () => {
    const history = new InAppHistory();
    history.visit('list', 'POP');
    history.visit('tab-1', 'PUSH');
    history.mark('tab-1', '/projects');
    history.visit('tab-2', 'PUSH');
    history.mark('tab-2', '/projects');
    history.visit('sheet', 'PUSH');
    history.mark('sheet', '/projects/p-1');

    expect(history.stepsBack('sheet', '/projects/p-1')).toBe(1);
    expect(history.stepsBack('tab-2', '/projects')).toBeNull(); // not the current entry
    history.visit('tab-2', 'POP');
    expect(history.stepsBack('tab-2', '/projects')).toBe(2);
  });

  it('forgets what was ahead after a new push, and starts over on an entry it never saw', () => {
    const history = new InAppHistory();
    history.visit('a', 'POP');
    history.visit('b', 'PUSH');
    history.visit('a', 'POP');
    history.visit('c', 'PUSH');
    expect(history.stepsBack('c', '/x')).toBe(1);
    history.visit('b', 'POP');
    expect(history.stepsBack('b', '/x')).toBeNull();
  });

  it('follows a replace on the same entry and ignores a repeated visit', () => {
    const history = new InAppHistory();
    history.visit('root', 'POP');
    history.visit('list', 'REPLACE');
    history.visit('sheet', 'PUSH');
    history.visit('sheet', 'PUSH');
    expect(history.stepsBack('sheet', '/x')).toBe(1);
    history.visit('list', 'POP');
    expect(history.stepsBack('list', '/x')).toBeNull();
  });
});

describe('BackNav', () => {
  async function openItemizado() {
    const view = renderApp(paths.itemizado(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('table');
    return { ...view, user: userEvent.setup() };
  }

  it('goes back to the itemizado that opened a sheet, not to the sheets', async () => {
    const { router, user } = await openItemizado();
    const radier = screen.getAllByRole('row').find((row) => row.textContent?.includes('Radier')) as HTMLElement;
    await user.click(within(radier).getByRole('link', { name: /A-101/ }));
    const back = await screen.findByRole('link', { name: 'Volver a las hojas' });
    expect(back).toHaveAttribute('href', paths.project(PROJECT_ID));

    await user.click(back);
    await waitFor(() => expect(router.state.location.pathname).toBe(paths.itemizado(PROJECT_ID)));
    expect(router.state.historyAction).toBe('POP');
  });

  it('goes to its own target when the screen was opened directly', async () => {
    const { router, user } = await openItemizado();
    await user.click(screen.getByRole('link', { name: 'Volver a proyectos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(paths.projects()));
    expect(router.state.historyAction).toBe('PUSH');
  });

  it('skips the other tabs of the project and goes back to the screen before them', async () => {
    const { router, user } = await openItemizado();
    await act(() => router.navigate(paths.projects()));
    await act(() => router.navigate(paths.project(PROJECT_ID)));
    await act(() => router.navigate(paths.itemizado(PROJECT_ID)));
    await screen.findByRole('table');

    await user.click(screen.getByRole('link', { name: 'Volver a proyectos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(paths.projects()));
    expect(router.state.historyAction).toBe('POP');
    // Back on the list: one more step back is the itemizado opened first.
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe(paths.itemizado(PROJECT_ID));
  });

  it('leaves a click with a modifier to the link', async () => {
    const { router } = await openItemizado();
    await act(() => router.navigate(paths.projects()));
    await act(() => router.navigate(paths.itemizado(PROJECT_ID)));
    await screen.findByRole('table');
    const back = screen.getByRole('link', { name: 'Volver a proyectos' });
    fireEvent.click(back, { ctrlKey: true });
    fireEvent.click(back, { button: 1 });
    await act(() => Promise.resolve());
    expect(router.state.location.pathname).toBe(paths.itemizado(PROJECT_ID));
  });
});
