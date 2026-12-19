import {
  CirclePlus,
  Focus,
  MousePointer2,
  PenLine,
  Pentagon,
  Redo2,
  SquareDashed,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Page, Shape } from '../../api/types';
import { useActiveCondition, useConditions } from '../../conditions/queries';
import { useConditionsStore } from '../../conditions/store';
import { useToolStore } from '../toolStore';
import { usePlanView } from '../viewContext';
import { ZOOM_MIN } from '../zoom';
import { PlanZoomContext } from '../zoomContext';
import { startBackout } from './area/areaTool';
import { armToolFor, toolForKind } from './arming';
import { useShapeCommands } from './commands';
import { contextMenuFromKeyboard, contextMenuOnPlan } from './contextMenu';
import { drawableShapes } from './geometry';
import { deleteSelection } from './interaction';
import { isMenuKey, keysBelongElsewhere, SHORTCUT_LABEL } from './keys';
import { usePageShapes } from './queries';
import { canRedo, canUndo, closeContextMenu, useTakeoffStore } from './takeoffStore';

const NO_SHAPES: Shape[] = [];

type Flip = { left: boolean; up: boolean };
const NO_FLIP: Flip = { left: false, up: false };

type Item = {
  key: string;
  label: string;
  icon: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  /** A tool: shown as a radio item, checked while it is the one in use. */
  checked?: boolean;
  /** Starts a new group, behind a separator. */
  group?: boolean;
  run: () => void;
};

const icon = (Icon: LucideIcon) => <Icon aria-hidden="true" />;

type Props = {
  page: Page;
  /** The viewer: the right button counts over its canvas; the menu key, with the focus in it (or nowhere). */
  frame: RefObject<HTMLElement | null>;
};

/**
 * The menu of the plan, opened with the right button over the canvas (or the menu key, or
 * Shift+F10), at the pointer. Over a shape: «Agregar hueco» (an area), «Activar» its partida and
 * «Eliminar», with the same «Deshacer» notice as Supr. Over an empty spot: «Deshacer», «Rehacer»,
 * «Ajustar» and the tools. Each action shows its shortcut. Arrows, Home and End move; Esc closes
 * and gives the focus back; a click outside, the wheel, a scroll or a resize close it. Near the
 * right or bottom edge of the window it opens to the left or upwards. Rendered in the viewer's
 * overlay, so it reaches the plan view and its zoom.
 */
