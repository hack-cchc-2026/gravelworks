import { SquareDashed } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Page } from '../../../api/types';
import { usePageShapes } from '../queries';
import { closeAreaMenu, useTakeoffStore } from '../takeoffStore';
import { startBackout } from './areaTool';

/**
 * The menu of an area, opened with the right button over it (see `contextMenuOnPlan`), at
 * the pointer. «Agregar hueco» turns the hole tool on for that area. Esc, a click outside,
 * the wheel or a resize close it.
 */
export function AreaMenu({ page }: { page: Page }) {
  const menu = useTakeoffStore((state) => state.areaMenu);
  const shapes = usePageShapes(page.id).data;
  const area = menu ? shapes?.find((shape) => shape.id === menu.shapeId && shape.type === 'polygon') : undefined;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return undefined;
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAreaMenu();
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
  return (
    <div
      ref={ref}
      className="gw-menu-anchor gw-takeoff-menu"
      // The position is data (where the right button was), like the colour of a swatch.
      style={{ left: menu.clientX, top: menu.clientY }}
    >
      <div className="gw-menu" role="menu" aria-label="Área">
        <button type="button" className="gw-menu__item" role="menuitem" onClick={() => startBackout(area)}>
          <SquareDashed aria-hidden="true" />
          Agregar hueco
          <span className="gw-kbd">H</span>
        </button>
      </div>
    </div>
  );
}
