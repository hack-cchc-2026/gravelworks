import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { createLocalStorageGestionStore, setGestionStore } from '../gestion/store';
import type { GestionState } from '../gestion/types';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { renderApp } from '../test/utils';
import { gestionDePrueba } from './testData';

vi.setConfig({ testTimeout: 90_000 });

beforeEach(() => {
  localStorage.clear();
  setGestionStore(createLocalStorageGestionStore(localStorage, null));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 16, 12, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
  setGestionStore(null);
});

const saved = (): GestionState => JSON.parse(localStorage.getItem(`gw:gestion:${PROJECT_ID}`) ?? 'null') as GestionState;
const estadoDe = (id: string) => saved().tareas.find((tarea) => tarea.id === id)?.estado;

async function open() {
  localStorage.setItem(`gw:gestion:${PROJECT_ID}`, JSON.stringify(gestionDePrueba()));
  const view = renderApp(paths.gestion(PROJECT_ID), { client: fixtureClient() });
  await screen.findByRole('heading', { level: 2, name: 'Fechas clave' });
  return { ...view, user: userEvent.setup() };
}

const vistas = () => within(screen.getByRole('group', { name: 'Vista de las tareas' }));

describe('Gestión: vista Tablero', () => {
  it('is a view of the segmented, with a column per state and every task in its column', async () => {
    const { user } = await open();
    await user.click(vistas().getByRole('button', { name: 'Tablero' }));
    const board = within(screen.getByRole('region', { name: 'Tablero por estado' }));
    for (const name of ['Pendiente', 'Solicitada', 'Acusó recibo', 'En curso', 'Bloqueada', 'Entregada']) expect(board.getByRole('heading', { level: 3, name: new RegExp(`^${name}`) })).toBeInTheDocument();
    expect(within(board.getByRole('list', { name: 'Tareas: En curso' })).getByText('Balance')).toBeInTheDocument();
    expect(within(board.getByRole('list', { name: 'Tareas: Entregada' })).getByText('Boleta')).toBeInTheDocument();
  });

  it('moves a card with its buttons, one column at a time', async () => {
    const { user } = await open();
    await user.click(vistas().getByRole('button', { name: 'Tablero' }));
    await user.click(screen.getByRole('button', { name: 'Mover «Currículums» a Solicitada' }));
    await waitFor(() => expect(estadoDe('t-semana')).toBe('solicitada'));
    expect(within(screen.getByRole('list', { name: 'Tareas: Solicitada' })).getByText('Currículums')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mover «Currículums» a Pendiente' }));
    await waitFor(() => expect(estadoDe('t-semana')).toBe('pendiente'));
    expect(screen.getAllByRole('button', { name: /ya está en la primera columna/ }).length).toBeGreaterThan(0);
  });

  it('moving a card to Entregada asks for the document first, as the list does', async () => {
    const { user } = await open();
    await user.click(vistas().getByRole('button', { name: 'Tablero' }));
    await user.click(screen.getByRole('button', { name: 'Mover «Balance» a Bloqueada' }));
    await waitFor(() => expect(estadoDe('t-vencida')).toBe('bloqueada'));
    await user.click(screen.getByRole('button', { name: 'Mover «Balance» a Entregada' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Marcar como entregada' }));
    expect(estadoDe('t-vencida')).toBe('bloqueada');
    await user.type(dialog.getByLabelText('Documento o enlace entregado'), 'balance.pdf');
    await user.click(dialog.getByRole('button', { name: 'Marcar entregada' }));
    await waitFor(() => expect(estadoDe('t-vencida')).toBe('entregada'));
  });
});

describe('Gestión: vista Calendario', () => {
  it('shows the calendar of this project only, without naming the project in every date', async () => {
    const { user } = await open();
    await user.click(vistas().getByRole('button', { name: 'Calendario' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Diciembre de 2026' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Cierre: Cierre de la licitación/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Cierre de la licitación' }));
    expect(dialog.queryByText(/^Proyecto:/)).not.toBeInTheDocument();
    expect(dialog.getByRole('link', { name: 'Abrir en Gestión' })).toBeInTheDocument();
  });
});
