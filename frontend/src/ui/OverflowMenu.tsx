import { MoreVertical } from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import './overflow-menu.css';
import { placeMenu, type Place, type Spacing } from './placeMenu';

export type OverflowMenuItem = {
  /** Unique inside the menu; the label is used when there is none. */
  key?: string;
  label: string;
  icon?: ReactNode;
  /** Shown as a tooltip; the accessible name stays the label. */
  title?: string;
  /** Red text: the item deletes or drops something. It still asks before doing it. */
  danger?: boolean;
  disabled?: boolean;
  /** An action. */
  onSelect?: () => void;
  /** A route of the app, opened as a link. */
  to?: string;
  /** A plain link (a file the backend builds); with `download`, it is downloaded. */
  href?: string;
  download?: string;
};

export type OverflowMenuProps = {
  items: readonly (OverflowMenuItem | false | null | undefined)[];
  /** Accessible name of the ⋮ button, and of the menu. */
  label?: string;
  /** The ⋮ button, so the caller can bring the focus back to it. */
  buttonRef?: Ref<HTMLButtonElement>;
  /** Extra class of the ⋮ button. */
  className?: string;
  /** Data attributes for the ⋮ button (`data-*`), for callers that find it in the DOM. */
  buttonData?: Record<`data-${string}`, string | boolean>;
};

/** The spacing of the menu, read from its CSS so it follows tokens.css. */
function spacingOf(menu: HTMLElement): Spacing {
  const style = getComputedStyle(menu);
  const read = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  return { gap: read('--gw-overflow-gap'), edge: read('--gw-overflow-edge') };
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

/**
 * The «⋮» button with the secondary actions of a row or a head. The primary action stays visible next to it;
 * everything else goes here. Keyboard: arrows, Home and End move, Enter and Space choose, Escape closes and
 * returns the focus to the button. A click outside closes it. The menu lives at the end of the page, so a list
 * that scrolls or clips does not cut it.
 */
export function OverflowMenu({ items, label = 'Más acciones', buttonRef, className, buttonData }: OverflowMenuProps) {
  const shown = items.filter((item): item is OverflowMenuItem => Boolean(item));
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const focusTarget = useRef<'first' | 'last'>('first');

  const enabledItems = () =>
    Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []).filter(
      (item) => item.getAttribute('aria-disabled') !== 'true',
    );

  // Placed before the first paint, so the menu never shows up in the wrong place.
  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const size = menu.current.getBoundingClientRect();
    const view = { width: window.innerWidth, height: window.innerHeight };
    setPlace(placeMenu(button.current.getBoundingClientRect(), size, view, spacingOf(menu.current)));
  }, [open]);

  // Into the menu once it is placed (while it is measured it is hidden, and a hidden element takes no focus).
  useEffect(() => {
    if (!open || !place) return;
    const list = enabledItems();
    (focusTarget.current === 'last' ? list[list.length - 1] : list[0])?.focus({ preventScroll: true });
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menu.current?.contains(target) || button.current?.contains(target)) return;
      setOpen(false);
    }
    // The menu is placed once: if the page moves under it, it closes instead of floating away.
    function onMove(event: Event) {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return;
      setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  if (shown.length === 0) return null;

  function show(target: 'first' | 'last') {
    focusTarget.current = target;
    setPlace(null);
    setOpen(true);
  }

  function closeAndFocusButton() {
    setOpen(false);
    button.current?.focus();
  }

  function onButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    // With every option disabled the focus stays on the button: Escape closes from there too.
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    show(event.key === 'ArrowUp' ? 'last' : 'first');
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // The keys of an open menu are the menu's: a shortcut of the page (Delete, Space on the plan) must not run too.
    if (event.key !== 'Tab') event.stopPropagation();
    const list = enabledItems();
    const index = list.findIndex((item) => item === document.activeElement);
    const move = (to: number) => {
      event.preventDefault();
      list[(to + list.length) % list.length]?.focus({ preventScroll: true });
    };
    switch (event.key) {
      case ' ':
        // A button takes Space by itself; a link only takes Enter.
        if (document.activeElement instanceof HTMLAnchorElement) {
          event.preventDefault();
          document.activeElement.click();
        }
        break;
      case 'ArrowDown':
        move(index + 1);
        break;
      case 'ArrowUp':
        move(index < 0 ? list.length - 1 : index - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(list.length - 1);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        closeAndFocusButton();
        break;
      case 'Tab':
        // Back to the button first, so Tab goes on from where the menu was opened.
        closeAndFocusButton();
        break;
    }
  }

  function choose(item: OverflowMenuItem) {
    if (item.disabled) return;
    closeAndFocusButton();
    item.onSelect?.();
  }

  // A link is closed after the click: closing right away could remove it before the browser follows it.
  function closeAfterLink() {
    setTimeout(() => setOpen(false), 0);
  }

  const style = place ? ({ top: place.top, left: place.left } as CSSProperties) : undefined;

  return (
    <>
      <button
        ref={(node) => {
          button.current = node;
          assignRef(buttonRef, node);
        }}
        type="button"
        className={className ? `gw-icon-btn gw-icon-btn--sm gw-overflow__button ${className}` : 'gw-icon-btn gw-icon-btn--sm gw-overflow__button'}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? setOpen(false) : show('first'))}
        onKeyDown={onButtonKeyDown}
        {...buttonData}
      >
        <MoreVertical aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            id={menuId}
            ref={menu}
            className={place ? 'gw-menu gw-overflow__menu' : 'gw-menu gw-overflow__menu is-measuring'}
            style={style}
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKeyDown}
          >
            {shown.map((item) => {
              const key = item.key ?? item.label;
              const className = item.danger ? 'gw-menu__item gw-menu__item--danger' : 'gw-menu__item';
              const content = (
                <>
                  {item.icon}
                  {item.label}
                </>
              );
              if (!item.disabled && item.to !== undefined) {
                return (
                  <Link key={key} role="menuitem" tabIndex={-1} className={className} to={item.to} title={item.title} onClick={closeAfterLink}>
                    {content}
                  </Link>
                );
              }
              if (!item.disabled && item.href !== undefined) {
                return (
                  <a
                    key={key}
                    role="menuitem"
                    tabIndex={-1}
                    className={className}
                    href={item.href}
                    download={item.download}
                    title={item.title}
                    onClick={closeAfterLink}
                  >
                    {content}
                  </a>
                );
              }
              return (
                <button
                  key={key}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={className}
                  title={item.title}
                  aria-disabled={item.disabled || undefined}
                  onClick={() => choose(item)}
                >
                  {content}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
