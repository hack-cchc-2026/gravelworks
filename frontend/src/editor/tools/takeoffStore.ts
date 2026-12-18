import { create } from 'zustand';
import {
  EMPTY_HISTORY,
  pushRedo,
  pushUndo,
  recordChange,
  takeRedo,
  takeUndo,
  type Change,
  type History,
} from './change';
import { dropLastPoint, type LineChain } from './lineChain';

/*
 * Client state of the measuring tools for the open sheet: the line being drawn, the
 * selection, the undo history and the brief message over the plan. One sheet at a time:
 * `openSheet` with another page id starts everything over (history per sheet).
 */

export type NoticeTone = 'info' | 'error';
export type Notice = { id: number; text: string; tone: NoticeTone };

type TakeoffState = {
  pageId: string | null;
  /** The partida the drawing tool was armed for in the panel (see arming.ts). */
  armedConditionId: string | null;
  chain: LineChain | null;
  selection: string[];
  history: History;
  /** `shapes:batch` calls not answered yet: undo and redo wait for them. */
  pending: number;
  notice: Notice | null;
};

const INITIAL: TakeoffState = {
  pageId: null,
  armedConditionId: null,
  chain: null,
  selection: [],
  history: EMPTY_HISTORY,
  pending: 0,
  notice: null,
};

export const useTakeoffStore = create<TakeoffState>()(() => INITIAL);

const get = () => useTakeoffStore.getState();
const set = (partial: Partial<TakeoffState>) => useTakeoffStore.setState(partial);

/** For tests. */
export function resetTakeoffStore(): void {
  useTakeoffStore.setState(INITIAL, true);
}

/** The sheet shown now. Another sheet: no chain, no selection, empty history. */
export function openSheet(pageId: string): void {
  if (get().pageId === pageId) return;
  set({ pageId, chain: null, selection: [], history: EMPTY_HISTORY });
}

export function setArmedCondition(conditionId: string | null): void {
  set({ armedConditionId: conditionId });
}

export function setChain(chain: LineChain | null): void {
  set({ chain });
}

export function setSelection(selection: string[]): void {
  const current = get().selection;
  if (current.length === 0 && selection.length === 0) return;
  set({ selection });
}

/** Click selects only that shape; Shift+click adds it or takes it out. */
export function selectShape(id: string, additive: boolean): void {
  const current = get().selection;
  if (!additive) return setSelection([id]);
  setSelection(current.includes(id) ? current.filter((s) => s !== id) : [...current, id]);
}

let noticeId = 0;

/** A brief message over the plan. The same text already showing is not shown again. */
export function notify(text: string, tone: NoticeTone = 'info'): void {
  const current = get().notice;
  if (current && current.text === text) return;
  noticeId += 1;
  set({ notice: { id: noticeId, text, tone } });
}

export function dismissNotice(id: number): void {
  if (get().notice?.id === id) set({ notice: null });
}

export function beginBatch(): void {
  set({ pending: get().pending + 1 });
}

export function endBatch(): void {
  set({ pending: Math.max(0, get().pending - 1) });
}

/* History of the sheet `pageId`. A late answer for a sheet already closed changes nothing. */

export function recordGesture(pageId: string, change: Change): void {
  if (get().pageId !== pageId) return;
  set({ history: recordChange(get().history, change) });
}

export function takeUndoStep(pageId: string): Change | null {
  if (get().pageId !== pageId) return null;
  const taken = takeUndo(get().history);
  if (!taken) return null;
  set({ history: taken.history });
  return taken.change;
}

export function takeRedoStep(pageId: string): Change | null {
  if (get().pageId !== pageId) return null;
  const taken = takeRedo(get().history);
  if (!taken) return null;
  set({ history: taken.history });
  return taken.change;
}

export function finishUndoStep(pageId: string, change: Change): void {
  if (get().pageId !== pageId) return;
  set({ history: pushRedo(get().history, change) });
}

export function finishRedoStep(pageId: string, change: Change): void {
  if (get().pageId !== pageId) return;
  set({ history: pushUndo(get().history, change) });
}

/** Backspace or undo while a line is open: its last point goes, nothing is sent. */
export function undoChainPoint(): boolean {
  const { chain } = get();
  if (!chain) return false;
  set({ chain: dropLastPoint(chain) });
  return true;
}

/** Undo can act now on `pageId`: a point of the open line, or a saved step once no call is pending. */
export function canUndo(state: TakeoffState, pageId: string): boolean {
  if (state.pageId !== pageId) return false;
  return state.chain !== null || (state.pending === 0 && state.history.undo.length > 0);
}

/** Redo waits for pending calls and is off while a line is open. */
export function canRedo(state: TakeoffState, pageId: string): boolean {
  if (state.pageId !== pageId) return false;
  return state.chain === null && state.pending === 0 && state.history.redo.length > 0;
}
