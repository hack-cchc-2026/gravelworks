import { lazy, Suspense } from 'react';

// three.js is large: the 3D view loads in its own chunk, only when someone opens it.
const Vista3DScreen = lazy(() => import('./Vista3DScreen').then((module) => ({ default: module.Vista3DScreen })));

export function LazyVista3DScreen() {
  return (
    <Suspense fallback={<div className="gw-page" aria-busy="true" aria-label="Cargando la vista 3D" />}>
      <Vista3DScreen />
    </Suspense>
  );
}
