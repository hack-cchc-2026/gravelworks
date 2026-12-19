import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { clipLeftOf, DEFAULT_PERCENT, percentAfterKey, percentFromPointer, type PixelRect } from './compare';

/**
 * "Comparar con el plano": the image of the sheet laid over the 3D canvas, cut at a divider that the person drags.
 * Left of the divider is the plan in 2D, right of it the model in 3D. `rect` is where the scene says the sheet falls
 * on the canvas, so the image sits exactly on the floor of the model; until it is known the image is not drawn.
 */
export function PlanCompare({ image, rect, onImageError }: { image: string; rect: PixelRect | null; onImageError: () => void }) {
  const [percent, setPercent] = useState(DEFAULT_PERCENT);
  const root = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const moveTo = (clientX: number) => {
    const box = root.current?.getBoundingClientRect();
    if (box) setPercent(percentFromPointer(clientX, box.left, box.width));
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    moveTo(event.clientX);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) moveTo(event.clientX);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = percentAfterKey(percent, event.key, event.shiftKey);
    if (next === null) return;
    event.preventDefault();
    setPercent(next);
  };

  const shown = Math.round(percent);
  return (
    <div className="gw-vista3d__compare" ref={root}>
      <div className="gw-vista3d__plan" style={{ clipPath: clipLeftOf(percent) }} aria-hidden="true">
        {rect && (
          <img
            className="gw-vista3d__plan-img"
            src={image}
            alt=""
            draggable={false}
            style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
            onError={onImageError}
          />
        )}
      </div>
      <span className="gw-vista3d__tag gw-vista3d__tag--plan">Plano</span>
      <span className="gw-vista3d__tag gw-vista3d__tag--model">Modelo 3D</span>
      <div
        className="gw-vista3d__divider"
        style={{ left: `${percent}%` }}
        role="slider"
        tabIndex={0}
        aria-label="Divisor entre el plano y el modelo 3D"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={`Plano ${shown} %, modelo 3D ${100 - shown} %`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <span className="gw-vista3d__handle" aria-hidden="true">
          <span className="gw-vista3d__grip" />
          <span className="gw-vista3d__grip" />
        </span>
      </div>
    </div>
  );
}
