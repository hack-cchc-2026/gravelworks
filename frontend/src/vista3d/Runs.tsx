import { useMemo } from 'react';
import { CylinderGeometry, Quaternion, Vector3 } from 'three';
import type { Run } from '../capas/runs';

/** Radius of a tube, in meters: thin, they are conduits and pipes. */
const TUBE_RADIUS_M = 0.04;

/** The runs of the installations as thin tubes: one cylinder per segment, x of the plan to X, y to Z. */
export function Runs({ runs }: { runs: readonly Run[] }) {
  const unit = useMemo(() => new CylinderGeometry(TUBE_RADIUS_M, TUBE_RADIUS_M, 1, 8), []);
  const segments = useMemo(
    () =>
      runs.flatMap((run) =>
        run.points.slice(1).flatMap((b, i) => {
          const a = run.points[i];
          const from = new Vector3(a.x, run.height, a.y);
          const to = new Vector3(b.x, run.height, b.y);
          const length = from.distanceTo(to);
          if (length < 0.01) return [];
          const quaternion = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
          return [{ key: `${run.id}:${i}`, color: run.color, length, position: from.clone().add(to).multiplyScalar(0.5), quaternion }];
        }),
      ),
    [runs],
  );
  return (
    <group name="instalaciones">
      {segments.map((segment) => (
        <mesh key={segment.key} geometry={unit} position={segment.position} quaternion={segment.quaternion} scale={[1, segment.length, 1]}>
          <meshStandardMaterial color={segment.color} />
        </mesh>
      ))}
    </group>
  );
}
