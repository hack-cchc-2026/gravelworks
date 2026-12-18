import { create } from 'zustand';
import type { Point } from '../../api/types';
import { isInsidePlan } from '../coords';
import { DEFAULT_TOOL, useToolStore } from '../toolStore';

export type ScaleTab = 'known' | 'calibrate';

/**
 * Client state of the scale popover, shared by the toolbar chip, the popover
 * and the calibration line drawn on the canvas. Nothing here is saved.
 *
 * While the «Calibrar» tab is open the plan is in the `calibrate` tool; leaving
 * the tab or closing the popover returns it to select.
 */
type ScaleState = {
  open: boolean;
  tab: ScaleTab;
  /** 0, 1 or 2 normalized points of the calibration line. */
  points: Point[];
  /** The last click fell outside the sheet and was ignored. */
  outside: boolean;
  openPopover: () => void;
  /** Closes without saving anything (Cancelar, Esc, or after applying). */
  close: () => void;
  setTab: (tab: ScaleTab) => void;
  /** A click on the plan: first point, second point, and a third starts a new line. */
  placePoint: (point: Point) => void;
};

function leaveCalibration() {
  const tools = useToolStore.getState();
  if (tools.tool === 'calibrate') tools.setTool(DEFAULT_TOOL);
}

export const useScaleStore = create<ScaleState>()((set) => ({
  open: false,
  tab: 'known',
  points: [],
  outside: false,
  openPopover: () => {
    leaveCalibration();
    set({ open: true, tab: 'known', points: [], outside: false });
  },
  close: () => {
    leaveCalibration();
    set({ open: false, tab: 'known', points: [], outside: false });
  },
  setTab: (tab) => {
    if (tab === 'calibrate') useToolStore.getState().setTool('calibrate');
    else leaveCalibration();
    set({ tab, points: [], outside: false });
  },
  placePoint: (point) =>
    set((state) => {
      if (!isInsidePlan(point)) return { outside: true };
      return { points: state.points.length >= 2 ? [point] : [...state.points, point], outside: false };
    }),
}));

/** For tests and for leaving a sheet. */
export function resetScaleStore(): void {
  useScaleStore.getState().close();
}
