import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Path,
  type PerspectiveCamera,
  Shape,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { frameBounds } from './framing';
import type { Bounds, BoxSolid, SlabSolid, Solid, Vec2, WallSolid } from './geometry';

/**
 * The only file that touches three. It draws the solids of `geometry.ts`: plan x is world X, plan y (down the
 * sheet) is world Z and up is Y, so the model looks like the sheet seen from above.
 */

/** Flat footprints sit a hair above the ground so they never fight with the floor or a slab. */
const FLAT_LIFT = 0.01;
/** The reference floor sits below every solid. */
const FLOOR_DROP = -0.02;
/** Edges between faces sharper than this angle, in degrees, are drawn. */
const EDGE_ANGLE = 25;
/** Opacity of the soft outline of the volumes. */
const EDGE_OPACITY = 0.45;
/** A marker (a count item without measures) is drawn at least this share of the longest side of the model, so it is seen from the isometric view. */
const MARKER_MIN_SHARE = 0.025;
/** A grid of 1 m, unless it would be too dense to read: then it widens by these steps. */
const GRID_MAX_LINES = 160;
const GRID_STEPS_M = [1, 2, 5, 10, 20, 50];

type SceneProps = {
  solids: Solid[];
  /** Color of each partida, by condition id. */
  colors: Record<string, string>;
  sheet: { width: number; depth: number } | null;
  /** Box around every solid of the sheet (visible or not), so hiding a partida never moves the camera. */
  bounds: Bounds | null;
  showFloor: boolean;
  /** Image of the sheet, laid on the floor. Without it (or if it fails to load) the floor is a plain grid. */
  floorImage?: string | null;
  /** Changes every time the person asks to center the model again. */
  recenter: number;
};

/** A color token of the design system, resolved by the browser. */
function tokenColor(name: string, fallback = 'lightgray'): Color {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return new Color(value || fallback);
}

/** Frees a geometry made by hand when it is replaced or the mesh leaves the scene. */
function useDispose(value: { dispose: () => void }) {
  useEffect(() => () => value.dispose(), [value]);
}

function Outline({ geometry, color }: { geometry: BufferGeometry; color: string }) {
  const edges = useMemo(() => new EdgesGeometry(geometry, EDGE_ANGLE), [geometry]);
  useDispose(edges);
  return (
    <lineSegments geometry={edges}>
      <lineBasicMaterial color={color} transparent opacity={EDGE_OPACITY} />
    </lineSegments>
  );
}

function Walls({ solid, color, edge }: { solid: WallSolid; color: string; edge: string }) {
  const dx = solid.b.x - solid.a.x;
  const dz = solid.b.y - solid.a.y;
  const turn = -Math.atan2(dz, dx);
  const middle = { x: (solid.a.x + solid.b.x) / 2, z: (solid.a.y + solid.b.y) / 2 };
  const flat = solid.height === 0;
  const geometry = useMemo(
    () => (flat ? new BoxGeometry(solid.length, FLAT_LIFT, solid.thickness) : new BoxGeometry(solid.length, solid.height, solid.thickness)),
    [flat, solid.length, solid.height, solid.thickness],
  );
  useDispose(geometry);
  return (
    <group position={[middle.x, flat ? FLAT_LIFT / 2 : solid.base + solid.height / 2, middle.z]} rotation={[0, turn, 0]}>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={color} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
      </mesh>
      {!flat && <Outline geometry={geometry} color={edge} />}
    </group>
  );
}

/** The outline and holes as a three Shape on the XY plane; Y is the opposite of the plan's Z, so the slab ends up unmirrored. */
function slabShape(outline: Vec2[], holes: Vec2[][]): Shape {
  const shape = new Shape(outline.map((p) => new Vector2(p.x, -p.y)));
  for (const ring of holes) shape.holes.push(new Path(ring.map((p) => new Vector2(p.x, -p.y))));
  return shape;
}

