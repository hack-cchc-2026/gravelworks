import type { Run } from '../capas/runs';
import { Runs } from './Runs';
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
  MOUSE,
  type InstancedMesh,
  Object3D,
  Path,
  type PerspectiveCamera,
  Shape,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  TOUCH,
  Vector2,
  Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { levelsFor, MAQUETA_PALETTE, roadDashes, shadowReach, sceneryBounds, sunPosition, terrainFor, TREE, treeBaseScale, treePositions, type Rect, type Terrain, type Tree } from './diorama';
import { COMPARE_AZIMUTH, COMPARE_ELEVATION, COMPARE_MARGIN, projectSheet, roundRect, sameRect, type PixelRect } from './compare';
import { BIRD_AZIMUTH, BIRD_ELEVATION, frameBounds } from './framing';
import { LEVELS_FLAT, levelsAt, levelsEnd, levelsFor as stageLevels, planRise, planTransition, reachedStage, risePose, shouldPlay, TURN_MS, turnProgress, tweensEnd, type StageLevels, type Tween } from './rise';
import { LAST_STAGE, STAGES, type Stage } from './stages';
import type { Bounds, BoxSolid, SlabSolid, Solid, Vec2, WallSolid } from './geometry';
import { elapsedSeconds, orbitPath, orbitPosition, pickMimeType, RECORD_BITRATE, RECORD_FPS, RECORD_HEIGHT, RECORD_SECONDS, RECORD_WIDTH } from './recording';

/**
 * The only file that touches three. It draws the solids of `geometry.ts`: plan x is world X, plan y (down the
 * sheet) is world Z and up is Y, so the model looks like the sheet seen from above.
 */

/** Flat footprints sit a hair above the ground so they never fight with the floor or a slab. */
const FLAT_LIFT = 0.01;
/** A wall shorter than this (a wall fully cut by a window) is not drawn. */
const MIN_DRAWN_M = 0.005;
/** Colors of the closed model that no partida has: the glass of a window (translucent) and the leaf of a door. */
const GLASS_COLOR = '#8ec9e8';
const GLASS_OPACITY = 0.35;
const DOOR_COLOR = '#9a6b3f';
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
  /** Runs of the installations, drawn as thin tubes. */
  runs?: readonly Run[];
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
  /** The construction stage shown: its solids and those of the stages before it stand; the rest are translucent. */
  stage?: Stage;
  /** The stage of each partida, by condition id. */
  stages?: Record<string, Stage>;
  /** "Levantar desde el plano" is going through the stages: it says which one it is on, and ends on the last. */
  onStage?: (stage: Stage) => void;
  /** While true the rise does not play: the model is standing from the start (comparing with the plan). */
  still?: boolean;
  /** Aerial three-quarter view on a plain background, to capture the render. */
  bird?: boolean;
  /** "Modo maqueta": terrain, paths, street, trees and sun shadows around the model, in the colors of a scale model. */
  diorama?: boolean;
  /** "Comparar con el plano": the camera looks straight down at the whole sheet, rotation is locked and the screen is told where the sheet falls on the canvas. */
  compare?: boolean;
  /** Where the sheet is on the canvas (CSS pixels), every time it moves; `null` when it is not being compared. */
  onCompareRect?: (rect: PixelRect | null) => void;
  /** While true the camera makes one turn around the model and the canvas is recorded. */
  recording?: boolean;
  /** Whole seconds of the recording done so far. */
  onElapsed?: (seconds: number) => void;
  /** The finished video. Not called if the recording is cancelled or fails. */
  onRecorded?: (video: Blob) => void;
  /** The recording could not start or ended without a video. */
  onRecordError?: (message: string) => void;
  /**
   * A small model inside a page that scrolls: it only turns. The wheel and a vertical swipe scroll the page, and there
   * is neither zoom nor pan.
   */
  preview?: boolean;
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

function Outline({ geometry, color, opacity = EDGE_OPACITY }: { geometry: BufferGeometry; color: string; opacity?: number }) {
  const edges = useMemo(() => new EdgesGeometry(geometry, EDGE_ANGLE), [geometry]);
  useDispose(edges);
  return (
    <lineSegments geometry={edges}>
      <lineBasicMaterial color={color} transparent opacity={opacity} />
    </lineSegments>
  );
}

