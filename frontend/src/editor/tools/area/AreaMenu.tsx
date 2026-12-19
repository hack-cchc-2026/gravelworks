import { SquareDashed } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Page } from '../../../api/types';
import { usePageShapes } from '../queries';
import { closeAreaMenu, useTakeoffStore } from '../takeoffStore';
import { startBackout } from './areaTool';

type Flip = { left: boolean; up: boolean };
const NO_FLIP: Flip = { left: false, up: false };

/**
 * The menu of an area, opened with the right button over it (see `contextMenuOnPlan`), at
 * the pointer. «Agregar hueco» turns the hole tool on for that area. Esc, a click outside,
 * the wheel or a resize close it; Esc gives the focus back to what had it. Near the right or
 * bottom edge of the window it opens to the left or upwards. If its area goes (undone,
 * deleted) it closes for good.
 */
export function AreaMenu({ page }: { page: Page }) {
  const menu = useTakeoffStore((state) => state.areaMenu);
  const shapes = usePageShapes(page.id).data;
  const area = menu ? shapes?.find((shape) => shape.id === menu.shapeId && shape.type === 'polygon') : undefined;
  const ref = useRef<HTMLDivElement>(null);
  const [flip, setFlip] = useState<Flip>(NO_FLIP);

  // Its area is gone: the menu must not come back with a redo.
  useEffect(() => {
    if (menu && shapes && !area) closeAreaMenu();
  }, [menu, shapes, area]);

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

  useEffect(() => {
    if (!menu) return undefined;
    const before = document.activeElement;
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      closeAreaMenu();
      if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus();
      else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !ref.current?.contains(event.target)) closeAreaMenu();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('wheel', closeAreaMenu, true);
    window.addEventListener('resize', closeAreaMenu);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('wheel', closeAreaMenu, true);
      window.removeEventListener('resize', closeAreaMenu);
    };
  }, [menu]);

  if (!menu || !area) return null;
  const classes = ['gw-menu', flip.left && 'gw-menu--end', flip.up && 'gw-menu--up'].filter(Boolean).join(' ');
  return (
    <div
      ref={ref}
      className="gw-menu-anchor gw-takeoff-menu"
      // The position is data (where the right button was), like the colour of a swatch.
      style={{ left: menu.clientX, top: menu.clientY }}
    >
      <div className={classes} role="menu" aria-label="Área">
        <button type="button" className="gw-menu__item" role="menuitem" onClick={() => startBackout(area)}>
          <SquareDashed aria-hidden="true" />
          Agregar hueco
          <span className="gw-kbd">H</span>
        </button>
      </div>
    </div>
  );
}
