import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { resetConditionsStore, useConditionsStore } from '../conditions/store';
import { renderApp } from '../test/utils';

// The plan is another feature (Konva); these tests are about the top bar.
vi.mock('../editor/PlanViewer', () => ({ PlanViewer: () => null }));

beforeEach(() => resetConditionsStore());

const field = () => screen.getByRole('combobox', { name: 'Buscar proyectos, hojas y partidas' });
const results = () => screen.getByRole('listbox', { name: 'Resultados' });
const options = () => within(results()).getAllByRole('option');

describe('search of the top bar', () => {
  it('«/» focuses the field from the page, but types normally inside another field', async () => {
    const user = userEvent.setup();
    renderApp(paths.projects());
    await screen.findByRole('list', { name: 'Proyectos' });

    await user.keyboard('/');
    expect(field()).toHaveFocus();
    expect(field()).toHaveValue('');

    await user.keyboard('{Escape}');
    expect(field()).not.toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    const name = screen.getByRole('textbox', { name: 'Nombre del proyecto' });
    await user.type(name, 'Obra 1/2');
    expect(name).toHaveValue('Obra 1/2');
    expect(field()).not.toHaveFocus();
  });

  it('finds without accents, groups the results and says when there is nothing', async () => {
    const user = userEvent.setup();
    const client = createMockClient({ seed: true });
    await client.createProject('Edificio Ñuñoa Área Técnica');
    renderApp(paths.projects(), { client });

    await user.click(field());
    await user.keyboard('nunoa area');
    await waitFor(() => expect(options()).toHaveLength(1));
    expect(within(results()).getByRole('group', { name: 'Proyectos' })).toHaveTextContent('Edificio Ñuñoa Área Técnica');
    expect(field()).toHaveAttribute('aria-expanded', 'true');

    await user.clear(field());
    await user.keyboard('zzz');
    expect(screen.getByRole('status')).toHaveTextContent('Sin resultados para «zzz»');

    await user.keyboard('{Escape}');
    expect(field()).toHaveValue('');
    expect(field()).not.toHaveFocus();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('Enter on a project opens its detail', async () => {
    const user = userEvent.setup();
    const { router } = renderApp(paths.projects());
    await user.click(field());
    await user.keyboard('pudahuel');
    await waitFor(() => expect(options()).toHaveLength(1));
    expect(field()).toHaveAttribute('aria-activedescendant', options()[0].id);
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe(paths.project(MOCK_SEED.projectId));
    expect(field()).toHaveValue('');
  });

  it('inside a project also finds its sheets and its conditions; arrows move, Enter opens the sheet', async () => {
    const user = userEvent.setup();
    const { router } = renderApp(paths.project(MOCK_SEED.projectId));
    await screen.findByRole('list', { name: 'Hojas' });
    await user.click(field());
    await user.keyboard('planta');
    await waitFor(() => expect(within(results()).getByRole('group', { name: 'Hojas' })).toBeInTheDocument());
    expect(options().map((option) => option.textContent)).toEqual(['A-101 Planta general', 'A-102 Planta de techumbre']);

    expect(options()[0]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowDown}');
    expect(options()[1]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe(paths.page(MOCK_SEED.projectId, MOCK_SEED.pageIds[1]));
  });

  it('Enter on a condition opens the first sheet with that condition active', async () => {
    const user = userEvent.setup();
    const client = createMockClient({ seed: true });
    const radier = (await client.listConditions(MOCK_SEED.projectId)).find((condition) => condition.name === 'Radier');
    const { router } = renderApp(paths.project(MOCK_SEED.projectId), { client });
    await screen.findByRole('list', { name: 'Hojas' });
    await user.click(field());
    await user.keyboard('radier');
    await waitFor(() => expect(within(results()).getByRole('group', { name: 'Partidas' })).toBeInTheDocument());
    await user.keyboard('{Enter}');

    expect(router.state.location.pathname).toBe(paths.page(MOCK_SEED.projectId, MOCK_SEED.pageIds[0]));
    expect(useConditionsStore.getState().activeConditionId).toBe(radier?.id);
  });

  it('asks nothing until the person comes to the search', async () => {
    const client = createMockClient({ seed: true });
    const listProjects = vi.spyOn(client, 'listProjects');
    renderApp(paths.project(MOCK_SEED.projectId), { client });
    await screen.findByRole('list', { name: 'Hojas' });
    expect(listProjects).not.toHaveBeenCalled();
  });
});