/** The smallest scale a solid is given: a scale of exactly 0 makes a matrix that cannot be inverted. */
const MIN_RISE_SCALE = 0.0001;
/** A solid risen this far no longer needs its translucent copy. */
const GHOST_UNTIL = 0.999;
/** Opacity of the translucent copy of a solid whose stage has not come yet. */
const GHOST_OPACITY = 0.14;
const GHOST_EDGE_OPACITY = 0.3;

type RiseNode = { stage: Stage; object: Group; ghost: Group | null; axis: 'y' | 'z' };

/**
 * The solids that rise and how far each stage has gone. The animation writes the scale of the nodes directly, every
 * frame, and never rebuilds a geometry. A solid that appears later (a partida shown again) takes the current levels.
 * While a stage is not fully risen its solids show a translucent copy at full height (the "ghost"), unless the
 * ghosts are off, as they are during "Levantar desde el plano", where the model grows from the bare plan.
 */
class RiseRegistry {
  levels: StageLevels;
  ghosts: boolean;
  private nodes = new Set<RiseNode>();

  constructor(levels: StageLevels, ghosts: boolean) {
    this.levels = levels;
    this.ghosts = ghosts;
  }

  add(node: RiseNode) {
    this.nodes.add(node);
    this.place(node);
  }

  remove(node: RiseNode) {
    this.nodes.delete(node);
  }

  set(levels: StageLevels, ghosts: boolean = this.ghosts) {
    this.levels = levels;
    this.ghosts = ghosts;
    for (const node of this.nodes) this.place(node);
  }

  private place(node: RiseNode) {
    const level = this.levels[node.stage];
    node.object.scale[node.axis] = Math.max(level, MIN_RISE_SCALE);
    if (node.ghost) node.ghost.visible = this.ghosts && level < GHOST_UNTIL;
  }
}

const RiseContext = createContext<RiseRegistry | null>(null);

/**
 * Two groups for a solid of `stage`: `rise`, whose scale grows from its own origin (the base of the solid) with the
 * level of the stage, and `ghost`, the translucent copy that shows where it will stand. `axis` is the local axis
 * of `rise` that points up.
 */
function useRiseNode(stage: Stage, axis: 'y' | 'z') {
  const registry = useContext(RiseContext);
  const rise = useRef<Group>(null);
  const ghost = useRef<Group>(null);
  useLayoutEffect(() => {
    const object = rise.current;
    if (!registry || !object) return;
    const node: RiseNode = { stage, object, ghost: ghost.current, axis };
    registry.add(node);
    return () => registry.remove(node);
  }, [registry, stage, axis]);
  return { rise, ghost };
}

/** The translucent copy of a solid: it does not hide what is behind it, cast shadows or answer the pointer. */
function GhostMesh({ geometry, color, edge }: { geometry: BufferGeometry; color: string; edge: string }) {
  return (
    <>
      <mesh geometry={geometry} raycast={NO_RAYCAST}>
        <meshStandardMaterial color={color} transparent opacity={GHOST_OPACITY} depthWrite={false} />
      </mesh>
      <Outline geometry={geometry} color={edge} opacity={GHOST_EDGE_OPACITY} />
    </>
  );
}

type SolidProps = { color: string; edge: string; shadows: boolean; stage: Stage };