function Slab({ solid, color, edge }: { solid: SlabSolid; color: string; edge: string }) {
  const flat = solid.thickness === 0;
  const geometry = useMemo(
    () => new ExtrudeGeometry(slabShape(solid.outline, solid.holes), { depth: flat ? FLAT_LIFT : solid.thickness, bevelEnabled: false }),
    [solid.outline, solid.holes, solid.thickness, flat],
  );
  useDispose(geometry);
  return (
    <group position={[0, solid.base + (flat ? FLAT_LIFT : 0), 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={color} side={DoubleSide} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
      </mesh>
      {!flat && <Outline geometry={geometry} color={edge} />}
    </group>
  );
}

/** A count item with full dimensions is a box; one without them is a marker, drawn as a cylinder so it reads as a point, not a piece. */
function Box({ solid, color, edge, markerMin }: { solid: BoxSolid; color: string; edge: string; markerMin: number }) {
  const marker = solid.flags.includes('marker');
  // Only a marker grows with the model: a measured piece keeps its measures.
  const size = marker ? Math.max(solid.width, markerMin) : solid.width;
  const height = marker ? size : solid.height;
  const geometry = useMemo(
    () => (marker ? new CylinderGeometry(size / 2, size / 2, height, 20) : new BoxGeometry(solid.width, solid.height, solid.depth)),
    [marker, size, height, solid.width, solid.height, solid.depth],
  );
  useDispose(geometry);
  return (
    <group position={[solid.center.x, solid.base + height / 2, solid.center.y]}>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={color} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
      </mesh>
      <Outline geometry={geometry} color={edge} />
    </group>
  );
}

/** The image of the sheet as a texture, or `null` while it loads or if it cannot be read (the floor then falls back to a grid). */
function useSheetTexture(url: string | null | undefined): Texture | null {
  const invalidate = useThree((state) => state.invalidate);
  const [loaded, setLoaded] = useState<{ url: string; texture: Texture } | null>(null);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let texture: Texture | null = null;
    const loader = new TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (made) => {
        if (cancelled) {
          made.dispose();
          return;
        }
        made.colorSpace = SRGBColorSpace;
        made.anisotropy = 8;
        texture = made;
        setLoaded({ url, texture: made });
        invalidate();
      },
      undefined,
      () => undefined,
    );
    return () => {
      cancelled = true;
      texture?.dispose();
    };
  }, [url, invalidate]);

  return loaded && loaded.url === url ? loaded.texture : null;
}

/** Lines every `step` meters over the sheet, as pairs of points on the ground. */
function gridGeometry(width: number, depth: number): BufferGeometry {
  const step = GRID_STEPS_M.find((candidate) => width / candidate + depth / candidate <= GRID_MAX_LINES) ?? GRID_STEPS_M[GRID_STEPS_M.length - 1];
  const points: number[] = [];
  for (let x = 0; x <= width + 1e-6; x += step) points.push(x, 0, 0, x, 0, depth);
  for (let z = 0; z <= depth + 1e-6; z += step) points.push(0, 0, z, width, 0, z);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return geometry;
}

