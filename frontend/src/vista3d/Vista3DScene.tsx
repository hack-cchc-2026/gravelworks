import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  type Group,
  type InstancedMesh,
  Object3D,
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
import { levelsFor, MAQUETA_PALETTE, roadDashes, shadowReach, sceneryBounds, sunPosition, terrainFor, TREE, treeBaseScale, treePositions, type Rect, type Terrain, type Tree } from './diorama';
import { BIRD_AZIMUTH, BIRD_ELEVATION, frameBounds } from './framing';
import { groupOf, isRiseOver, RISE_DONE, RISE_START, risePose, riseValues, shouldPlay, turnProgress, type RiseGroup, type RiseValues } from './rise';
import type { Bounds, BoxSolid, SlabSolid, Solid, Vec2, WallSolid } from './geometry';
import { elapsedSeconds, orbitPath, orbitPosition, pickMimeType, RECORD_BITRATE, RECORD_FPS, RECORD_HEIGHT, RECORD_SECONDS, RECORD_WIDTH } from './recording';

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
  /** The model rises from the plan each time this changes (the sheet, or "Levantar desde el plano"), and once when the scene opens. */
  riseKey?: string;
  /** While true the rise does not play: the model is standing from the start (comparing with the plan). */
  still?: boolean;
  /** Aerial three-quarter view on a plain background, to capture the render. */
  bird?: boolean;
  /** "Modo maqueta": terrain, paths, street, trees and sun shadows around the model, in the colors of a scale model. */
  diorama?: boolean;
  /** While true the camera makes one turn around the model and the canvas is recorded. */
  recording?: boolean;
  /** Whole seconds of the recording done so far. */
  onElapsed?: (seconds: number) => void;
  /** The finished video. Not called if the recording is cancelled or fails. */
  onRecorded?: (video: Blob) => void;
  /** The recording could not start or ended without a video. */
  onRecordError?: (message: string) => void;
};

const PLAIN_BACKGROUND = '#f4f2ee';
/** Side, in pixels, of the shadow map of the sun in the maqueta. */
const SHADOW_MAP_SIZE = 2048;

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

/** The smallest scale a solid is given: a scale of exactly 0 makes a matrix that cannot be inverted. */
const MIN_RISE_SCALE = 0.0001;

type RiseNode = { group: RiseGroup; object: Group; axis: 'y' | 'z' };

/**
 * The solids that rise and how far each group has gone. The animation writes the scale of the nodes directly, every
 * frame, and never rebuilds a geometry. A solid that appears later (a partida shown again) takes the current values.
 */
class RiseRegistry {
  values: RiseValues;
  private nodes = new Set<RiseNode>();

  constructor(values: RiseValues) {
    this.values = values;
  }

  add(node: RiseNode) {
    this.nodes.add(node);
    this.place(node);
  }

  remove(node: RiseNode) {
    this.nodes.delete(node);
  }

  set(values: RiseValues) {
    this.values = values;
    for (const node of this.nodes) this.place(node);
  }

  private place(node: RiseNode) {
    node.object.scale[node.axis] = Math.max(this.values[node.group], MIN_RISE_SCALE);
  }
}

const RiseContext = createContext<RiseRegistry | null>(null);

/** A group whose scale grows from its own origin (the base of the solid) with the rise of `group`. `axis` is the local axis that points up. */
function useRiseNode(group: RiseGroup, axis: 'y' | 'z') {
  const registry = useContext(RiseContext);
  const ref = useRef<Group>(null);
  useLayoutEffect(() => {
    const object = ref.current;
    if (!registry || !object) return;
    const node: RiseNode = { group, object, axis };
    registry.add(node);
    return () => registry.remove(node);
  }, [registry, group, axis]);
  return ref;
}

