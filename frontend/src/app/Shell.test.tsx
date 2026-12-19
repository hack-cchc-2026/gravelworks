import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { paths } from './paths';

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
