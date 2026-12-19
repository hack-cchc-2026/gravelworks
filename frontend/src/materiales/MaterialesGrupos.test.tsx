import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { fixtureClient, PROJECT_ID } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { setMaterialesStore } from './store';

beforeEach(() => {
  localStorage.clear();
  setMaterialesStore(null);
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const view = renderApp(paths.materiales(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('heading', { name: 'Radier', level: 3 });
  return { ...view, user: userEvent.setup() };
}

const head = (label: string) => screen.getByRole('button', { name: label }).closest('.gw-mat__group-head') as HTMLElement;

describe('Materiales by element', () => {
  it('groups the conditions by element and counts their materials, partial while one adds nothing yet', async () => {
    const { user } = await open();
    expect(within(head('Fundaciones')).getByText('1 partida · 0 materiales')).toBeInTheDocument();
    expect(within(head('Fundaciones')).queryByText('parcial')).not.toBeInTheDocument();

    // A material with no name or rate adds nothing: its element is partial and the others are not.
    await user.click(screen.getByRole('button', { name: 'Agregar material a Radier' }));
    expect(within(head('Fundaciones')).getByText('1 partida · 1 material')).toBeInTheDocument();
    expect(within(head('Fundaciones')).getByText('parcial')).toBeInTheDocument();
    expect(within(head('Muros')).queryByText('parcial')).not.toBeInTheDocument();
  });

  it('folds an element and remembers it for the project', async () => {
    const { user, unmount } = await open();
    const toggle = screen.getByRole('button', { name: 'Muros' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: 'Muro perimetral', level: 3 })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Radier', level: 3 })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:plegado:${PROJECT_ID}`) ?? '{}')).toEqual({ materiales: ['muros'] });
    unmount();

    renderApp(paths.materiales(PROJECT_ID), { client: fixtureClient() });
    await screen.findByRole('heading', { name: 'Radier', level: 3 });
    expect(screen.getByRole('button', { name: 'Muros' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: 'Muro perimetral', level: 3 })).not.toBeInTheDocument();
  });
});
