// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Condition } from '../../api/types';
import { useToolStore } from '../toolStore';
import { AREA_HINT, armToolFor, isDrawingTool, toolForKind } from './arming';
import { resetTakeoffStore, useTakeoffStore } from './takeoffStore';

const condition = (kind: Condition['kind'], id = 'c1'): Condition => ({
  id,
  project_id: 'p',
  name: 'Partida',
  kind,
  color: '#1C7ED6',
  height_in: null,
  width_in: null,
  depth_in: null,
  diameter_in: null,
  slope_pct: 0,
  drop_run_in: null,
  quantities: [],
  notes: null,
  sort_index: 0,
});

beforeEach(() => {
  resetTakeoffStore();
  useToolStore.setState({ tool: 'select' });
});
afterEach(() => {
  resetTakeoffStore();
  useToolStore.setState({ tool: 'select' });
});

describe('toolForKind', () => {
  it('linear arms the line and count arms the count', () => {
    expect(toolForKind('linear')).toBe('line');
    expect(toolForKind('count')).toBe('count');
  });

  it('area arms the area tool, and a missing kind arms nothing', () => {
    expect(toolForKind('area')).toBe('area');
    expect(toolForKind(null)).toBeNull();
    expect(toolForKind(undefined)).toBeNull();
  });
});

describe('isDrawingTool', () => {
  it('only the line and the count draw', () => {
    expect(isDrawingTool('line')).toBe(true);
    expect(isDrawingTool('count')).toBe(true);
    for (const tool of ['select', 'pan', 'calibrate'] as const) expect(isDrawingTool(tool), tool).toBe(false);
  });
});

describe('armToolFor', () => {
  it('a linear partida arms the line tool for itself', () => {
    armToolFor(condition('linear', 'muro'));
    expect(useToolStore.getState().tool).toBe('line');
    expect(useTakeoffStore.getState().armedConditionId).toBe('muro');
    expect(useTakeoffStore.getState().notice).toBeNull();
  });

  it('a count partida arms the count tool for itself', () => {
    armToolFor(condition('count', 'pilar'));
    expect(useToolStore.getState().tool).toBe('count');
    expect(useTakeoffStore.getState().armedConditionId).toBe('pilar');
  });

  it('an area partida arms the area tool for itself and says how to draw it', () => {
    armToolFor(condition('linear', 'muro'));
    armToolFor(condition('area', 'losa'));
    expect(useToolStore.getState().tool).toBe('area');
    expect(useTakeoffStore.getState().armedConditionId).toBe('losa');
    expect(useTakeoffStore.getState().notice).toMatchObject({ text: AREA_HINT });
  });

  it('choosing another partida moves the armed one', () => {
    armToolFor(condition('linear', 'a'));
    armToolFor(condition('count', 'b'));
    expect(useToolStore.getState().tool).toBe('count');
    expect(useTakeoffStore.getState().armedConditionId).toBe('b');
  });

  it('choosing the same partida again arms it again, as after Esc', () => {
    armToolFor(condition('linear', 'a'));
    useToolStore.setState({ tool: 'select' });
    armToolFor(condition('linear', 'a'));
    expect(useToolStore.getState().tool).toBe('line');
    expect(useTakeoffStore.getState().armedConditionId).toBe('a');
  });
});