function Walls({ solid, color, edge, shadows }: { solid: WallSolid; color: string; edge: string; shadows: boolean }) {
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
  const rise = useRiseNode(groupOf('wall'), 'y');
  // The outer group stands on the base and turns; the middle one is what grows from there; the inner one centers the box.
  return (
    <group position={[middle.x, flat ? 0 : solid.base, middle.z]} rotation={[0, turn, 0]}>
      <group ref={rise}>
        <group position={[0, flat ? FLAT_LIFT / 2 : solid.height / 2, 0]}>
          <mesh geometry={geometry} castShadow={shadows} receiveShadow={shadows}>
            <meshStandardMaterial color={color} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
          </mesh>
          {!flat && <Outline geometry={geometry} color={edge} />}
        </group>
      </group>
    </group>
  );
}

/** The outline and holes as a three Shape on the XY plane; Y is the opposite of the plan's Z, so the slab ends up unmirrored. */
function slabShape(outline: Vec2[], holes: Vec2[][]): Shape {
  const shape = new Shape(outline.map((p) => new Vector2(p.x, -p.y)));
  for (const ring of holes) shape.holes.push(new Path(ring.map((p) => new Vector2(p.x, -p.y))));
  return shape;
}

function Slab({ solid, color, edge, shadows }: { solid: SlabSolid; color: string; edge: string; shadows: boolean }) {
  const flat = solid.thickness === 0;
  const geometry = useMemo(
    () => new ExtrudeGeometry(slabShape(solid.outline, solid.holes), { depth: flat ? FLAT_LIFT : solid.thickness, bevelEnabled: false }),
    [solid.outline, solid.holes, solid.thickness, flat],
  );
  useDispose(geometry);
  // The extrusion goes up the group's local Z (the group is laid down), so the slab grows in Z from its base.
  const rise = useRiseNode(groupOf('slab'), 'z');
  return (
    <group ref={rise} position={[0, solid.base + (flat ? FLAT_LIFT : 0), 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh geometry={geometry} castShadow={shadows} receiveShadow={shadows}>
        <meshStandardMaterial color={color} side={DoubleSide} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
      </mesh>
      {!flat && <Outline geometry={geometry} color={edge} />}
    </group>
  );
}

/** A count item with full dimensions is a box; one without them is a marker, drawn as a cylinder so it reads as a point, not a piece. */
function Box({ solid, color, edge, markerMin, shadows }: { solid: BoxSolid; color: string; edge: string; markerMin: number; shadows: boolean }) {
  const marker = solid.flags.includes('marker');
  // Only a marker grows with the model: a measured piece keeps its measures.
  const size = marker ? Math.max(solid.width, markerMin) : solid.width;
  const height = marker ? size : solid.height;
  const geometry = useMemo(
    () => (marker ? new CylinderGeometry(size / 2, size / 2, height, 20) : new BoxGeometry(solid.width, solid.height, solid.depth)),
    [marker, size, height, solid.width, solid.height, solid.depth],
  );
  useDispose(geometry);
  const rise = useRiseNode(groupOf('box'), 'y');
  return (
    <group position={[solid.center.x, solid.base, solid.center.y]}>
      <group ref={rise}>
        <group position={[0, height / 2, 0]}>
          <mesh geometry={geometry} castShadow={shadows} receiveShadow={shadows}>
            <meshStandardMaterial color={color} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
          </mesh>
          <Outline geometry={geometry} color={edge} />
        </group>
      </group>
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
 * is placed on the isometric framing of the model (or the aerial one, in the bird's-eye view) when the sheet changes,
 * when the canvas first has a size, on every `recenter` and when the view or the maqueta changes.
 */
function Controls({
  bounds,
  sheet,
  recenter,
  bird,
  orbitRef,
}: Pick<SceneProps, 'bounds' | 'sheet' | 'recenter'> & { bird: boolean; orbitRef: MutableRefObject<OrbitControls | null> }) {
  const get = useThree((state) => state.get);
  const dom = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const hasSize = useThree((state) => state.size.width > 0 && state.size.height > 0);

  useEffect(() => {
    const orbit = new OrbitControls(get().camera, dom);
    const onChange = () => invalidate();
    orbit.addEventListener('change', onChange);
    orbitRef.current = orbit;
    return () => {
      orbit.removeEventListener('change', onChange);
      orbit.dispose();
      orbitRef.current = null;
    };
  }, [get, dom, invalidate, orbitRef]);

  // The box is of the whole sheet, so hiding a partida does not move the camera.
  useEffect(() => {
    const orbit = orbitRef.current;
    if (!orbit || !hasSize) return;
    const { camera, size } = get();
    const box = bounds ?? (sheet ? { minX: 0, maxX: sheet.width, minY: 0, maxY: sheet.depth, height: 0 } : null);
    if (!box) return;
    const perspective = camera as PerspectiveCamera;
    const framing = frameBounds(box, {
      fov: perspective.fov,
      aspect: size.width / size.height,
      ...(bird ? { azimuth: BIRD_AZIMUTH, elevation: BIRD_ELEVATION } : {}),
    });
    camera.position.set(...framing.position);
    camera.near = Math.max(framing.distance / 60, 0.05);
    camera.far = framing.distance * 12;
    camera.updateProjectionMatrix();
    orbit.target.set(...framing.target);
    orbit.minDistance = framing.radius * 0.2;
    orbit.maxDistance = framing.distance * 6;
    orbit.update();
    invalidate();
    // `recenter` is the trigger of the "Centrar" button: it is not read, it only re-runs this.
  }, [bounds, sheet, recenter, bird, hasSize, get, invalidate, orbitRef]);

  return null;
}

/**
 * "Levantar desde el plano": the camera starts straight above the plan, the solids grow from height 0 (slabs, then
 * walls, then pieces) and then the camera turns to the isometric view. It plays when the scene opens, when the sheet
 * changes and when `riseKey` changes. It ends at once with a click, a drag or the wheel on the canvas, when the
 * framing changes, and while recording or comparing. With `prefers-reduced-motion` the model is simply standing.
 */
function Rise({
  registry,
  riseKey,
  off,
  box,
  bird,
  recenter,
  orbitRef,
}: {
  registry: RiseRegistry;
  riseKey: string | undefined;
  off: boolean;
  box: Bounds | null;
  bird: boolean;
  recenter: number;
  orbitRef: MutableRefObject<OrbitControls | null>;
}) {
  const get = useThree((state) => state.get);
  const dom = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const hasSize = useThree((state) => state.size.width > 0 && state.size.height > 0);
  const run = useRef<{ start: number } | null>(null);
  const latest = useRef({ box, bird });
  const framing = useRef({ box, bird, recenter });

  useLayoutEffect(() => {
    latest.current = { box, bird };
  });

  /** The camera at `turn` of its way from the plan view to the final framing, as `Controls` would place it. */
  const place = useCallback(
    (turn: number) => {
      const orbit = orbitRef.current;
      const { box: current, bird: aerial } = latest.current;
      if (!orbit || !current) return;
      const { camera, size } = get();
      const pose = risePose(current, { fov: (camera as PerspectiveCamera).fov, aspect: size.width / size.height, ...(aerial ? { azimuth: BIRD_AZIMUTH, elevation: BIRD_ELEVATION } : {}) }, turn);
      camera.position.set(...pose.position);
      orbit.target.set(...pose.target);
      orbit.update();
    },
    [get, orbitRef],
  );

  const finish = useCallback(() => {
    if (!run.current) return;
    run.current = null;
    registry.set(RISE_DONE);
    place(1);
    invalidate();
  }, [registry, place, invalidate]);

  // A change of the framing (the maqueta, the aerial view, "Centrar") ends the rise; the start below may begin a new one.
  useLayoutEffect(() => {
    const before = framing.current;
    if (before.box === box && before.bird === bird && before.recenter === recenter) return;
    framing.current = { box, bird, recenter };
    finish();
  }, [box, bird, recenter, finish]);

  useLayoutEffect(() => {
    if (!hasSize) return;
    if (!shouldPlay(off)) {
      finish();
      registry.set(RISE_DONE);
      invalidate();
      return;
    }
    run.current = { start: performance.now() };
    registry.set(RISE_START);
    place(0);
    invalidate();
    // `riseKey` is the trigger: it is not read, it only starts the rise again.
  }, [riseKey, hasSize, off, registry, finish, place, invalidate]);

  // A click, a drag or the wheel on the canvas ends it at once. In the capture phase, so the camera is already
  // where it ends before the orbit controls read it.
  useEffect(() => {
    dom.addEventListener('pointerdown', finish, true);
    dom.addEventListener('wheel', finish, true);
    return () => {
      dom.removeEventListener('pointerdown', finish, true);
      dom.removeEventListener('wheel', finish, true);
    };
  }, [dom, finish]);

  useFrame(() => {
    const current = run.current;
    if (!current) return;
    const elapsed = performance.now() - current.start;
    if (isRiseOver(elapsed)) {
      finish();
      return;
    }
    registry.set(riseValues(elapsed));
    place(turnProgress(elapsed));
    invalidate();
  });

  return null;
}

/**
 * "Grabar recorrido": while `recording` the canvas is fixed at 1920x1080, the camera makes one turn around the model in
 * `RECORD_SECONDS` and the canvas is recorded with MediaRecorder. The orbit follows the wall clock, not the frame
 * count, so a slow computer drops frames but never makes the video longer. When `recording` turns off, whatever the
 * reason, the size, the camera and the controls go back to how they were.
 */
function Recorder({
  recording,
  box,
  orbitRef,
  onElapsed,
  onRecorded,
  onError,
}: {
  recording: boolean;
  box: Bounds | null;
  orbitRef: MutableRefObject<OrbitControls | null>;
  onElapsed?: (seconds: number) => void;
  onRecorded?: (video: Blob) => void;
  onError?: (message: string) => void;
}) {
  const get = useThree((state) => state.get);
  const session = useRef<{ start: number; path: ReturnType<typeof orbitPath>; stop: () => void; last: number } | null>(null);
  // The latest callbacks, without restarting the recording when the screen draws again.
  const callbacks = useRef({ onElapsed, onRecorded, onError });
  useEffect(() => {
    callbacks.current = { onElapsed, onRecorded, onError };
  });

  useEffect(() => {
    if (!recording) return;
    const { gl, camera, invalidate, viewport, size } = get();
    const canvas = gl.domElement;
    const perspective = camera as PerspectiveCamera;
    const mimeType = typeof MediaRecorder === 'undefined' ? null : pickMimeType((type) => MediaRecorder.isTypeSupported(type));
    if (!box || !mimeType || typeof canvas.captureStream !== 'function') {
      callbacks.current.onError?.('Este navegador no puede grabar el recorrido.');
      return;
    }

    const orbit = orbitRef.current;
    const saved = {
      position: camera.position.clone(),
      target: orbit?.target.clone() ?? null,
      enabled: orbit?.enabled ?? true,
      fit: canvas.style.objectFit,
      dpr: viewport.dpr,
      width: size.width,
      height: size.height,
      near: camera.near,
      far: camera.far,
    };
    const aspect = RECORD_WIDTH / RECORD_HEIGHT;
    const fixSize = () => {
      if (canvas.width === RECORD_WIDTH && canvas.height === RECORD_HEIGHT && perspective.aspect === aspect) return;
      gl.setPixelRatio(1);
      gl.setSize(RECORD_WIDTH, RECORD_HEIGHT, false);
      perspective.aspect = aspect;
      perspective.updateProjectionMatrix();
    };
    if (orbit) orbit.enabled = false;
    // The canvas keeps its place on screen: it shows the 16:9 picture whole inside it.
    canvas.style.objectFit = 'contain';
    fixSize();

    const path = orbitPath(box, { fov: perspective.fov, aspect });
    perspective.near = Math.max(path.radius / 40, 0.05);
    perspective.far = path.radius * 12;
    perspective.updateProjectionMatrix();

    const stream = canvas.captureStream(RECORD_FPS);
    const chunks: Blob[] = [];
    let cancelled = false;
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: RECORD_BITRATE });
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      callbacks.current.onError?.('Este navegador no puede grabar el recorrido.');
      return;
    }
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      if (cancelled) return;
      if (chunks.length === 0) callbacks.current.onError?.('La grabación salió vacía. Intenta de nuevo.');
      else callbacks.current.onRecorded?.(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      cancelled = true;
      callbacks.current.onError?.('Se cortó la grabación. Intenta de nuevo.');
    };

    const stop = () => {
      session.current = null;
      if (recorder.state !== 'inactive') recorder.stop();
    };
    recorder.start(1000);
    session.current = { start: performance.now(), path, stop, last: -1 };
    invalidate();

    return () => {
      cancelled = true;
      session.current = null;
      if (recorder.state !== 'inactive') recorder.stop();
      stream.getTracks().forEach((track) => track.stop());
      canvas.style.objectFit = saved.fit;
      gl.setPixelRatio(saved.dpr);
      gl.setSize(saved.width, saved.height, true);
      perspective.aspect = saved.width / saved.height;
      camera.position.copy(saved.position);
      if (orbit) {
        if (saved.target) orbit.target.copy(saved.target);
        orbit.enabled = saved.enabled;
        orbit.update();
      }
      perspective.near = saved.near;
      perspective.far = saved.far;
      perspective.updateProjectionMatrix();
      invalidate();
    };
  }, [recording, box, get, orbitRef]);

  useFrame(({ camera, gl }) => {
    const current = session.current;
    if (!current) return;
    const perspective = camera as PerspectiveCamera;
    const aspect = RECORD_WIDTH / RECORD_HEIGHT;
    // Something (a resize of the window) may have put the measured size back.
    if (gl.domElement.width !== RECORD_WIDTH || gl.domElement.height !== RECORD_HEIGHT || perspective.aspect !== aspect) {
      gl.setPixelRatio(1);
      gl.setSize(RECORD_WIDTH, RECORD_HEIGHT, false);
      perspective.aspect = aspect;
      perspective.updateProjectionMatrix();
    }
    const elapsed = performance.now() - current.start;
    const [x, y, z] = orbitPosition(current.path, elapsed, RECORD_SECONDS * 1000);
    camera.position.set(x, y, z);
    camera.lookAt(...current.path.target);
    const seconds = elapsedSeconds(elapsed, RECORD_SECONDS);
    if (seconds !== current.last) {
      current.last = seconds;
      callbacks.current.onElapsed?.(seconds);
    }
    if (elapsed >= RECORD_SECONDS * 1000) current.stop();
  });

  return null;
}

const NO_RAYCAST = () => null;

/** A box over the ground, from `bottom` to `top`. */
function Block({ rect, bottom, top, color, shadow = false }: { rect: Rect; bottom: number; top: number; color: string; shadow?: boolean }) {
  return (
    <mesh position={[rect.x, (bottom + top) / 2, rect.z]} scale={[rect.width, top - bottom, rect.depth]} receiveShadow castShadow={shadow} raycast={NO_RAYCAST}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

/** Every tree in two instanced meshes: one of trunks and one of crowns. */
function Trees({ trees, base }: { trees: Tree[]; base: number }) {
  const invalidate = useThree((state) => state.invalidate);
  const trunks = useRef<InstancedMesh>(null);
  const crowns = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    const trunk = trunks.current;
    const crown = crowns.current;
    if (!trunk || !crown) return;
    const dummy = new Object3D();
    const color = new Color();
    trees.forEach((tree, index) => {
      const size = base * tree.scale;
      const trunkHeight = TREE.trunkHeight * size;
      dummy.position.set(tree.x, trunkHeight / 2, tree.z);
      dummy.scale.set(TREE.trunkRadius * size, trunkHeight, TREE.trunkRadius * size);
      dummy.updateMatrix();
      trunk.setMatrixAt(index, dummy.matrix);
      const radius = TREE.crownRadius * size;
      dummy.position.set(tree.x, trunkHeight + radius * 0.65, tree.z);
      dummy.scale.set(radius, radius * 0.9, radius);
      dummy.updateMatrix();
      crown.setMatrixAt(index, dummy.matrix);
      crown.setColorAt(index, color.set(MAQUETA_PALETTE.crowns[tree.tone % MAQUETA_PALETTE.crowns.length]));
    });
    trunk.instanceMatrix.needsUpdate = true;
    crown.instanceMatrix.needsUpdate = true;
    if (crown.instanceColor) crown.instanceColor.needsUpdate = true;
    invalidate();
  }, [trees, base, invalidate]);

  if (trees.length === 0) return null;
  return (
    <>
      <instancedMesh key={`trunks-${trees.length}`} ref={trunks} args={[undefined, undefined, trees.length]} frustumCulled={false} castShadow receiveShadow raycast={NO_RAYCAST}>
        <cylinderGeometry args={[1, 1.15, 1, 8]} />
        <meshStandardMaterial color={MAQUETA_PALETTE.trunk} />
      </instancedMesh>
      <instancedMesh key={`crowns-${trees.length}`} ref={crowns} args={[undefined, undefined, trees.length]} frustumCulled={false} castShadow receiveShadow raycast={NO_RAYCAST}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#ffffff" flatShading />
      </instancedMesh>
    </>
  );
}

/** Terrain of the maqueta: wooden base, lawn, paths, street and trees, sized from the box of the model, with the sun that casts the shadows. */
function Diorama({ terrain }: { terrain: Terrain }) {
  const trees = useMemo(() => treePositions(terrain), [terrain]);
  const dashes = useMemo(() => roadDashes(terrain), [terrain]);
  const sun = useMemo(() => sunPosition(terrain), [terrain]);
  const reach = shadowReach(terrain);
  // One texel of the shadow map, in meters: the offset that keeps flat faces from shadowing themselves grows with it.
  const texel = (2 * reach) / SHADOW_MAP_SIZE;
  const aim = useMemo(() => new Object3D(), []);
  const levels = useMemo(() => levelsFor(terrain), [terrain]);
  return (
    <group>
      <Block rect={terrain.base} bottom={levels.baseBottom} top={levels.baseTop} color={MAQUETA_PALETTE.wood} />
      <Block rect={terrain.plot} bottom={levels.baseTop} top={levels.grass} color={MAQUETA_PALETTE.grass} />
      {terrain.sidewalks.map((rect, index) => (
        <Block key={index} rect={rect} bottom={levels.baseTop} top={levels.sidewalk} color={MAQUETA_PALETTE.sidewalk} />
      ))}
      <Block rect={terrain.road} bottom={levels.baseTop} top={levels.road} color={MAQUETA_PALETTE.road} />
      {dashes.map((rect, index) => (
        <Block key={`dash-${index}`} rect={rect} bottom={levels.road} top={levels.roadMark} color={MAQUETA_PALETTE.roadMark} />
      ))}
      <Trees trees={trees} base={treeBaseScale(terrain)} />
      <primitive object={aim} position={[terrain.base.x, 0, terrain.base.z]} />
      <directionalLight
        position={sun}
        target={aim}
        intensity={2.6}
        castShadow
        shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={0.1}
        shadow-camera-far={reach * 4}
        shadow-bias={-0.0004}
        shadow-normalBias={texel * 4}
      />
    </group>
  );
}

/** Where the lights point: a key light from the camera's side, so each face of a volume has its own tone, and a soft fill from behind. */
const KEY_LIGHT = new Vector3(0.35, 0.85, 0.55).multiplyScalar(60).toArray();
const FILL_LIGHT = new Vector3(-0.8, 0.35, -0.4).multiplyScalar(60).toArray();

/** The model, as a scale model: white volumes. Only what is drawn changes, never what was measured. */
const MAQUETA_COLOR: Record<Solid['kind'], string> = { wall: MAQUETA_PALETTE.building, slab: MAQUETA_PALETTE.slab, box: MAQUETA_PALETTE.building };

export function Vista3DScene({ solids, colors, sheet, bounds, showFloor, floorImage, recenter, riseKey, still = false, bird = false, diorama = false, recording = false, onElapsed, onRecorded, onRecordError }: SceneProps) {
  const floorColor = useMemo(() => tokenColor('--color-surface-sunken'), []);
  const gridColor = useMemo(() => tokenColor('--color-border-strong', '#8a8478'), []);
  const edgeColor = useMemo(() => tokenColor('--color-ink', '#222222').getStyle(), []);
  const surface = useMemo(() => tokenColor('--color-surface', '#ffffff').getStyle(), []);
  const fallback = useMemo(() => tokenColor('--color-text-muted'), []);
  const orbitRef = useRef<OrbitControls | null>(null);
  const riseOff = recording || still;
  // Born flat when the rise will play, so the model never shows standing for a frame before it starts.
  const [riseRegistry] = useState(() => new RiseRegistry(shouldPlay(riseOff) ? RISE_START : RISE_DONE));
  const markerMin = bounds ? Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * MARKER_MIN_SHARE : 0;
  const colorOf = (solid: Solid) => (diorama ? MAQUETA_COLOR[solid.kind] : (colors[solid.conditionId] ?? fallback.getStyle()));
  const edge = diorama ? MAQUETA_PALETTE.edge : edgeColor;

  // The maqueta frames the model with part of the lawn around it; the box of the terrain follows the box of the model.
  const terrain = useMemo(() => (bounds ? terrainFor(bounds) : null), [bounds]);
  const frame = useMemo(() => (bounds && terrain && diorama ? sceneryBounds(bounds, terrain) : bounds), [bounds, terrain, diorama]);
  const recordBox = useMemo(() => frame ?? (sheet ? { minX: 0, maxX: sheet.width, minY: 0, maxY: sheet.depth, height: 0 } : null), [frame, sheet]);
  // A transparent canvas would record as black: the video always has a plain background.
  const background = diorama ? MAQUETA_PALETTE.background : bird ? PLAIN_BACKGROUND : recording ? surface : null;

  return (
    <Canvas frameloop={recording ? 'always' : 'demand'} dpr={[1, 2]} shadows="percentage" camera={{ fov: 30, position: [10, 10, 10] }}>
      {background && <color attach="background" args={[background]} />}
      <ambientLight intensity={diorama ? 0.45 : 0.55} />
      <hemisphereLight args={[0xffffff, diorama ? 0xb9c4b0 : 0x8a8a8a, diorama ? 0.7 : 0.6]} />
      {!diorama && <directionalLight position={KEY_LIGHT as [number, number, number]} intensity={2.2} />}
      <directionalLight position={FILL_LIGHT as [number, number, number]} intensity={diorama ? 0.35 : 0.5} />
      <Controls bounds={frame} sheet={sheet} recenter={recenter} bird={bird} orbitRef={orbitRef} />
      <Rise registry={riseRegistry} riseKey={riseKey} off={riseOff} box={recordBox} bird={bird} recenter={recenter} orbitRef={orbitRef} />
      <Recorder recording={recording} box={recordBox} orbitRef={orbitRef} onElapsed={onElapsed} onRecorded={onRecorded} onError={onRecordError} />
      {diorama && terrain && <Diorama terrain={terrain} />}
      {showFloor && !diorama && sheet && <Floor sheet={sheet} image={floorImage} surface={floorColor.getStyle()} line={gridColor.getStyle()} />}
      <RiseContext.Provider value={riseRegistry}>
        {solids.map((solid) => {
          const color = colorOf(solid);
          if (solid.kind === 'wall') return <Walls key={solid.id} solid={solid} color={color} edge={edge} shadows={diorama} />;
          if (solid.kind === 'slab') return <Slab key={solid.id} solid={solid} color={color} edge={edge} shadows={diorama} />;
          return <Box key={solid.id} solid={solid} color={color} edge={edge} markerMin={markerMin} shadows={diorama} />;
        })}
      </RiseContext.Provider>
    </Canvas>
  );
}
