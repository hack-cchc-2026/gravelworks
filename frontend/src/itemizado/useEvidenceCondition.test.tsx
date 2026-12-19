import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { resetConditionsStore, useConditionsStore } from '../conditions/store';
import { useToolStore } from '../editor/toolStore';
import { renderApp } from '../test/utils';

beforeEach(() => {
  resetConditionsStore();
  useToolStore.setState({ tool: 'select' });
});

async function open(search: (conditionIds: string[]) => string) {
  const client = createMockClient({ seed: true });
  const conditions = await client.listConditions(MOCK_SEED.projectId);
  const [first] = MOCK_SEED.pageIds;
  const ids = conditions.map((c) => c.id);
  const view = renderApp(`${paths.page(MOCK_SEED.projectId, first)}${search(ids)}`, { client });
  await screen.findByRole('button', { name: (name) => name.startsWith('A-101 Planta general') });
  return { ...view, conditions };
}

describe('?partida= in the editor', () => {
  it('makes that condition the active one and leaves the tool on Seleccionar', async () => {
    useToolStore.setState({ tool: 'pan' });
    const { conditions } = await open((ids) => `?partida=${ids[1]}`);
    await waitFor(() => expect(useConditionsStore.getState().activeConditionId).toBe(conditions[1].id));
    expect(useToolStore.getState().tool).toBe('select');
  });

  it('builds the same link the itemizado uses', () => {
    expect(paths.pageEvidence('p', 'g', 'c')).toBe('/projects/p/pages/g?partida=c');
  });

  it('ignores a condition that does not exist', async () => {
    useToolStore.setState({ tool: 'pan' });
    await open(() => '?partida=no-existe');
    await screen.findByRole('complementary', { name: 'Partidas' });
    await waitFor(() => expect(screen.queryByText('Muro perimetral')).toBeInTheDocument());
    expect(useConditionsStore.getState().activeConditionId).toBeNull();
    expect(useToolStore.getState().tool).toBe('pan');
  });

  it('does nothing without the parameter', async () => {
    useToolStore.setState({ tool: 'pan' });
    await open(() => '');
    await waitFor(() => expect(screen.queryByText('Muro perimetral')).toBeInTheDocument());
    expect(useConditionsStore.getState().activeConditionId).toBeNull();
    expect(useToolStore.getState().tool).toBe('pan');
  });

  it('acts once: a later choice of the person is not undone when the conditions refresh', async () => {
    const { conditions, queryClient } = await open((ids) => `?partida=${ids[0]}`);
    await waitFor(() => expect(useConditionsStore.getState().activeConditionId).toBe(conditions[0].id));
    useConditionsStore.getState().setActiveCondition(conditions[2].id);
    await queryClient.invalidateQueries();
    expect(useConditionsStore.getState().activeConditionId).toBe(conditions[2].id);
  });
});
