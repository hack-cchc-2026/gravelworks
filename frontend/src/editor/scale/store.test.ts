// @vitest-environment node
import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it } from 'vitest';
import { queryKeys } from '../../api/queries';
import type { Measurement, Page, TakeoffResponse } from '../../api/types';
import { useToolStore } from '../toolStore';
import { applyScaleResponse } from './queries';
import { resetScaleStore, useScaleStore } from './store';

const store = () => useScaleStore.getState();
const tool = () => useToolStore.getState().tool;

beforeEach(() => {
  resetScaleStore();
  useToolStore.getState().setTool('select');
});

describe('scale store', () => {
  it('opens on the known scales and does not arm calibration', () => {
    store().openPopover();
    expect(store()).toMatchObject({ open: true, tab: 'known', points: [] });
    expect(tool()).toBe('select');
  });

  it('puts the plan in calibration mode only while the Calibrar tab is open', () => {
    store().openPopover();
    store().setTab('calibrate');
    expect(tool()).toBe('calibrate');
    store().setTab('known');
    expect(tool()).toBe('select');
    store().setTab('calibrate');
    store().close();
    expect(tool()).toBe('select');
    expect(store().open).toBe(false);
  });

  it('does not take the tool back when another tool was chosen meanwhile', () => {
    store().openPopover();
    store().setTab('calibrate');
    useToolStore.getState().setTool('pan');
    store().close();
    expect(tool()).toBe('pan');
  });

  it('takes two points, and a third click starts a new line', () => {
    store().openPopover();
    store().setTab('calibrate');
    store().placePoint({ x: 0.1, y: 0.1 });
    store().placePoint({ x: 0.5, y: 0.1 });
    expect(store().points).toEqual([
      { x: 0.1, y: 0.1 },
      { x: 0.5, y: 0.1 },
    ]);
    store().placePoint({ x: 0.3, y: 0.3 });
    expect(store().points).toEqual([{ x: 0.3, y: 0.3 }]);
  });

  it('ignores a click outside the sheet and says so until the next good click', () => {
    store().openPopover();
    store().setTab('calibrate');
    store().placePoint({ x: 0.1, y: 0.1 });
    store().placePoint({ x: 1.2, y: 0.5 });
    expect(store().points).toEqual([{ x: 0.1, y: 0.1 }]);
    expect(store().outside).toBe(true);
    store().placePoint({ x: Number.NaN, y: Number.NaN });
    expect(store().points).toHaveLength(1);
    store().placePoint({ x: 0.2, y: 0.1 });
    expect(store().outside).toBe(false);
    expect(store().points).toHaveLength(2);
  });

  it('forgets the points when the tab changes or the popover closes', () => {
    store().openPopover();
    store().setTab('calibrate');
    store().placePoint({ x: 0.1, y: 0.1 });
    store().setTab('known');
    expect(store().points).toEqual([]);
    store().setTab('calibrate');
    store().placePoint({ x: 0.1, y: 0.1 });
    store().close();
    expect(store().points).toEqual([]);
  });
});

describe('applyScaleResponse', () => {
  const before: Page = {
    id: 'p1',
    project_id: 'pr1',
    page_number: 1,
    name: 'A-101',
    status: 'ready',
    width_px: 7200,
    height_px: 4800,
    dpi: 200,
    scale: null,
    image_url: '/api/pages/p1/image',
  };
  const other: Page = { ...before, id: 'p2', page_number: 2 };
  const after: Page = { ...before, scale: { value: 0.12, custom_value: null, source: 'preset' } };
  const unmeasured: Measurement = { condition_id: 'c1', qkey: 'lineLength.LM', value: null, reason: 'missing_scale', warnings: [] };
  const measured: Measurement = { condition_id: 'c1', qkey: 'lineLength.LM', value: 12.5, reason: null, warnings: [] };

  it('writes the page, replaces the measurements of the takeoff and asks the totals again', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.page('p1'), before);
    queryClient.setQueryData(queryKeys.pages('pr1'), [before, other]);
    queryClient.setQueryData<TakeoffResponse>(queryKeys.takeoff('p1'), { page: before, shapes: [], measurements: [unmeasured] });
    queryClient.setQueryData(queryKeys.quantities('pr1'), []);

    await applyScaleResponse(queryClient, { page: after, measurements: [measured] });

    expect(queryClient.getQueryData(queryKeys.page('p1'))).toEqual(after);
    expect(queryClient.getQueryData(queryKeys.pages('pr1'))).toEqual([after, other]);
    expect(queryClient.getQueryData(queryKeys.takeoff('p1'))).toEqual({ page: after, shapes: [], measurements: [measured] });
    expect(queryClient.getQueryState(queryKeys.quantities('pr1'))?.isInvalidated).toBe(true);
  });

  it('does not create a takeoff or a list that was not in the cache', async () => {
    const queryClient = new QueryClient();
    await applyScaleResponse(queryClient, { page: after, measurements: [measured] });
    expect(queryClient.getQueryData(queryKeys.takeoff('p1'))).toBeUndefined();
    expect(queryClient.getQueryData(queryKeys.pages('pr1'))).toBeUndefined();
    expect(queryClient.getQueryData(queryKeys.page('p1'))).toEqual(after);
  });
});
