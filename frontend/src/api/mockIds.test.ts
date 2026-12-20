// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createMockClient, MOCK_SEED } from './mock';

describe('mock api: stable ids', () => {
  it('gives the seeded conditions the same ids in every new client, as after a reload', async () => {
    const ids = async () => {
      const api = createMockClient({ seed: true });
      const lists = await Promise.all([MOCK_SEED.projectId, MOCK_SEED.buildingProjectId].map((id) => api.listConditions(id)));
      return lists.flat().map((condition) => [condition.name, condition.id]);
    };
    const first = await ids();
    expect(first).toHaveLength(19);
    expect(await ids()).toEqual(first);
    expect(new Set(first.map(([, id]) => id)).size).toBe(19);
  });

  it('keeps random ids for the conditions a person creates', async () => {
    const api = createMockClient({ seed: true });
    const created = await api.createCondition(MOCK_SEED.buildingProjectId, { name: 'Nueva', kind: 'area' });
    expect(created.id).not.toMatch(/^5eed0000/);
  });
});
