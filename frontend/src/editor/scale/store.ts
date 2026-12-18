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
  /** Brief confirmation after saving («Escala aplicada»). Here, not in the chip, so it survives a remount of the toolbar. */
  note: string | null;
  openPopover: () => void;
  /** Closes without saving anything (Cancelar, Esc, or after applying). */
  close: () => void;
  setTab: (tab: ScaleTab) => void;
  /** A click on the plan: first point, second point, and a third starts a new line. */
  placePoint: (point: Point) => void;
  setNote: (note: string | null) => void;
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
  note: null,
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
  setNote: (note) => set({ note }),
}));

/** Closes everything and forgets the note: for tests and for leaving a sheet. */
export function resetScaleStore(): void {
  useScaleStore.getState().close();
  useScaleStore.setState({ note: null });
}

const holders = new Map<string, number>();

/**
 * Keeps the scale state of a sheet alive while something shows it. The toolbar
 * moves into the canvas when the image loads, which remounts the chip: that is
 * not leaving the sheet, so the popover stays open. Only when nothing holds the
 * sheet any more (another sheet, or leaving the editor) is everything closed.
 * Returns the release function, for an effect cleanup.
 */
export function holdScaleSession(pageId: string): () => void {
  holders.set(pageId, (holders.get(pageId) ?? 0) + 1);
  return () => {
    const left = (holders.get(pageId) ?? 1) - 1;
    if (left > 0) holders.set(pageId, left);
    else holders.delete(pageId);
    // A remount releases and holds again in the same commit: decide once it is over.
    queueMicrotask(() => {
      if (!holders.has(pageId)) resetScaleStore();
    });
  };
}