/** The ground of the sheet: its image when there is one, otherwise a faint surface with a grid of 1 m. */
function Floor({ sheet, image, surface, line }: { sheet: { width: number; depth: number }; image: string | null | undefined; surface: string; line: string }) {
  const texture = useSheetTexture(image);
  const grid = useMemo(() => gridGeometry(sheet.width, sheet.depth), [sheet.width, sheet.depth]);
  useDispose(grid);
  return (
    <group position={[0, FLOOR_DROP, 0]}>
      <mesh position={[sheet.width / 2, 0, sheet.depth / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[sheet.width, sheet.depth]} />
        {texture ? <meshBasicMaterial map={texture} toneMapped={false} /> : <meshStandardMaterial color={surface} />}
      </mesh>
      {!texture && (
        <lineSegments geometry={grid} position={[0, 0.005, 0]}>
          <lineBasicMaterial color={line} transparent opacity={0.5} />
        </lineSegments>
      )}
    </group>
  );
}

/**
 * Orbit controls wired by hand: turn with the left button, zoom with the wheel, pan with the right button. The camera
 * is placed on the isometric framing of the model when the sheet changes, when the canvas first has a size and on
 * every `recenter`.
 */
function Controls({ bounds, sheet, recenter }: Pick<SceneProps, 'bounds' | 'sheet' | 'recenter'>) {
  const get = useThree((state) => state.get);
  const dom = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const hasSize = useThree((state) => state.size.width > 0 && state.size.height > 0);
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

  // The box is of the whole sheet, so hiding a partida does not move the camera.
  useEffect(() => {
    const orbit = controls.current;
    if (!orbit || !hasSize) return;
    const { camera, size } = get();
    const box = bounds ?? (sheet ? { minX: 0, maxX: sheet.width, minY: 0, maxY: sheet.depth, height: 0 } : null);
    if (!box) return;
    const perspective = camera as PerspectiveCamera;
    const framing = frameBounds(box, { fov: perspective.fov, aspect: size.width / size.height });
    camera.position.set(...framing.position);
    camera.near = Math.max(framing.distance / 200, 0.05);
    camera.far = framing.distance * 20;
    camera.updateProjectionMatrix();
    orbit.target.set(...framing.target);
    orbit.minDistance = framing.radius * 0.2;
    orbit.maxDistance = framing.distance * 6;
    orbit.update();
    invalidate();
    // `recenter` is the trigger of the "Centrar" button: it is not read, it only re-runs this.
  }, [bounds, sheet, recenter, hasSize, get, invalidate]);

  return null;
}

/** Where the lights point: a key light from the camera's side, so each face of a volume has its own tone, and a soft fill from behind. */
const KEY_LIGHT = new Vector3(0.35, 0.85, 0.55).multiplyScalar(60).toArray();
const FILL_LIGHT = new Vector3(-0.8, 0.35, -0.4).multiplyScalar(60).toArray();

export function Vista3DScene({ solids, colors, sheet, bounds, showFloor, floorImage, recenter }: SceneProps) {
  const floorColor = useMemo(() => tokenColor('--color-surface-sunken'), []);
  const gridColor = useMemo(() => tokenColor('--color-border-strong', '#8a8478'), []);
  const edgeColor = useMemo(() => tokenColor('--color-ink', '#222222').getStyle(), []);
  const fallback = useMemo(() => tokenColor('--color-text-muted'), []);
  const markerMin = bounds ? Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * MARKER_MIN_SHARE : 0;
  const colorOf = (conditionId: string) => colors[conditionId] ?? fallback.getStyle();

  return (
    <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 30, position: [10, 10, 10] }}>
      <ambientLight intensity={0.55} />
      <hemisphereLight args={[0xffffff, 0x8a8a8a, 0.6]} />
      <directionalLight position={KEY_LIGHT as [number, number, number]} intensity={2.2} />
      <directionalLight position={FILL_LIGHT as [number, number, number]} intensity={0.5} />
      <Controls bounds={bounds} sheet={sheet} recenter={recenter} />
      {showFloor && sheet && <Floor sheet={sheet} image={floorImage} surface={floorColor.getStyle()} line={gridColor.getStyle()} />}
      {solids.map((solid) => {
        const color = colorOf(solid.conditionId);
        if (solid.kind === 'wall') return <Walls key={solid.id} solid={solid} color={color} edge={edgeColor} />;
        if (solid.kind === 'slab') return <Slab key={solid.id} solid={solid} color={color} edge={edgeColor} />;
        return <Box key={solid.id} solid={solid} color={color} edge={edgeColor} markerMin={markerMin} />;
      })}
    </Canvas>
  );
}
