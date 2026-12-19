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
import { dropLastOutlinePoint, type OutlineDraft } from './area/draft';
import { dropLastPoint, type LineChain } from './lineChain';

/*
 * Client state of the measuring tools for the open sheet: the line being drawn, the
 * selection, the undo history and the brief message over the plan. One sheet at a time:
 * `openSheet` with another page id starts everything over (history per sheet).
 */

export type NoticeTone = 'info' | 'error';
/** A button of the message, such as «Deshacer» after a delete. */
export type NoticeAction = { label: string; run: () => void };
export type Notice = { id: number; text: string; tone: NoticeTone; action?: NoticeAction };
/**
 * The menu of the plan (CanvasContextMenu), at viewport coordinates: over a shape, or over an
 * empty spot when `shapeId` is `null`.
 */
export type PlanMenu = { shapeId: string | null; clientX: number; clientY: number };

type TakeoffState = {
  pageId: string | null;
  /** The partida the drawing tool was armed for in the panel (see arming.ts). */
  armedConditionId: string | null;
  chain: LineChain | null;
  /** The area or hole being drawn (FE-08). */
  outline: OutlineDraft | null;
  /** The area that gets the hole while the hole tool is on. */
  backoutParentId: string | null;
  contextMenu: PlanMenu | null;
  selection: string[];
  history: History;
  /** `shapes:batch` calls not answered yet: undo and redo wait for them. */
  pending: number;
  notice: Notice | null;
  /** «Elige una partida para medir» was already shown during this visit to the sheet. */
  choosePromptShown: boolean;
};

const INITIAL: TakeoffState = {
  pageId: null,
  armedConditionId: null,
  chain: null,
  outline: null,
  backoutParentId: null,
  contextMenu: null,
  selection: [],
  history: EMPTY_HISTORY,
  pending: 0,
  notice: null,
  choosePromptShown: false,
};

export const useTakeoffStore = create<TakeoffState>()(() => INITIAL);

const get = () => useTakeoffStore.getState();
const set = (partial: Partial<TakeoffState>) => useTakeoffStore.setState(partial);

/** For tests. */
export function resetTakeoffStore(): void {
  useTakeoffStore.setState(INITIAL, true);
}

/** A visit to a sheet starts clean: no line, selection, history or message of another sheet. */
const CLEAN_SHEET = {
  chain: null,
  outline: null,
  backoutParentId: null,
  contextMenu: null,
  selection: [],
  history: EMPTY_HISTORY,
  notice: null,
  choosePromptShown: false,
} satisfies Partial<TakeoffState>;

/** The sheet shown now. Another sheet starts clean; the same one keeps its state. */
export function openSheet(pageId: string): void {
  if (get().pageId === pageId) return;
  set({ pageId, ...CLEAN_SHEET });
}

/** The sheet is no longer shown: its open line is dropped (not saved) and its history ends. */
export function closeSheet(pageId: string): void {
  if (get().pageId !== pageId) return;
  set({ pageId: null, ...CLEAN_SHEET });
}

/** Once per visit to the sheet. Returns whether it is shown now. */
export function notifyOncePerSheet(text: string): boolean {
  if (get().choosePromptShown) return false;
  set({ choosePromptShown: true });
  notify(text);
  return true;
}

export function setArmedCondition(conditionId: string | null): void {
  set({ armedConditionId: conditionId });
}

export function setChain(chain: LineChain | null): void {
  set({ chain });
}

export function setOutline(outline: OutlineDraft | null): void {
  set({ outline });
}

export function setBackoutParent(backoutParentId: string | null): void {
  set({ backoutParentId });
}

export function openContextMenu(menu: PlanMenu): void {
  set({ contextMenu: menu });
}

export function closeContextMenu(): void {
  if (get().contextMenu) set({ contextMenu: null });
}

/** A line or an outline is open: undo takes its points, redo waits. */
export function isDrawing(state: Pick<TakeoffState, 'chain' | 'outline'> = get()): boolean {
  return state.chain !== null || state.outline !== null;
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

/**
 * A brief message over the plan. The same text already showing is not shown again, unless it
 * comes with an action: then it replaces the old one, so the button acts on the latest gesture.
 */
export function notify(text: string, tone: NoticeTone = 'info', action?: NoticeAction): void {
  const current = get().notice;
  if (current && current.text === text && !action) return;
  noticeId += 1;
  set({ notice: action ? { id: noticeId, text, tone, action } : { id: noticeId, text, tone } });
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

/** An undo that could not reach the server: the step goes back on top of the undo stack. */
export function returnUndoStep(pageId: string, change: Change): void {
  finishRedoStep(pageId, change);
}

/** A redo that could not reach the server: the step goes back on top of the redo stack. */
export function returnRedoStep(pageId: string, change: Change): void {
  finishUndoStep(pageId, change);
}

/** Backspace or undo while a line or an outline is open: its last point goes, nothing is sent. */
export function undoChainPoint(): boolean {
  const { chain, outline } = get();
  if (outline) {
    set({ outline: dropLastOutlinePoint(outline) });
    return true;
  }
  if (!chain) return false;
  set({ chain: dropLastPoint(chain) });
  return true;
}

/** Undo can act now on `pageId`: a point of the open line or outline, or a saved step once no call is pending. */
export function canUndo(state: TakeoffState, pageId: string): boolean {
  if (state.pageId !== pageId) return false;
  return isDrawing(state) || (state.pending === 0 && state.history.undo.length > 0);
}

/** Redo waits for pending calls and is off while a line or an outline is open. */
export function canRedo(state: TakeoffState, pageId: string): boolean {
  if (state.pageId !== pageId) return false;
  return !isDrawing(state) && state.pending === 0 && state.history.redo.length > 0;
}