export function CanvasContextMenu({ page, frame }: Props) {
  const view = usePlanView();
  const zoom = useContext(PlanZoomContext);
  const menu = useTakeoffStore((state) => state.contextMenu);
  const selection = useTakeoffStore((state) => state.selection);
  const undoable = useTakeoffStore((state) => canUndo(state, page.id));
  const redoable = useTakeoffStore((state) => canRedo(state, page.id));
  const armedId = useTakeoffStore((state) => state.armedConditionId);
  const tool = useToolStore((state) => state.tool);
  const shapesQuery = usePageShapes(page.id).data;
  const shapes = shapesQuery ?? NO_SHAPES;
  const conditions = useConditions(page.project_id).data;
  const active = useActiveCondition(page.project_id);
  const commands = useShapeCommands(page.id, page.project_id);
  const drawables = useMemo(() => drawableShapes(shapes, conditions ?? []), [shapes, conditions]);
  const ref = useRef<HTMLDivElement>(null);
  const [flip, setFlip] = useState<Flip>(NO_FLIP);

  // What the listeners read: they act between renders.
  const latest = useRef({ view, shapes, drawables });
  useLayoutEffect(() => {
    latest.current = { view, shapes, drawables };
  });

  const target = menu?.shapeId ? shapes.find((shape) => shape.id === menu.shapeId) : undefined;
  const lost = Boolean(menu?.shapeId && shapesQuery && !target);

  // Its shape is gone (undone, deleted): the menu must not come back with a redo.
  useEffect(() => {
    if (lost) closeContextMenu();
  }, [lost]);

  // The right button over the canvas. Elsewhere in the viewer (the rail, the notices) the browser keeps its menu.
  useEffect(() => {
    const el = frame.current;
    if (!el) return undefined;
    const onContextMenu = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.gw-viewer__stage')) return;
      const { view: current, drawables: items } = latest.current;
      const point = current.clientToPlan(event.clientX, event.clientY);
      if (contextMenuOnPlan({ drawables: items, fit: current.fit, zoom: current.zoom }, point, event)) event.preventDefault();
    };
    el.addEventListener('contextmenu', onContextMenu);
    return () => el.removeEventListener('contextmenu', onContextMenu);
  }, [frame]);

  // The menu key and Shift+F10, with the focus in the viewer or nowhere.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isMenuKey(event) || keysBelongElsewhere(event.target)) return;
      const el = frame.current;
      if (!el) return;
      const inViewer = event.target === document.body || (event.target instanceof Node && el.contains(event.target));
      if (!inViewer) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      const inside = (x: number, y: number) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
      const centre = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      contextMenuFromKeyboard(
        latest.current.shapes,
        (point) => {
          const at = latest.current.view.planToClient(point);
          return inside(at.x, at.y) ? at : null;
        },
        centre,
      );
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [frame]);

  // Measured opening to the right and down; flipped if that leaves the window.
  useLayoutEffect(() => {
    setFlip(NO_FLIP);
  }, [menu]);
  useLayoutEffect(() => {
    if (flip !== NO_FLIP) return;
    const box = ref.current?.querySelector('.gw-menu')?.getBoundingClientRect();
    if (!box) return;
    const left = box.right > window.innerWidth;
    const up = box.bottom > window.innerHeight;
    if (left || up) setFlip({ left, up });
  });

  const open = Boolean(menu) && !lost;
  const before = useRef<Element | null>(null);

  /** Closes and gives the focus back to what had it (or to nobody, as after a right click). */
  const close = () => {
    closeContextMenu();
    const previous = before.current;
    if (previous instanceof HTMLElement && previous !== document.body && previous.isConnected) previous.focus();
    else if (document.activeElement instanceof HTMLElement && ref.current?.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  };
  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    if (!open) return undefined;
    // Moved to another spot while open: what had the focus before is still the same.
    if (!ref.current?.contains(document.activeElement)) before.current = document.activeElement;
    enabledItems(ref.current)[0]?.focus();
    // Esc in capture: the plan's own Esc (back to Seleccionar, nothing selected) must not run too.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeRef.current();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !ref.current?.contains(event.target)) closeContextMenu();
    };
    // The browser's menu (the menu key fires it too) never shows over this one.
    const onContextMenu = (event: MouseEvent) => {
      if (event.target instanceof Node && ref.current?.contains(event.target)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('wheel', closeContextMenu, true);
    window.addEventListener('scroll', closeContextMenu, true);
    window.addEventListener('resize', closeContextMenu);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('wheel', closeContextMenu, true);
      window.removeEventListener('scroll', closeContextMenu, true);
      window.removeEventListener('resize', closeContextMenu);
    };
  }, [open, menu]);

  if (!menu || lost) return null;

  const items: Item[] = [];
  if (target) {
    const partida = conditions?.find((condition) => condition.id === target.condition_id);
    if (target.type === 'polygon' && selection.length === 1 && selection[0] === target.id) {
      items.push({ key: 'hole', label: 'Agregar hueco', icon: icon(SquareDashed), shortcut: SHORTCUT_LABEL.hole, run: () => startBackout(target) });
    }
    if (partida && partida.id !== active?.id) {
      items.push({
        key: 'activate',
        label: `Activar «${partida.name}»`,
        // The colour of the partida is data, like any swatch.
        icon: <span className="gw-swatch" style={{ '--swatch': partida.color } as CSSProperties} aria-hidden="true" />,
        run: () => useConditionsStore.getState().setActiveCondition(partida.id),
      });
    }
    items.push({
      key: 'delete',
      label: 'Eliminar',
      icon: icon(Trash2),
      shortcut: SHORTCUT_LABEL.delete,
      danger: true,
      group: items.length > 0,
      run: () => deleteSelection({ shapes, commands }),
    });
  } else {
    items.push(
      { key: 'undo', label: 'Deshacer', icon: icon(Undo2), shortcut: SHORTCUT_LABEL.undo, disabled: !undoable, run: () => void commands.undo() },
      { key: 'redo', label: 'Rehacer', icon: icon(Redo2), shortcut: SHORTCUT_LABEL.redo, disabled: !redoable, run: () => void commands.redo() },
      { key: 'fit', label: 'Ajustar', icon: icon(Focus), disabled: !zoom || zoom.zoom <= ZOOM_MIN, run: () => zoom?.fit() },
      {
        key: 'select',
        label: 'Seleccionar',
        icon: icon(MousePointer2),
        shortcut: SHORTCUT_LABEL.escape,
        checked: tool === 'select',
        group: true,
        run: () => useToolStore.getState().setTool('select'),
      },
    );
    const measuring = toolForKind(active?.kind);
    if (active && measuring) {
      const Icon = active.kind === 'linear' ? PenLine : active.kind === 'area' ? Pentagon : CirclePlus;
      items.push({
        key: 'measure',
        label: `Medir «${active.name}»`,
        icon: icon(Icon),
        checked: tool === measuring && armedId === active.id,
        run: () => armToolFor(active),
      });
    }
  }

  const choose = (item: Item) => {
    close();
    item.run();
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // The plan's shortcuts (Supr, Ctrl+Z, H) wait until the menu is closed.
    event.stopPropagation();
    const list = enabledItems(ref.current);
    const index = list.findIndex((item) => item === document.activeElement);
    const move = (to: number) => {
      event.preventDefault();
      list[(to + list.length) % list.length]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        return move(index + 1);
      case 'ArrowUp':
        return move(index < 0 ? list.length - 1 : index - 1);
      case 'Home':
        return move(0);
      case 'End':
        return move(list.length - 1);
      case 'Tab':
        event.preventDefault();
        return close();
      default:
    }
  };

  const classes = ['gw-menu', flip.left && 'gw-menu--end', flip.up && 'gw-menu--up'].filter(Boolean).join(' ');
  return (
    <div
      ref={ref}
      className="gw-menu-anchor gw-takeoff-menu"
      // The position is data (where the right button was), like the colour of a swatch.
      style={{ left: menu.clientX, top: menu.clientY }}
    >
      <div className={classes} role="menu" aria-label={target ? 'Forma' : 'Plano'} onKeyDown={onMenuKeyDown}>
        {items.map((item) => (
          <MenuEntry key={item.key} item={item} onChoose={choose} />
        ))}
      </div>
    </div>
  );
}

