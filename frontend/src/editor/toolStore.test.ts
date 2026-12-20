// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_TOOL, useToolStore } from './toolStore';

beforeEach(() => useToolStore.setState({ tool: DEFAULT_TOOL }));

describe('tool store', () => {
  it('starts with the select tool', () => {
    expect(useToolStore.getState().tool).toBe('select');
  });

  it('changes the active tool', () => {
    useToolStore.getState().setTool('pan');
    expect(useToolStore.getState().tool).toBe('pan');
  });
});
