import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, DoubleSide, Path, Shape, Vector2, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Bounds, BoxSolid, SlabSolid, Solid, Vec2, WallSolid } from './geometry';

/**
 * The only file that touches three. It draws the solids of `geometry.ts`: plan x is world X, plan y (down the
 * sheet) is world Z and up is Y, so the model looks like the sheet seen from above.
 */

/** Flat footprints sit a hair above the ground so they never fight with the floor or a slab. */
const FLAT_LIFT = 0.01;
/** The reference floor sits below every solid. */
const FLOOR_DROP = -0.02;
/** Direction the camera looks from, as a ratio of the size of the model. */
const VIEW_DIRECTION = new Vector3(0.55, 0.75, 0.95).normalize();

type SceneProps = {
  solids: Solid[];
  /** Color of each partida, by condition id. */
  colors: Record<string, string>;
  sheet: { width: number; depth: number } | null;
  /** Box around every solid of the sheet (visible or not), so hiding a partida never moves the camera. */
  bounds: Bounds | null;
  showFloor: boolean;
};

/** A color token of the design system, resolved by the browser. */
function tokenColor(name: string): Color {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return new Color(value || 'lightgray');
}

function Walls({ solid, color }: { solid: WallSolid; color: string }) {
  const dx = solid.b.x - solid.a.x;
  const dz = solid.b.y - solid.a.y;
  const turn = -Math.atan2(dz, dx);
  const middle = { x: (solid.a.x + solid.b.x) / 2, z: (solid.a.y + solid.b.y) / 2 };
  if (solid.height === 0) {
    return (
      <group position={[middle.x, FLAT_LIFT, middle.z]} rotation={[0, turn, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[solid.length, solid.thickness]} />
          <meshStandardMaterial color={color} side={DoubleSide} />
        </mesh>
      </group>
    );
  }
  return (
    <group position={[middle.x, solid.base + solid.height / 2, middle.z]} rotation={[0, turn, 0]}>
      <mesh>
        <boxGeometry args={[solid.length, solid.height, solid.thickness]} />
        <meshStandardMaterial color={color} />
      </mesh>
    </group>
  );
}

/** The outline and holes as a three Shape on the XY plane; Y is the opposite of the plan's Z, so the slab ends up unmirrored. */
function slabShape(outline: Vec2[], holes: Vec2[][]): Shape {
  const shape = new Shape(outline.map((p) => new Vector2(p.x, -p.y)));
  for (const ring of holes) shape.holes.push(new Path(ring.map((p) => new Vector2(p.x, -p.y))));
  return shape;
}

function Slab({ solid, color }: { solid: SlabSolid; color: string }) {
  const shape = useMemo(() => slabShape(solid.outline, solid.holes), [solid.outline, solid.holes]);
  const flat = solid.thickness === 0;
  return (
    <mesh position={[0, solid.base + (flat ? FLAT_LIFT : 0), 0]} rotation={[-Math.PI / 2, 0, 0]}>
      {flat ? <shapeGeometry args={[shape]} /> : <extrudeGeometry args={[shape, { depth: solid.thickness, bevelEnabled: false }]} />}
      <meshStandardMaterial color={color} side={DoubleSide} />
    </mesh>
  );
}

function Box({ solid, color }: { solid: BoxSolid; color: string }) {
  return (
    <mesh position={[solid.center.x, solid.base + solid.height / 2, solid.center.y]}>
      <boxGeometry args={[solid.width, solid.height, solid.depth]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

/** Orbit controls wired by hand: turn with the left button, zoom with the wheel, pan with the right button. */
function Controls({ bounds, sheet }: Pick<SceneProps, 'bounds' | 'sheet'>) {
  const get = useThree((state) => state.get);
  const dom = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const controls = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const orbit = new OrbitControls(get().camera, dom);
    const onChange = () => invalidate();
    orbit.addEventListener('change', onChange);
    controls.current = orbit;
    return () => {
      orbit.removeEventListener('change', onChange);
      orbit.dispose();
      controls.current = null;
    };
  }, [get, dom, invalidate]);

  // Frame the model whenever the sheet changes; the box is of the whole sheet, so hiding a partida does not move it.
  useEffect(() => {
    const orbit = controls.current;
    if (!orbit) return;
    const { camera } = get();
    const box = bounds ?? (sheet ? { minX: 0, maxX: sheet.width, minY: 0, maxY: sheet.depth, height: 0 } : null);
    if (!box) return;
    const center = new Vector3((box.minX + box.maxX) / 2, box.height / 2, (box.minY + box.maxY) / 2);
    const size = Math.max(box.maxX - box.minX, box.maxY - box.minY, box.height, 1);
    const distance = size * 1.4;
    camera.position.copy(center).addScaledVector(VIEW_DIRECTION, distance);
    camera.near = distance / 100;
    camera.far = distance * 20;
    camera.updateProjectionMatrix();
    orbit.target.copy(center);
    orbit.minDistance = size * 0.1;
    orbit.maxDistance = size * 8;
    orbit.update();
    invalidate();
  }, [bounds, sheet, get, invalidate]);

  return null;
}

export function Vista3DScene({ solids, colors, sheet, bounds, showFloor }: SceneProps) {
  const floorColor = useMemo(() => tokenColor('--color-surface-sunken'), []);
  const fallback = useMemo(() => tokenColor('--color-text-muted'), []);
  const colorOf = (conditionId: string) => colors[conditionId] ?? fallback.getStyle();

  return (
    <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 45, position: [10, 10, 10] }}>
      <ambientLight intensity={0.9} />
      <hemisphereLight args={[0xffffff, 0x9a9a9a, 0.8]} />
      <directionalLight position={[20, 40, 15]} intensity={1.6} />
      <Controls bounds={bounds} sheet={sheet} />
      {showFloor && sheet && (
        <mesh position={[sheet.width / 2, FLOOR_DROP, sheet.depth / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[sheet.width, sheet.depth]} />
          <meshStandardMaterial color={floorColor} />
        </mesh>
      )}
      {solids.map((solid) => {
        const color = colorOf(solid.conditionId);
        if (solid.kind === 'wall') return <Walls key={solid.id} solid={solid} color={color} />;
        if (solid.kind === 'slab') return <Slab key={solid.id} solid={solid} color={color} />;
        return <Box key={solid.id} solid={solid} color={color} />;
      })}
    </Canvas>
  );
}
