import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { renderApp } from '../test/utils';

describe('projects screen', () => {
  // The home is the feed of the Orquestador (/agente); the list of projects lives at /projects.
  it('redirects / to the agent home', async () => {
    const { router } = renderApp('/');
    await waitFor(() => expect(router.state.location.pathname).toBe('/agente'));
  });

  it('shows the projects of the API in the list', async () => {
    renderApp('/projects');
    expect(await screen.findByRole('link', { name: /Sede vecinal Pudahuel/ })).toBeInTheDocument();
  });

  it('shows an empty state with a way to create the first project', async () => {
    renderApp('/projects', { mock: { seed: false } });
    expect(await screen.findByRole('heading', { name: 'Todavía no hay proyectos' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Nuevo proyecto' }).length).toBeGreaterThan(0);
  });

  it('creates a project and opens it', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/projects', { mock: { seed: false } });
    await screen.findByRole('heading', { name: 'Todavía no hay proyectos' });

    await user.click(screen.getAllByRole('button', { name: 'Nuevo proyecto' })[0]);
    const form = screen.getByRole('form', { name: 'Nuevo proyecto' });
    const submit = within(form).getByRole('button', { name: 'Crear proyecto' });
    expect(submit).toBeDisabled();

    await user.type(within(form).getByLabelText('Nombre del proyecto'), '  Liceo Maipú  ');
    await user.click(submit);

    expect(await screen.findByRole('heading', { name: 'Liceo Maipú' })).toBeInTheDocument();
    expect(router.state.location.pathname).toMatch(/^\/projects\/.+/);
    expect(screen.getByRole('heading', { name: 'Este proyecto no tiene planos' })).toBeInTheDocument();
  });

  it('lists the project just created, first, when going back to the projects', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/projects');
    await screen.findByRole('link', { name: /Sede vecinal Pudahuel/ });

    await user.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    await user.type(screen.getByLabelText('Nombre del proyecto'), 'Liceo Maipú{Enter}');
    expect(await screen.findByRole('heading', { name: 'Liceo Maipú' })).toBeInTheDocument();

    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Volver a proyectos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/projects'));
    const projects = await screen.findByRole('list', { name: 'Proyectos' });
    await waitFor(() => expect(within(projects).getAllByRole('link')).toHaveLength(3));
    expect(within(projects).getAllByRole('link')[0]).toHaveTextContent('Liceo Maipú');
  });

  it('shows a readable error and retries', async () => {
    const user = userEvent.setup();
    const client = createMockClient({ seed: true });
    const listProjects = vi.spyOn(client, 'listProjects').mockRejectedValueOnce(new ApiError(0, 'network_error', 'offline'));
    renderApp('/projects', { client });

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: /Sede vecinal Pudahuel/ })).toBeInTheDocument();
    expect(listProjects).toHaveBeenCalledTimes(2);
  });

  it('lists the sheets of a project and links the ready ones to the editor', async () => {
    const client = createMockClient({ seed: true });
    const project = await client.getProject(MOCK_SEED.projectId);
    renderApp(`/projects/${project.id}`, { client });

    const sheets = await screen.findByRole('list', { name: 'Hojas' });
    const links = within(sheets).getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveTextContent('A-101 Planta general');
    expect(links[0]).toHaveTextContent('Con escala');
    expect(links[1]).toHaveTextContent('Sin escala');
  });

  it('shows a not-found screen for an unknown route', async () => {
    renderApp('/nope');
    expect(await screen.findByRole('heading', { name: 'No encontramos esa página' })).toBeInTheDocument();
  });
});