/** `opacity` under 1 draws the wall translucent (the glass of a window): it casts no shadow and has no outline. */
function Walls({ solid, color, edge, shadows, stage, opacity = 1 }: SolidProps & { solid: WallSolid; opacity?: number }) {
  // A wall closed against its neighbors (or cut by a window) is drawn with `display`; its measured ends stay in `a`, `b`.
  const { a, b, length } = solid.display ?? solid;
  const dx = b.x - a.x;
  const dz = b.y - a.y;
  const turn = -Math.atan2(dz, dx);
  const middle = { x: (a.x + b.x) / 2, z: (a.y + b.y) / 2 };
  const flat = solid.height === 0;
  const glass = opacity < 1;
  const geometry = useMemo(
    () => (flat ? new BoxGeometry(length, FLAT_LIFT, solid.thickness) : new BoxGeometry(length, solid.height, solid.thickness)),
    [flat, length, solid.height, solid.thickness],
  );
  useDispose(geometry);
  const { rise, ghost } = useRiseNode(stage, 'y');
  if (length < MIN_DRAWN_M) return null;
  const center = flat ? FLAT_LIFT / 2 : solid.height / 2;
  // The outer group stands on the base and turns; `rise` is what grows from there; the inner one centers the box.
  return (
    <group position={[middle.x, solid.base, middle.z]} rotation={[0, turn, 0]}>
      <group ref={rise}>
        <group position={[0, center, 0]}>
          <mesh geometry={geometry} castShadow={shadows && !glass} receiveShadow={shadows && !glass}>
            <meshStandardMaterial color={color} transparent={glass} opacity={opacity} depthWrite={!glass} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
          </mesh>
          {!flat && !glass && <Outline geometry={geometry} color={edge} />}
        </group>
      </group>
      <group ref={ghost} position={[0, center, 0]}>
        <GhostMesh geometry={geometry} color={color} edge={edge} />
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

function Slab({ solid, color, edge, shadows, stage }: SolidProps & { solid: SlabSolid }) {
  const flat = solid.thickness === 0;
  const geometry = useMemo(
    () => new ExtrudeGeometry(slabShape(solid.outline, solid.holes), { depth: flat ? FLAT_LIFT : solid.thickness, bevelEnabled: false }),
    [solid.outline, solid.holes, solid.thickness, flat],
  );
  useDispose(geometry);
  // The extrusion goes up the group's local Z (the group is laid down), so the slab grows in Z from its base.
  const { rise, ghost } = useRiseNode(stage, 'z');
  const position: [number, number, number] = [0, solid.base + (flat ? FLAT_LIFT : 0), 0];
  const rotation: [number, number, number] = [-Math.PI / 2, 0, 0];
  return (
    <>
      <group ref={rise} position={position} rotation={rotation}>
        <mesh geometry={geometry} castShadow={shadows} receiveShadow={shadows}>
          <meshStandardMaterial color={color} side={DoubleSide} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        </mesh>
        {!flat && <Outline geometry={geometry} color={edge} />}
      </group>
      <group ref={ghost} position={position} rotation={rotation}>
        <GhostMesh geometry={geometry} color={color} edge={edge} />
      </group>
    </>
  );
}

/** A count item with full dimensions is a box; one without them is a marker, drawn as a cylinder so it reads as a point, not a piece. */
function Box({ solid, color, edge, markerMin, shadows, stage }: SolidProps & { solid: BoxSolid; markerMin: number }) {
  const marker = solid.flags.includes('marker');
  // Only a marker grows with the model: a measured piece keeps its measures.
  const size = marker ? Math.max(solid.width, markerMin) : solid.width;
  const height = marker ? size : solid.height;
  const geometry = useMemo(
    () => (marker ? new CylinderGeometry(size / 2, size / 2, height, 20) : new BoxGeometry(solid.width, solid.height, solid.depth)),
    [marker, size, height, solid.width, solid.height, solid.depth],
  );
  useDispose(geometry);
  const { rise, ghost } = useRiseNode(stage, 'y');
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
      <group ref={ghost} position={[0, height / 2, 0]}>
        <GhostMesh geometry={geometry} color={color} edge={edge} />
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
  compare,
  orbitRef,
  preview,
}: Pick<SceneProps, 'bounds' | 'sheet' | 'recenter'> & { bird: boolean; compare: boolean; orbitRef: MutableRefObject<OrbitControls | null>; preview: boolean }) {
  const get = useThree((state) => state.get);
  const dom = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const hasSize = useThree((state) => state.size.width > 0 && state.size.height > 0);
  // While comparing, `Comparer` owns the camera: this one must not put it back on the isometric framing.
  const comparing = useRef(compare);
  useEffect(() => {
    comparing.current = compare;
  });

  useEffect(() => {
    const orbit = new OrbitControls(get().camera, dom);
    if (preview) {
      // OrbitControls leaves the wheel to the page when zoom is off; the touch-action it sets would still hold a swipe.
      orbit.enableZoom = false;
      orbit.enablePan = false;
      orbit.domElement?.style.setProperty('touch-action', 'pan-y');
    }
    const onChange = () => invalidate();
    orbit.addEventListener('change', onChange);
    orbitRef.current = orbit;
    return () => {
      orbit.removeEventListener('change', onChange);
      orbit.dispose();
      orbitRef.current = null;
    };
  }, [get, dom, invalidate, orbitRef, preview]);

  // The box is of the whole sheet, so hiding a partida does not move the camera.
  useEffect(() => {
    const orbit = orbitRef.current;
    if (!orbit || !hasSize || comparing.current) return;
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

type Plan = {
  start: number;
  from: StageLevels;
  tweens: Tween[];
  /** The stage the view is at when the plan ends. */
  target: Stage;
  /** "Levantar desde el plano": the camera starts above the plan and turns to the usual view after the rise. */
  camera: boolean;
};

/**
 * Construction stages and "Levantar desde el plano". A change of `stage` animates the solids of the stages that
 * change (rising or sinking from their base); the camera stays where it is. When the scene opens, when the sheet
 * changes and when `riseKey` changes, everything starts flat with the camera straight above the plan, the stages rise
 * in order (reporting each one with `onStage`) and then the camera turns to the isometric view.
 *
 * It ends at once with a click, a drag or the wheel on the canvas, when the framing changes and while recording or
 * comparing (`off`). With `prefers-reduced-motion` a stage is set without animating.
 */
function Stages({
  registry,
  stage,
  onStage,
  riseKey,
  off,
  active,
  box,
  bird,
  recenter,
  orbitRef,
}: {
  registry: RiseRegistry;
  stage: Stage;
  onStage?: (stage: Stage) => void;
  riseKey: string | undefined;
  off: boolean;
  active: readonly Stage[];
  box: Bounds | null;
  bird: boolean;
  recenter: number;
  orbitRef: MutableRefObject<OrbitControls | null>;
}) {
  const get = useThree((state) => state.get);
  const dom = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const hasSize = useThree((state) => state.size.width > 0 && state.size.height > 0);
  const plan = useRef<Plan | null>(null);
  // The stage the view is at or going to. `stage` (what the screen asks for) only acts when it differs from this.
  const shown = useRef<Stage>(stage);
  const latest = useRef({ box, bird, active, off, onStage });
  const framing = useRef({ box, bird, recenter });

  useLayoutEffect(() => {
    latest.current = { box, bird, active, off, onStage };
  });

  /** The camera at `turn` of its way from the plan view to the final framing, as `Controls` would place it. */
  const place = useCallback(
    (turn: number) => {
      const orbit = orbitRef.current;
      const { box: current, bird: aerial } = latest.current;
      if (!orbit || !current) return;
      const { camera, size } = get();
      const options = { fov: (camera as PerspectiveCamera).fov, aspect: size.width / size.height, ...(aerial ? { azimuth: BIRD_AZIMUTH, elevation: BIRD_ELEVATION } : {}) };
      const pose = risePose(current, options, turn);
      camera.position.set(...pose.position);
      orbit.target.set(...pose.target);
      orbit.update();
    },
    [get, orbitRef],
  );

  const report = useCallback((reached: Stage) => {
    shown.current = reached;
    latest.current.onStage?.(reached);
  }, []);

  /** Ends whatever is moving at once: every stage where it was going and the camera on its final framing. */
  const finish = useCallback(() => {
    const current = plan.current;
    if (!current) return;
    plan.current = null;
    registry.set(levelsEnd(current.from, current.tweens), true);
    if (current.camera) {
      place(1);
      if (shown.current !== current.target) report(current.target);
    }
    invalidate();
  }, [registry, place, report, invalidate]);

  // A change of the framing (the maqueta, the aerial view, "Centrar") ends the animation; the effects below may begin a new one.
  useLayoutEffect(() => {
    const before = framing.current;
    if (before.box === box && before.bird === bird && before.recenter === recenter) return;
    framing.current = { box, bird, recenter };
    finish();
  }, [box, bird, recenter, finish]);

  // The person chose another stage: the solids of the stages in between rise or sink from where they are.
  useLayoutEffect(() => {
    if (stage === shown.current) return;
    shown.current = stage;
    const running = plan.current;
    const from = running ? levelsAt(running.from, running.tweens, performance.now() - running.start) : registry.levels;
    if (running?.camera) place(1);
    plan.current = null;
    if (!hasSize || !shouldPlay(latest.current.off)) {
      registry.set(stageLevels(stage), true);
      invalidate();
      return;
    }
    plan.current = { start: performance.now(), from, tweens: planTransition(from, stage, latest.current.active), target: stage, camera: false };
    registry.set(from, true);
    invalidate();
  }, [stage, hasSize, registry, place, invalidate]);

  // "Levantar desde el plano": it is the trip from flat to the last stage, and it always ends there.
  useLayoutEffect(() => {
    if (!hasSize) return;
    shown.current = LAST_STAGE;
    if (!shouldPlay(latest.current.off)) {
      if (plan.current?.camera) place(1);
      plan.current = null;
      registry.set(stageLevels(LAST_STAGE), true);
      invalidate();
      return;
    }
    const tweens = planRise(latest.current.active);
    plan.current = { start: performance.now(), from: LEVELS_FLAT, tweens, target: LAST_STAGE, camera: true };
    registry.set(LEVELS_FLAT, false);
    place(0);
    const first = reachedStage(tweens, 0);
    if (first) report(first);
    invalidate();
    // `riseKey` is the trigger: it is not read, it only starts the trip again.
  }, [riseKey, hasSize, registry, place, report, invalidate]);

  // Recording or comparing starts: whatever was moving ends there.
  useLayoutEffect(() => {
    if (off) finish();
  }, [off, finish]);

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
    const current = plan.current;
    if (!current) return;
    const elapsed = performance.now() - current.start;
    const riseEnd = tweensEnd(current.tweens);
    if (elapsed >= (current.camera ? riseEnd + TURN_MS : riseEnd)) {
      finish();
      return;
    }
    registry.set(levelsAt(current.from, current.tweens, elapsed));
    if (current.camera) {
      place(turnProgress(elapsed, riseEnd));
      const reached = reachedStage(current.tweens, elapsed);
      if (reached && reached !== shown.current) report(reached);
    }
    invalidate();
  });

  return null;
}

/**
 * "Comparar con el plano": while `compare` is on the camera looks straight down at the whole sheet, turning is locked
 * (drag pans, wheel and pinch zoom) and, on every frame, the four corners of the sheet are projected with the live
 * camera so the screen can put the image of the plan exactly on the floor. When it turns off, the camera goes back to
 * where it was.
 */
function Comparer({
  compare,
  sheet,
  recenter,
  orbitRef,
  onRect,
}: {
  compare: boolean;
  sheet: { width: number; depth: number } | null;
  recenter: number;
  orbitRef: MutableRefObject<OrbitControls | null>;
  onRect?: (rect: PixelRect | null) => void;
}) {
  const get = useThree((state) => state.get);
  const hasSize = useThree((state) => state.size.width > 0 && state.size.height > 0);
  const active = compare && !!sheet && hasSize;
  const last = useRef<PixelRect | null>(null);
  const callback = useRef(onRect);
  useEffect(() => {
    callback.current = onRect;
  });
  const emit = useCallback((rect: PixelRect | null) => {
    const rounded = rect && roundRect(rect);
    if (sameRect(last.current, rounded)) return;
    last.current = rounded;
    callback.current?.(rounded);
  }, []);

  // `recenter` is the "Centrar" button: it only re-runs this, so the camera goes back to the top view.
  useEffect(() => {
    const orbit = orbitRef.current;
    if (!active || !orbit || !sheet) return;
    const { camera, size, invalidate } = get();
    const perspective = camera as PerspectiveCamera;
    const saved = {
      position: camera.position.clone(),
      target: orbit.target.clone(),
      near: camera.near,
      far: camera.far,
      minDistance: orbit.minDistance,
      maxDistance: orbit.maxDistance,
      enableRotate: orbit.enableRotate,
      left: orbit.mouseButtons.LEFT,
      one: orbit.touches.ONE,
    };
    const framing = frameBounds(
      { minX: 0, maxX: sheet.width, minY: 0, maxY: sheet.depth, height: 0 },
      { fov: perspective.fov, aspect: size.width / size.height, azimuth: COMPARE_AZIMUTH, elevation: COMPARE_ELEVATION, margin: COMPARE_MARGIN },
    );
    camera.position.set(...framing.position);
    camera.near = Math.max(framing.distance / 60, 0.05);
    camera.far = framing.distance * 12;
    camera.updateProjectionMatrix();
    orbit.target.set(...framing.target);
    orbit.minDistance = framing.radius * 0.2;
    orbit.maxDistance = framing.distance * 6;
    orbit.enableRotate = false;
    orbit.mouseButtons.LEFT = MOUSE.PAN;
    orbit.touches.ONE = TOUCH.PAN;
    orbit.update();
    invalidate();

    return () => {
      emit(null);
      camera.position.copy(saved.position);
      camera.near = saved.near;
      camera.far = saved.far;
      camera.updateProjectionMatrix();
      orbit.target.copy(saved.target);
      orbit.minDistance = saved.minDistance;
      orbit.maxDistance = saved.maxDistance;
      orbit.enableRotate = saved.enableRotate;
      orbit.mouseButtons.LEFT = saved.left;
      orbit.touches.ONE = saved.one;
      orbit.update();
      invalidate();
    };
  }, [active, sheet, recenter, get, orbitRef, emit]);

  useFrame(({ camera, size }) => {
    if (!active || !sheet) return;
    camera.updateMatrixWorld();
    emit(projectSheet(sheet, camera.projectionMatrix.elements, camera.matrixWorldInverse.elements, size, FLOOR_DROP));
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

/** When a partida has no stage (the screen did not classify it), the solid goes by its shape: areas are structure, lines walls, count items finishes. */
const STAGE_BY_SHAPE: Record<Solid['kind'], Stage> = { slab: 'structure', wall: 'walls', box: 'finish' };

export function Vista3DScene({
  solids,
  runs,
  colors,
  sheet,
  bounds,
  showFloor,
  floorImage,
  recenter,
  riseKey,
  stage = LAST_STAGE,
  stages,
  onStage,
  still = false,
  bird = false,
  diorama = false,
  compare = false,
  onCompareRect,
  recording = false,
  onElapsed,
  onRecorded,
  onRecordError,
  preview = false,
}: SceneProps) {
  const floorColor = useMemo(() => tokenColor('--color-surface-sunken'), []);
  const gridColor = useMemo(() => tokenColor('--color-border-strong', '#8a8478'), []);
  const edgeColor = useMemo(() => tokenColor('--color-ink', '#222222').getStyle(), []);
  const surface = useMemo(() => tokenColor('--color-surface', '#ffffff').getStyle(), []);
  const fallback = useMemo(() => tokenColor('--color-text-muted'), []);
  const orbitRef = useRef<OrbitControls | null>(null);
  const animationOff = recording || still;
  const stageOf = (solid: Solid): Stage => stages?.[solid.conditionId] ?? STAGE_BY_SHAPE[solid.kind];
  // The stages that have solids on screen: only they take time in the animation.
  const active = useMemo(() => STAGES.filter((candidate) => solids.some((solid) => (stages?.[solid.conditionId] ?? STAGE_BY_SHAPE[solid.kind]) === candidate)), [solids, stages]);
  // Born flat when the rise will play, so the model never shows standing for a frame before it starts.
  const [registry] = useState(() => (shouldPlay(animationOff) ? new RiseRegistry(LEVELS_FLAT, false) : new RiseRegistry(stageLevels(stage), true)));
  const markerMin = bounds ? Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * MARKER_MIN_SHARE : 0;
  const colorOf = (solid: Solid) => {
    if (solid.role === 'glass') return GLASS_COLOR;
    if (solid.role === 'door') return diorama ? MAQUETA_PALETTE.building : DOOR_COLOR;
    if (diorama) return MAQUETA_COLOR[solid.kind];
    // A sill or a lintel takes the color of the wall that holds it, not that of its own partida.
    const own = solid.role === 'sill' || solid.role === 'lintel' ? (solid.hostId ?? solid.conditionId) : solid.conditionId;
    return colors[own] ?? fallback.getStyle();
  };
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
      <Controls bounds={frame} sheet={sheet} recenter={recenter} bird={bird} compare={compare} orbitRef={orbitRef} preview={preview} />
      {/* Stages ends the rise in layout effects, so its camera is put away before Comparer takes it (in a plain effect). */}
      <Stages registry={registry} stage={stage} onStage={onStage} riseKey={riseKey} off={animationOff} active={active} box={recordBox} bird={bird} recenter={recenter} orbitRef={orbitRef} />
      <Comparer compare={compare && !recording} sheet={sheet} recenter={recenter} orbitRef={orbitRef} onRect={onCompareRect} />
      <Recorder recording={recording} box={recordBox} orbitRef={orbitRef} onElapsed={onElapsed} onRecorded={onRecorded} onError={onRecordError} />
      {diorama && terrain && <Diorama terrain={terrain} />}
      {showFloor && !diorama && sheet && <Floor sheet={sheet} image={floorImage} surface={floorColor.getStyle()} line={gridColor.getStyle()} />}
      <RiseContext.Provider value={registry}>
        {solids.map((solid) => {
          const color = colorOf(solid);
          if (solid.kind === 'wall') {
            return <Walls key={solid.id} solid={solid} color={color} edge={edge} shadows={diorama} stage={stageOf(solid)} opacity={solid.role === 'glass' ? GLASS_OPACITY : 1} />;
          }
          if (solid.kind === 'slab') return <Slab key={solid.id} solid={solid} color={color} edge={edge} shadows={diorama} stage={stageOf(solid)} />;
          return <Box key={solid.id} solid={solid} color={color} edge={edge} markerMin={markerMin} shadows={diorama} stage={stageOf(solid)} />;
        })}
      </RiseContext.Provider>
      {runs && runs.length > 0 && !diorama && <Runs runs={runs} />}
    </Canvas>
  );
}
