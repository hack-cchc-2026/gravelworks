import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { paths } from './paths';

const tools = () => screen.getByRole('banner').querySelector('.gw-shell__tools') as HTMLElement;

describe('Shell top bar', () => {
  it('reserves the place of «Preguntar» on the views that do not have it', async () => {
    renderApp(paths.projects(), { client: fixtureClient() });
    await screen.findByRole('heading', { name: 'Proyectos' });

    const space = screen.getByTestId('assistant_toggle_space');
    expect(space).toHaveAttribute('aria-hidden', 'true');
    // Not a control: no button role and nothing to focus.
    expect(space.tagName).not.toBe('BUTTON');
    expect(space).not.toHaveAttribute('tabindex');
    expect(screen.queryByRole('button', { name: 'Preguntar' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('assistant_toggle')).not.toBeInTheDocument();
  });

  it('puts «Preguntar» in the same place in the editor, before the search and the help', async () => {
    const { unmount } = renderApp(paths.projects(), { client: fixtureClient() });
    await screen.findByRole('heading', { name: 'Proyectos' });
    const childrenOutside = [...tools().children].map((child) => child.className);
    unmount();

    renderApp(paths.page(PROJECT_ID, 'pg-101'), { client: fixtureClient() });
    const ask = await screen.findByTestId('assistant_toggle', {}, { timeout: 5000 });
    expect(screen.queryByTestId('assistant_toggle_space')).not.toBeInTheDocument();
    expect(tools().firstElementChild).toBe(ask);
    // Same number of items in the same order: the search and the help do not move.
    const childrenInEditor = [...tools().children].map((child) => child.className);
    expect(childrenInEditor.slice(1)).toEqual(childrenOutside.slice(1));
    expect(childrenInEditor).toHaveLength(childrenOutside.length);
  });
});