function MenuEntry({ item, onChoose }: { item: Item; onChoose: (item: Item) => void }) {
  const radio = item.checked !== undefined;
  return (
    <>
      {item.group && <div className="gw-menu__sep" role="separator" />}
      <button
        type="button"
        className={item.danger ? 'gw-menu__item gw-menu__item--danger' : 'gw-menu__item'}
        role={radio ? 'menuitemradio' : 'menuitem'}
        aria-checked={radio ? item.checked : undefined}
        aria-keyshortcuts={item.shortcut ? ariaKeys(item.shortcut) : undefined}
        disabled={item.disabled}
        onClick={() => onChoose(item)}
      >
        {item.icon}
        {item.label}
        {item.shortcut && (
          <span className="gw-takeoff-menu__key" aria-hidden="true">
            {item.shortcut}
          </span>
        )}
      </button>
    </>
  );
}

/** The shortcut as `aria-keyshortcuts` writes it: «Ctrl+Shift+Z» → «Control+Shift+Z», «Supr» → «Delete». */
function ariaKeys(label: string): string {
  return label.replace('Ctrl', 'Control').replace('Supr', 'Delete').replace('Esc', 'Escape');
}

function enabledItems(root: HTMLElement | null): HTMLButtonElement[] {
  return Array.from(root?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? []);
}
