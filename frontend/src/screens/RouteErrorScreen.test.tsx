import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouteErrorScreen } from './RouteErrorScreen';

function Boom({ error }: { error: Error }): never {
  throw error;
}

function renderWith(error: Error) {
  const router = createMemoryRouter([{ path: '/', element: <Boom error={error} />, errorElement: <RouteErrorScreen /> }], { initialEntries: ['/'] });
  render(<RouterProvider router={router} />);
}

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('RouteErrorScreen', () => {
  it('shows a plain message and a reload button, never the raw error', () => {
    renderWith(new Error('Cannot read properties of undefined (reading "x")'));
    expect(screen.getByRole('heading', { name: 'Esta pantalla tuvo un problema' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recargar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a proyectos' })).toBeInTheDocument();
    expect(screen.queryByText(/Cannot read/)).not.toBeInTheDocument();
  });

  it('a screen of an older version that cannot load says so and offers to reload when it already reloaded', () => {
    // A reload a moment ago: it does not reload again, it asks.
    sessionStorage.setItem('gw:chunk-reload-at', String(Date.now()));
    renderWith(new TypeError('Failed to fetch dynamically imported module: /assets/ModelPreview-Bk7AurNf.js'));
    expect(screen.getByRole('heading', { name: 'Hay una versión nueva de GravelWorks' })).toBeInTheDocument();
    expect(screen.queryByText(/dynamically imported/)).not.toBeInTheDocument();
  });
});
