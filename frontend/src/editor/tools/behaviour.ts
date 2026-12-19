import { useEffect, useLayoutEffect, type RefObject } from 'react';
import type { Shape } from '../../api/types';
import { useActiveConditionId } from '../../conditions/store';
import { useScaleStore } from '../scale/store';
import { useToolStore } from '../toolStore';
import { isDrawingTool, useToolDisarming } from './arming';
import { finishChain, keyOnPlan, type ToolContext } from './interaction';
import { keysBelongElsewhere, shortcutOf } from './keys';
import { closeContextMenu, closeSheet, openSheet, setBackoutParent, setOutline, setSelection, useTakeoffStore } from './takeoffStore';

/*
 * What the measuring tools do around the canvas, apart from drawing: kept out of the Konva
 * component so it can be tested under jsdom. `latest` always holds the current context.
 */

/** The sheet's tools state lives while the sheet is shown; an open line is dropped when it closes. */
export function useSheetSession(pageId: string): void {
  useLayoutEffect(() => {
    openSheet(pageId);
    return () => closeSheet(pageId);
  }, [pageId]);
}

/**
 * Leaving the line tool (Esc, Seleccionar, Mover, Calibrar) or changing partida saves the
 * open line; an open area or hole is discarded instead. Opening the scale popover leaves
 * the drawing tool, which does the same.
 */
export function useFinishChainOnLeave(latest: RefObject<ToolContext>): void {
  const tool = useToolStore((state) => state.tool);
  const activeId = useActiveConditionId();
  const scaleOpen = useScaleStore((state) => state.open);

  useEffect(() => {
    if (scaleOpen && isDrawingTool(useToolStore.getState().tool)) useToolStore.getState().setTool('select');
  }, [scaleOpen]);

  useEffect(() => {
    const open = useTakeoffStore.getState().chain;
    if (open && (tool !== 'line' || open.conditionId !== activeId)) finishChain(latest.current);
  }, [tool, activeId, latest]);

  // An area or a hole is only saved by closing it: leaving its tool (Esc too) discards it.
  useEffect(() => {
    const outline = useTakeoffStore.getState().outline;
    if (!outline) return;
    const kept = outline.kind === 'area' ? tool === 'area' && outline.conditionId === activeId : tool === 'backout';
    if (!kept) setOutline(null);
  }, [tool, activeId]);
}

/**
 * The hole tool belongs to one area: once the tool is left the area is forgotten, and if the
 * area goes (undone, deleted) the tool goes back to Seleccionar. Another tool than Seleccionar
 * closes the menu of the plan (over a shape, the menu itself goes to Seleccionar when it opens).
 */
export function useBackoutUpkeep(shapes: Shape[]): void {
  const tool = useToolStore((state) => state.tool);
  const parentId = useTakeoffStore((state) => state.backoutParentId);
  useEffect(() => {
    if (tool !== 'backout' && parentId) setBackoutParent(null);
    if (tool === 'backout' && !shapes.some((shape) => shape.id === parentId && shape.type === 'polygon')) {
      useToolStore.getState().setTool('select');
    }
  }, [tool, parentId, shapes]);
  useEffect(() => {
    if (tool !== 'select') closeContextMenu();
  }, [tool]);
}

/**
 * Another tool starts with nothing selected; shapes that are gone leave the selection. Back
 * in Seleccionar the selection is kept: it is empty, unless the hole tool or the menu of the
 * plan left a shape selected on purpose.
 */
export function useSelectionUpkeep(shapes: Shape[]): void {
  const tool = useToolStore((state) => state.tool);
  useEffect(() => {
    if (tool !== 'select') setSelection([]);
  }, [tool]);
  useEffect(() => {
    const current = useTakeoffStore.getState().selection;
    if (current.length === 0) return;
    const ids = new Set(shapes.map((shape) => shape.id));
    if (current.some((id) => !ids.has(id))) setSelection(current.filter((id) => ids.has(id)));
  }, [shapes]);
}

/** Undo, redo and delete from the keyboard, unless the keys belong to a field, a dialog or a panel. */
export function usePlanShortcuts(latest: RefObject<ToolContext>): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (keysBelongElsewhere(event.target)) return;
      const shortcut = shortcutOf(event);
      if (!shortcut) return;
      if (event.repeat && (shortcut === 'delete' || shortcut === 'backspace' || shortcut === 'hole')) return;
      if (keyOnPlan(latest.current, shortcut)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [latest]);
}

/** Everything above, for the tools component. */
export function useTakeoffBehaviour(pageId: string, latest: RefObject<ToolContext>, shapes: Shape[]): void {
  useToolDisarming();
  useSheetSession(pageId);
  useFinishChainOnLeave(latest);
  useSelectionUpkeep(shapes);
  useBackoutUpkeep(shapes);
  usePlanShortcuts(latest);
}
