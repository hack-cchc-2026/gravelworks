import { Component, useMemo, type ReactNode } from 'react';
import { useLevels } from '../building/store';
import { useBuilding } from '../building/useBuilding';
import { useVista3D } from '../useVista3D';
import { Vista3DScene } from '../Vista3DScene';

export type ModelPreviewProps = {
  projectId: string;
  /** Class of the box of the model, which gives it its size. */
  className: string;
};

/**
 * A small model of the project that turns with the pointer: the whole building when its levels are set, otherwise the
 * first sheet. It shows nothing while there is nothing standing, or when the browser cannot draw it: whoever holds it
 * keeps its own text and link. It loads three.js, so it is only ever imported lazily.
 */
export function ModelPreview({ projectId, className }: ModelPreviewProps) {
  const view = useVista3D(projectId);
  const { levels } = useLevels(projectId);
  const isBuilding = levels.length > 0;
  // The partidas are passed once loaded, so the building is not lifted first without heights and then again.
  const building = useBuilding(levels, view.isLoading ? undefined : view.conditions, isBuilding);
  const lift = isBuilding ? building.lift : view.lift;
  const colors = useMemo(() => Object.fromEntries(view.conditions.map((condition) => [condition.id, condition.color])), [view.conditions]);

  if (view.error !== null || (isBuilding && building.error !== null)) return null;
  if (!lift) {
    const loading = view.isLoading || (isBuilding && building.isLoading);
    return loading ? <div className={`gw-skeleton ${className}`} aria-busy="true" aria-label="Cargando el modelo 3D" /> : null;
  }
  if (lift.solids.length === 0) return null;

  const what = isBuilding ? `del edificio, ${levels.length === 1 ? '1 nivel' : `${levels.length} niveles`}` : `de la hoja ${view.page?.name ?? ''}`;
  return (
    <SceneBoundary>
      <div className={className} role="img" aria-label={`Modelo 3D ${what}. Arrastra para girarlo.`}>
        <Vista3DScene solids={lift.solids} colors={colors} sheet={lift.sheet} bounds={lift.bounds} showFloor={false} recenter={0} still preview />
      </div>
    </SceneBoundary>
  );
}

/** Without WebGL the canvas throws when it starts: the preview then gives way to the text of the card. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('3D preview', error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
