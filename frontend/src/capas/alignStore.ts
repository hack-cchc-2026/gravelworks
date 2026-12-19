import { create } from 'zustand';
import type { Point } from '../api/types';

/** The four clicks of «Alinear»: a point on the layer, its place on the base, a second point, its place. */
type AlignStore = {
  pageId: string | null;
  points: Point[];
  start: (pageId: string) => void;
  add: (point: Point) => void;
  cancel: () => void;
  /** Where the editor should center the view (a hallazgo clicked in the list). */
  focus: { x: number; y: number; n: number } | null;
  focusOn: (point: Point) => void;
};

export const useAlignStore = create<AlignStore>((set) => ({
  pageId: null,
  points: [],
  start: (pageId) => set({ pageId, points: [] }),
  add: (point) => set((state) => ({ points: [...state.points, point] })),
  cancel: () => set({ pageId: null, points: [] }),
  focus: null,
  focusOn: (point) => set((state) => ({ focus: { x: point.x, y: point.y, n: (state.focus?.n ?? 0) + 1 } })),
}));
