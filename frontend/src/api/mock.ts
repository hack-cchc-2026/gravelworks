/**
 * In-memory implementation of `ApiClient`, for working without a backend
 * (`npm run dev:mock`) and for tests. It follows the reference contract 01:
 * same shapes, same error codes. Quantities are simulated (see mockQuantities).
 */
import { areValidQuantities, BACKEND_DEFAULT_QUANTITY, qkey } from '../domain/quantityMatrix';
import { createMockAssistant } from './assistantMock';
import { createMockCopiloto } from './copilotoMock';
import { createMockProjectCopiloto } from './copilotoProyectoMock';
import { createMockCubicacion, type MockCubicacionOptions } from './cubicacionMock';
import { createMockEstudio, type MockEstudioOptions } from './estudioMock';
import { createMockPropuesta } from './propuestaMock';
import { createMockSupuestos } from './supuestosMock';
import { createMockOrg, type MockOrgOptions } from './orgMock';
import { createMockExpediente, type MockExpedienteOptions } from './expedienteMock';
import type { ApiClient, TakeoffScope } from './client';
import { ApiError } from './errors';
import { buildingLayout, COLUMN_SIZE, RAFT_THICKNESS, SLAB_THICKNESS, STOREY_HEIGHT, PARTITION_THICKNESS, WALL_THICKNESS, type BuildingSheet, type Piece, type Pt } from './mockBuilding';
import { ARCHITECTURE_PARKING, layerDrawing, layerPlanDataUrl, type LayerKind } from './mockLayers';
import { minimalPdf } from './mockDwgPdf';
import { buildingPlanDataUrl, MOCK_PLAN, PX_PER_M, syntheticPlanDataUrl } from './mockPlan';
import { quantitiesCsv, textDataUrl } from './mockExports';
import { localPackImageUrl, type LocalPack } from './mockLocalPack';
import { simulateMeasurements } from './mockQuantities';
import {
  ACCEPTED_UPLOAD_MIMES,
  MAX_UPLOAD_BYTES,
  type Condition,
  type ConditionKind,
  type Measurement,
  type Page,
  type Project,
  type QuantityTotal,
  type Shape,
  type ShapeType,
  type UploadStatus,
} from './types';

export type MockOptions = {
  /** Start with a sample project, pages, conditions and shapes. */
  seed?: boolean;
  /** With `seed`, also the sample condominium of the developer (Desarrollar). The app asks for it; tests that count projects do not. */
  condominium?: boolean;
  /** Artificial latency per call, in ms. 0 in tests. */
  delayMs?: number;
  /** Pages created for an uploaded PDF. */
  pdfPages?: number;
  now?: () => Date;
  uuid?: () => string;
  /** Pause between the events of the simulated assistant, in ms. 0 in tests. */
  assistantStepMs?: number;
  /**
   * Extra sample projects from a local pack (see mockLocalPack.ts), or a promise of them: calls
   * wait for it. `null` / failed = no pack. Never part of the repo; only the dev server gives one.
   */
  localPack?: LocalPack | null | Promise<LocalPack | null>;
  /** With `seed`, also two sample studies with no sheets: a building permit in process and a public tender already submitted. */
  studies?: boolean;
  /** The simulated cubicación; with `seed`, every project starts with the Los Aromos revision. */
  cubicacion?: MockCubicacionOptions;
  /** The simulated project packages (ZIP); none by default. */
  expediente?: MockExpedienteOptions;
  /** The simulated study by partida; with `seed`, every project starts with the Los Aromos item list. */
  estudio?: MockEstudioOptions;
  /** The simulated person and companies (spec 014); one company where the person is owner by default. */
  org?: MockOrgOptions;
};

type Upload = {
  id: string;
  projectId: string;
  name: string;
  mime: string;
  size: number;
  received: number | null;
  status: UploadStatus['status'];
  pageIds: string[];
  pagesReady: number;
  error: string | null;
};

/** Fixed ids of the seeded example, so a link to it survives a reload of the in-memory API. */
export const MOCK_SEED = {
  projectId: '5eed0000-0000-4000-8000-000000000001',
  pageIds: ['5eed0000-0000-4000-8000-000000000101', '5eed0000-0000-4000-8000-000000000102'],
  /** Second sample project: a residential building. It is the newest, so it lists first. */
  buildingProjectId: '5eed0000-0000-4000-8000-000000000002',
  /** Two sample studies with no sheets (a building permit and a public tender), only with `studies: true`. They are the oldest, so they list last. */
  permitProjectId: '5eed0000-0000-4000-8000-000000000003',
  tenderProjectId: '5eed0000-0000-4000-8000-000000000004',
  /** Sample condominium for the value chain of the developer (Desarrollar), only with `condominium: true`: no sheets, and it lists last. */
  condominiumProjectId: '5eed0000-0000-4000-8000-000000000005',
  /** Typical floor rev. A, typical floor rev. B and foundations. */
  buildingPageIds: ['5eed0000-0000-4000-8000-000000000201', '5eed0000-0000-4000-8000-000000000202', '5eed0000-0000-4000-8000-000000000203'],
  /** Fixed ids of two partidas of the building (the same ids `conditionId` gives), for what is saved about them in the browser. */
  /** Example sheets of the building: electrical, plumbing and paving (other specialties, to lay over the architecture). */
  layerPageIds: ['5eed0000-0000-4000-8000-000000000204', '5eed0000-0000-4000-8000-000000000205', '5eed0000-0000-4000-8000-000000000206'],
  buildingConditionIds: {
    tabique: '5eed0000-0000-4000-8000-000000000402',
    pilar: '5eed0000-0000-4000-8000-000000000403',
    losa: '5eed0000-0000-4000-8000-000000000404',
    artefactos: '5eed0000-0000-4000-8000-000000000407',
  },
} as const;

/** Fixed id of a seeded condition, so what a screen saves about it (links, prices) survives a reload of the simulated app. */
const conditionId = (n: number): string => `5eed0000-0000-4000-8000-000000000${n}`;

const INCHES_PER_METRE = 39.3701;
/** Metres to the inches the conditions store (3 decimals, like the sample conditions). */
const inches = (metres: number): number => Math.round(metres * INCHES_PER_METRE * 1000) / 1000;

/**
 * What the simulated cubicación needs from the simulated takeoff (contract 03 §2, D8): the conditions of a draft
 * revision live in the same store, tagged with it, and only the routes called with that scope see them.
 */
export type MockTakeoffBridge = {
  /** Set by the cubicación mock: the status of a revision of the project, or null when it is not of the project. */
  revisionStatus: (projectId: string, revisionId: string) => string | null;
  /** Copies conditions (of any scope) and their shapes into the scope of a revision: old id → new id. */
  copyConditions: (projectId: string, conditionIds: readonly string[], revisionId: string) => Map<string, string>;
  /** Total of one quantity of a condition over the ready sheets; null = some sheet cannot measure it; undefined = no such condition. */
  total: (conditionId: string, key: string) => number | null | undefined;
};

const SHAPE_KIND: Record<ShapeType, ConditionKind> = {
  line: 'linear',
  lineBezier: 'linear',
  polygon: 'area',
  countItem: 'count',
};

export function createMockClient(options: MockOptions = {}): ApiClient {
  return createMockClientWithBridge(options).client;
}

/** The simulated client, plus the bridge its cubicación uses to reach the takeoff. */
function createMockClientWithBridge(options: MockOptions): { client: ApiClient; bridge: MockTakeoffBridge } {
  const delayMs = options.delayMs ?? 0;
  const pdfPages = options.pdfPages ?? 3;
  const now = options.now ?? (() => new Date());
  const uuid = options.uuid ?? (() => crypto.randomUUID());

  const projects: Project[] = [];
  const pages: Page[] = [];
  const pageTitles = new Map<string, string>();
  /** Sheets that show the residential building instead of the neighbourhood hall. */
  const buildingSheets = new Map<string, BuildingSheet>();
  const layerSheets = new Map<string, LayerKind>();
  const conditions: Condition[] = [];
  /** Condition id → the cubicación revision it belongs to. Absent: the manual takeoff of the project. */
  const revisionOf = new Map<string, string>();
  const scopeOf = (condition: Condition): string | null => revisionOf.get(condition.id) ?? null;
  const shapes: Shape[] = [];
  const uploads = new Map<string, Upload>();
  /** Pages of a local pack: their image is a file the dev server hands out. */
  const packImages = new Map<string, string>();
  /** Measurements and totals the pack brings; dropped (and simulated from then on) once the project is edited. */
  const packMeasurements = new Map<string, Measurement[]>();
  const packQuantities = new Map<string, QuantityTotal[]>();
  /** Set while a pack that arrives later is still loading; it never rejects. */
  let loading: Promise<void> | null = null;

  const wait = <T>(value: () => T): Promise<T> => {
    const go = () =>
      new Promise<T>((resolve, reject) => {
        const run = () => {
          try {
            resolve(structuredClone(value()));
          } catch (error) {
            reject(error);
          }
        };
        if (delayMs > 0) setTimeout(run, delayMs);
        else queueMicrotask(run);
      });
    return loading ? loading.then(go) : go();
  };

  const notFound = (what: string) => new ApiError(404, 'not_found', `${what} not found`);
  const invalid = (code: string, message: string, details: Record<string, unknown> = {}) =>
    new ApiError(422, code, message, details);

  const findProject = (id: string) => {
    const project = projects.find((p) => p.id === id);
    if (!project) throw notFound('project');
    return project;
  };
  const findPage = (id: string) => {
    const page = pages.find((p) => p.id === id);
    if (!page) throw notFound('page');
    return page;
  };
  const findCondition = (id: string) => {
    const condition = conditions.find((c) => c.id === id);
    if (!condition) throw notFound('condition');
    return condition;
  };

  const projectPages = (projectId: string) =>
    pages.filter((p) => p.project_id === projectId).sort((a, b) => a.page_number - b.page_number);
  const projectConditions = (projectId: string, revisionId: string | null = null) =>
    conditions.filter((c) => c.project_id === projectId && scopeOf(c) === revisionId).sort((a, b) => a.sort_index - b.sort_index);

  const bridge: MockTakeoffBridge = {
    revisionStatus: () => null,
    copyConditions: (projectId, conditionIds, revisionId) => {
      const copies = new Map<string, string>();
      for (const sourceId of conditionIds) {
        const source = conditions.find((c) => c.id === sourceId && c.project_id === projectId);
        if (!source || copies.has(sourceId)) continue;
        const copy = addCondition(projectId, { ...structuredClone(source), id: uuid(), sort_index: undefined }, revisionId);
        copies.set(sourceId, copy.id);
        for (const shape of shapes.filter((s) => s.condition_id === sourceId)) shapes.push({ ...structuredClone(shape), id: uuid(), condition_id: copy.id });
      }
      return copies;
    },
    total: (conditionId, key) => {
      const condition = conditions.find((c) => c.id === conditionId);
      if (!condition) return undefined;
      let total = 0;
      for (const page of projectPages(condition.project_id).filter((p) => p.status === 'ready')) {
        const pageShapes = shapes.filter((s) => s.page_id === page.id && s.condition_id === condition.id);
        if (pageShapes.length === 0) continue;
        const value = simulateMeasurements(page, condition, pageShapes).find((m) => m.qkey === key)?.value ?? null;
        if (value === null) return null;
        total += value;
      }
      return total;
    },
  };

  /**
   * The revision a takeoff route reads: null for the manual takeoff; 404 if the revision is not of the project. Any
   * status can be read (contract 03 §2): a closed revision still shows what it measured.
   */
  function resolveReadScope(projectId: string, scope: TakeoffScope | undefined): string | null {
    if (!scope) return null;
    if (bridge.revisionStatus(projectId, scope.cubicacionRevisionId) === null) throw notFound('revision');
    return scope.cubicacionRevisionId;
  }

  /** The revision a takeoff route writes: as reading, and 409 `revision_not_draft` if it is not a draft. */
  function resolveScope(projectId: string, scope: TakeoffScope | undefined): string | null {
    const revisionId = resolveReadScope(projectId, scope);
    if (revisionId !== null && bridge.revisionStatus(projectId, revisionId) !== 'draft') {
      throw new ApiError(409, 'revision_not_draft', 'revision is not a draft');
    }
    return revisionId;
  }

  /** A condition by id, only in the scope asked for: any other answers 404. */
  function findScopedCondition(conditionId: string, scope: TakeoffScope | undefined): { condition: Condition; revisionId: string | null } {
    const condition = findCondition(conditionId);
    const revisionId = resolveScope(condition.project_id, scope);
    if (scopeOf(condition) !== revisionId) throw notFound('condition');
    return { condition, revisionId };
  }

  function measure(page: Page, conditionIds?: Set<string>, revisionId: string | null = null): Measurement[] {
    return projectConditions(page.project_id, revisionId)
      .filter((c) => !conditionIds || conditionIds.has(c.id))
      .flatMap((c) =>
        simulateMeasurements(
          page,
          c,
          shapes.filter((s) => s.page_id === page.id && s.condition_id === c.id),
        ),
      );
  }

  function addPage(projectId: string, name: string, status: Page['status'], id: string = uuid()): Page {
    const page: Page = {
      id,
      project_id: projectId,
      page_number: projectPages(projectId).length + 1,
      name,
      status,
      width_px: status === 'ready' ? MOCK_PLAN.width : null,
      height_px: status === 'ready' ? MOCK_PLAN.height : null,
      dpi: status === 'ready' ? MOCK_PLAN.dpi : null,
      scale: null,
      image_url: '',
    };
    page.image_url = `/api/pages/${page.id}/image`;
    pages.push(page);
    return page;
  }

  function markReady(page: Page) {
    page.status = 'ready';
    page.width_px = MOCK_PLAN.width;
    page.height_px = MOCK_PLAN.height;
    page.dpi = MOCK_PLAN.dpi;
  }

  function addCondition(projectId: string, input: Partial<Condition> & Pick<Condition, 'name' | 'kind'>, revisionId: string | null = null): Condition {
    const condition: Condition = {
      id: input.id ?? uuid(),
      project_id: projectId,
      name: input.name,
      kind: input.kind,
      color: input.color ?? '#1F77B4',
      height_in: input.height_in ?? null,
      width_in: input.width_in ?? null,
      depth_in: input.depth_in ?? null,
      diameter_in: input.diameter_in ?? null,
      slope_pct: input.slope_pct ?? 0,
      drop_run_in: input.drop_run_in ?? null,
      quantities: input.quantities ?? [BACKEND_DEFAULT_QUANTITY[input.kind]],
      notes: input.notes ?? null,
      sort_index: input.sort_index ?? projectConditions(projectId, revisionId).length,
    };
    conditions.push(condition);
    if (revisionId !== null) revisionOf.set(condition.id, revisionId);
    return condition;
  }

  /** The name is unique within its scope: the manual takeoff, or one revision. */
  function assertUnique(projectId: string, name: string, kind: ConditionKind, exceptId?: string, revisionId: string | null = null) {
    const clash = projectConditions(projectId, revisionId).some(
      (c) => c.id !== exceptId && c.kind === kind && c.name.toLowerCase() === name.toLowerCase(),
    );
    if (clash) throw new ApiError(409, 'duplicate_condition', 'A condition with that name and kind already exists');
  }

  if (options.seed) seed();
  addLocalPack(options.localPack);

  function seed() {
    if (options.condominium) seedCondominium();
    seedHall();
    seedBuilding();
    if (options.studies) seedStudies();
  }

  /** Two projects with no sheets, to show studies that are not a tender being measured. Their type and state are in the browser (src/estudios/ejemplo.ts). */
  function seedStudies() {
    projects.push(
      { id: MOCK_SEED.permitProjectId, name: 'Ejemplo: Casa El Roble (permiso de edificación)', created_at: '2026-12-16T15:00:00Z' },
      { id: MOCK_SEED.tenderProjectId, name: 'Ejemplo: Escuela Villa Alegre (licitación pública)', created_at: '2026-12-15T15:00:00Z' },
    );
  }

  /** The condominium of the developer sample: only the project; its chain lives in the browser (inmobiliaria/ejemplo.ts). */
  function seedCondominium() {
    projects.push({ id: MOCK_SEED.condominiumProjectId, name: 'Ejemplo: Condominio Los Robles', created_at: '2026-12-14T15:00:00Z' });
  }

  function seedHall() {
    const project: Project = { id: MOCK_SEED.projectId, name: 'Sede vecinal Pudahuel', created_at: '2026-12-18T15:00:00Z' };
    projects.push(project);
    const first = addPage(project.id, 'A-101 Planta general', 'ready', MOCK_SEED.pageIds[0]);
    addPage(project.id, 'A-102 Planta de techumbre', 'ready', MOCK_SEED.pageIds[1]);
    first.scale = { value: 12 / 100, custom_value: null, source: 'preset' };

    const muro = addCondition(project.id, {
      id: conditionId(301),
      name: 'Muro perimetral',
      kind: 'linear',
      color: '#D9480F',
      height_in: 94.488,
      quantities: [
        { type: 'lineLength', uom: 'LM' },
        { type: 'surfaceAreaSingleSide', uom: 'SM' },
      ],
    });
    const radier = addCondition(project.id, {
      id: conditionId(302),
      name: 'Radier',
      kind: 'area',
      color: '#1C7ED6',
      height_in: 3.937,
      quantities: [
        { type: 'areaBackouts', uom: 'SM' },
        { type: 'volume', uom: 'M3' },
      ],
    });
    const luminaria = addCondition(project.id, {
      id: conditionId(303),
      name: 'Luminarias',
      kind: 'count',
      color: '#2F9E44',
      quantities: [{ type: 'count', uom: 'EA' }],
    });

    const pt = (xPx: number, yPx: number) => ({ x: xPx / MOCK_PLAN.width, y: yPx / MOCK_PLAN.height });
    const outline = [pt(1200, 1000), pt(5200, 1000), pt(5200, 2400), pt(4200, 2400), pt(4200, 3600), pt(1200, 3600)];
    outline.forEach((point, i) => {
      shapes.push({
        id: uuid(),
        page_id: first.id,
        condition_id: muro.id,
        type: 'line',
        points: [point, outline[(i + 1) % outline.length]],
        meta: {},
        z_index: 0,
      });
    });
    shapes.push({
      id: uuid(),
      page_id: first.id,
      condition_id: radier.id,
      type: 'polygon',
      points: outline,
      meta: { backouts: [[pt(1500, 2500), pt(2400, 2500), pt(2400, 3200), pt(1500, 3200)]] },
      z_index: 0,
    });
    for (const [x, y] of [[1900, 1600], [3900, 1600], [4700, 1600], [2300, 2900], [3800, 3000]]) {
      shapes.push({ id: uuid(), page_id: first.id, condition_id: luminaria.id, type: 'countItem', points: [pt(x, y)], meta: {}, z_index: 0 });
    }
  }

  /** Residential building: two revisions of the typical floor, measured on the drawn layout, and the foundations. */
  function seedBuilding() {
    const project: Project = { id: MOCK_SEED.buildingProjectId, name: 'Edificio Las Araucarias', created_at: '2026-12-18T16:00:00Z' };
    projects.push(project);
    const sheets: [string, BuildingSheet][] = [
      ['A-101 Planta piso tipo (rev. A)', 'floorA'],
      ['A-101 Planta piso tipo (rev. B)', 'floorB'],
      ['E-201 Planta de fundaciones', 'foundations'],
    ];
    const [floorA, floorB, foundations] = sheets.map(([name, kind], i) => {
      const page = addPage(project.id, name, 'ready', MOCK_SEED.buildingPageIds[i]);
      page.scale = { value: 12 / 100, custom_value: null, source: 'preset' };
      buildingSheets.set(page.id, kind);
      return page;
    });

    const muro = addCondition(project.id, {
      id: conditionId(401),
      name: 'Muro de hormigón e=20 cm',
      kind: 'linear',
      color: '#D9480F',
      height_in: inches(STOREY_HEIGHT),
      width_in: inches(WALL_THICKNESS),
      quantities: [
        { type: 'lineLength', uom: 'LM' },
        { type: 'surfaceAreaSingleSide', uom: 'SM' },
        { type: 'volume', uom: 'M3' },
      ],
    });
    const tabique = addCondition(project.id, {
      id: MOCK_SEED.buildingConditionIds.tabique,
      name: 'Tabique e=10 cm',
      kind: 'linear',
      color: '#AE3EC9',
      height_in: inches(STOREY_HEIGHT),
      width_in: inches(PARTITION_THICKNESS),
      quantities: [
        { type: 'lineLength', uom: 'LM' },
        { type: 'surfaceAreaBothSides', uom: 'SM' },
      ],
    });
    const pilar = addCondition(project.id, {
      id: MOCK_SEED.buildingConditionIds.pilar,
      name: 'Pilar 30×30',
      kind: 'count',
      color: '#0C8599',
      height_in: inches(STOREY_HEIGHT),
      width_in: inches(COLUMN_SIZE),
      depth_in: inches(COLUMN_SIZE),
      quantities: [
        { type: 'count', uom: 'EA' },
        { type: 'volume', uom: 'M3' },
      ],
    });
    // Like the sample raft, an area condition takes its thickness from `height_in` for the volume.
    const losa = addCondition(project.id, {
      id: MOCK_SEED.buildingConditionIds.losa,
      name: 'Losa e=15 cm',
      kind: 'area',
      color: '#1C7ED6',
      height_in: inches(SLAB_THICKNESS),
      quantities: [
        { type: 'areaBackouts', uom: 'SM' },
        { type: 'volume', uom: 'M3' },
      ],
    });
    const radier = addCondition(project.id, {
      id: conditionId(405),
      name: 'Radier e=10 cm',
      kind: 'area',
      color: '#2F9E44',
      height_in: inches(RAFT_THICKNESS),
      quantities: [
        { type: 'areaNoBackouts', uom: 'SM' },
        { type: 'volume', uom: 'M3' },
      ],
    });
    const puertas = addCondition(project.id, { id: conditionId(406), name: 'Puertas', kind: 'count', color: '#F59F00', quantities: [{ type: 'count', uom: 'EA' }] });
    const artefactos = addCondition(project.id, {
      id: MOCK_SEED.buildingConditionIds.artefactos,
      name: 'Artefactos sanitarios',
      kind: 'count',
      color: '#E03131',
      quantities: [{ type: 'count', uom: 'EA' }],
    });

    /** Metres on the sheet to the page's 0-1 coordinates. */
    const unit = ([x, y]: Pt) => ({ x: (x * PX_PER_M) / MOCK_PLAN.width, y: (y * PX_PER_M) / MOCK_PLAN.height });
    const add = (page: Page, condition: Condition, type: ShapeType, points: Pt[], meta: Shape['meta'] = {}) =>
      shapes.push({ id: uuid(), page_id: page.id, condition_id: condition.id, type, points: points.map(unit), meta, z_index: 0 });
    const lines = (page: Page, condition: Condition, pieces: Piece[]) => pieces.forEach((p) => add(page, condition, 'line', [p.a, p.b]));

    for (const [page, kind] of [[floorA, 'floorA'], [floorB, 'floorB']] as const) {
      const layout = buildingLayout(kind);
      lines(page, muro, layout.walls);
      lines(page, tabique, layout.partitions);
      layout.columns.forEach((c) => add(page, pilar, 'countItem', [c]));
      layout.doors.forEach((d) => add(page, puertas, 'countItem', [d.c]));
      layout.fixtures.forEach((f) => add(page, artefactos, 'countItem', [f.c]));
      add(page, losa, 'polygon', layout.slab, { backouts: layout.slabBackouts.map((ring) => ring.map(unit)) });
    }
    add(foundations, radier, 'polygon', buildingLayout('foundations').raft);

    // Parking of the architecture (rev. B): six spaces, which the paving example counts as five.
    const parking = addCondition(project.id, { id: conditionId(408), name: 'Estacionamientos', kind: 'count', color: '#5F3DC4', quantities: [{ type: 'count', uom: 'EA' }] });
    ARCHITECTURE_PARKING.forEach((p) => add(floorB, parking, 'countItem', [p]));

    // Example sheets of other specialties, over the same footprint.
    const COLORS: Record<string, string> = { 'Canalización eléctrica PVC 20 mm': '#E8590C', 'Centros de luz': '#F08C00', Enchufes: '#FF8787', 'Cañería de alcantarillado PVC 110 mm': '#1971C2', 'Cañería de agua potable cobre 3/4"': '#0B7285', 'Llaves de paso': '#1864AB', 'Vereda de hormigón': '#7048E8', 'Pavimento de estacionamientos': '#868E96' };
    const layerSheetsSpec: [LayerKind, string][] = [['electrical', MOCK_SEED.layerPageIds[0]], ['sanitary', MOCK_SEED.layerPageIds[1]], ['pavement', MOCK_SEED.layerPageIds[2]]];
    let next = 409;
    for (const [kind, id] of layerSheetsSpec) {
      const drawing = layerDrawing(kind);
      const page = addPage(project.id, drawing.title, 'ready', id);
      page.scale = { value: 12 / 100, custom_value: null, source: 'preset' };
      layerSheets.set(page.id, kind);
      const partida = (name: string, pk: ConditionKind, quantities: Condition['quantities'], extra: Partial<Condition> = {}) =>
        conditions.find((c) => c.project_id === project.id && c.name === name) ?? addCondition(project.id, { id: conditionId((next += 1) - 1), name, kind: pk, color: COLORS[name] ?? drawing.color, quantities, ...extra });
      for (const [name, items] of Object.entries(drawing.strokes)) items.forEach((pts) => add(page, partida(name, 'linear', [{ type: 'lineLength', uom: 'LM' }]), 'line', pts));
      for (const [name, items] of Object.entries(drawing.areas)) items.forEach((pts) => add(page, partida(name, 'area', [{ type: 'areaNoBackouts', uom: 'SM' }], { height_in: inches(0.12) }), 'polygon', pts));
      for (const [name, items] of Object.entries(drawing.marks)) items.forEach((p) => add(page, partida(name, 'count', [{ type: 'count', uom: 'EA' }]), 'countItem', [p]));
    }
  }

  /** A project edit makes the totals the pack brought stale: from here on they are simulated like any other project's. */
  function dropPackTotals(projectId: string) {
    packQuantities.delete(projectId);
    for (const page of projectPages(projectId)) packMeasurements.delete(page.id);
  }

  /** Adds the pack's projects as they come (same ids); one whose id is already taken, the seed's for instance, is skipped. */
  function addLocalPack(pack: MockOptions['localPack']) {
    const apply = (value: LocalPack | null) => {
      for (const entry of value?.projects ?? []) {
        if (projects.some((p) => p.id === entry.project.id)) continue;
        projects.push({ ...entry.project });
        for (const { page, image_file, takeoff } of entry.pages) {
          if (pages.some((p) => p.id === page.id)) continue;
          const image_url = localPackImageUrl(image_file);
          pages.push({ ...page, image_url });
          packImages.set(page.id, image_url);
          shapes.push(...takeoff.shapes.filter((s) => !shapes.some((x) => x.id === s.id)));
          packMeasurements.set(page.id, takeoff.measurements);
        }
        conditions.push(...entry.conditions.filter((c) => !conditions.some((x) => x.id === c.id)));
        packQuantities.set(entry.project.id, entry.quantities);
      }
    };
    if (pack && 'then' in pack) {
      loading = pack.then(apply, () => undefined).then(() => {
        loading = null;
      });
    } else {
      apply(pack ?? null);
    }
  }

  /** Totals of the project on the spot: shared by `listQuantities` and the simulated exports. */
  function computeTotals(projectId: string): QuantityTotal[] {
    const packed = packQuantities.get(projectId);
    if (packed) return packed;
    const readyPages = projectPages(projectId).filter((p) => p.status === 'ready');
    const totals: QuantityTotal[] = [];
    for (const condition of projectConditions(projectId)) {
      for (const spec of condition.quantities) {
        const key = qkey(spec);
        const total: QuantityTotal = {
          condition_id: condition.id,
          name: condition.name,
          kind: condition.kind,
          qkey: key,
          total: null,
          measured_pages: 0,
          unmeasured_pages: 0,
          warnings: [],
        };
        for (const page of readyPages) {
          const pageShapes = shapes.filter((s) => s.page_id === page.id && s.condition_id === condition.id);
          if (pageShapes.length === 0) continue;
          const measurement = simulateMeasurements(page, condition, pageShapes).find((m) => m.qkey === key);
          if (!measurement || measurement.value === null) {
            total.unmeasured_pages += 1;
          } else {
            total.total = (total.total ?? 0) + measurement.value;
            total.measured_pages += 1;
            total.warnings.push(...measurement.warnings);
          }
        }
        if (total.total === null && total.unmeasured_pages === 0) total.total = 0;
        totals.push(total);
      }
    }
    return totals;
  }

  const client: Omit<ApiClient, 'assistant' | 'cubicacion' | 'copiloto' | 'copilotoProyecto' | 'expediente' | 'estudio' | 'propuesta' | 'supuestos' | 'org'> = {
    listProjects: () => wait(() => [...projects].sort((a, b) => b.created_at.localeCompare(a.created_at))),
    createProject: (name) =>
      wait(() => {
        const trimmed = name.trim();
        if (!trimmed) throw invalid('validation_error', 'name is required');
        const project: Project = { id: uuid(), name: trimmed, created_at: now().toISOString() };
        projects.push(project);
        return project;
      }),
    deleteProject: (projectId) =>
      wait(() => {
        const project = findProject(projectId);
        projects.splice(projects.indexOf(project), 1);
      }),
    getProject: (projectId) => wait(() => findProject(projectId)),

    createUpload: (projectId, request) =>
      wait(() => {
        findProject(projectId);
        if (request.size > MAX_UPLOAD_BYTES) throw new ApiError(413, 'file_too_large', 'File exceeds 200 MB');
        if (request.size === 0) throw invalid('empty_file', 'File is empty');
        if (!(ACCEPTED_UPLOAD_MIMES as readonly string[]).includes(request.mime)) {
          throw invalid('unsupported_file_type', 'Only PDF, JPG and PNG are accepted');
        }
        const id = uuid();
        uploads.set(id, {
          id,
          projectId,
          name: request.name,
          mime: request.mime,
          size: request.size,
          received: null,
          status: 'uploaded',
          pageIds: [],
          pagesReady: 0,
          error: null,
        });
        return {
          source_file_id: id,
          upload_url: `/api/uploads/${id}/content`,
          method: 'PUT' as const,
          headers: { 'Content-Type': request.mime },
        };
      }),
    async putFile(target, file, onProgress, signal) {
      const upload = uploads.get(target.source_file_id);
      if (!upload) throw notFound('upload');
      if (upload.status !== 'uploaded') throw new ApiError(409, 'upload_already_completed', 'Upload already completed');
      const steps = delayMs > 0 ? 8 : 1;
      for (let step = 1; step <= steps; step += 1) {
        if (signal?.aborted) throw new DOMException('Upload aborted', 'AbortError');
        if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
        onProgress?.({ loaded: Math.round((file.size * step) / steps), total: file.size });
      }
      upload.received = file.size;
    },
    async convertDwg(_file, signal) {
      // Simulated: nothing is read or sent; a minimal valid PDF comes back after a short wait.
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs * 4));
      if (signal?.aborted) throw new DOMException('Conversion aborted', 'AbortError');
      return new Blob([minimalPdf() as BlobPart], { type: 'application/pdf' });
    },
    completeUpload: (sourceFileId) =>
      wait(() => {
        const upload = uploads.get(sourceFileId);
        if (!upload) throw notFound('upload');
        if (upload.received !== upload.size) {
          throw new ApiError(409, 'upload_incomplete', 'Upload is incomplete', {
            expected_bytes: upload.size,
            actual_bytes: upload.received ?? 0,
          });
        }
        if (upload.status === 'uploaded') {
          upload.status = 'processing';
          const count = upload.mime === 'application/pdf' ? pdfPages : 1;
          const base = upload.name.replace(/\.[^.]+$/, '');
          for (let i = 1; i <= count; i += 1) {
            const page = addPage(upload.projectId, count === 1 ? base : `${base} · ${i}`, 'pending');
            pageTitles.set(page.id, base);
            upload.pageIds.push(page.id);
          }
        }
        return { source_file_id: sourceFileId };
      }),
    getUpload: (sourceFileId) =>
      wait(() => {
        const upload = uploads.get(sourceFileId);
        if (!upload) throw notFound('upload');
        // Each poll finishes one more page, so the progress is visible.
        if (upload.status === 'processing') {
          if (upload.pagesReady < upload.pageIds.length) {
            markReady(findPage(upload.pageIds[upload.pagesReady]));
            upload.pagesReady += 1;
          }
          if (upload.pagesReady >= upload.pageIds.length) upload.status = 'done';
        }
        return {
          status: upload.status,
          page_count: upload.status === 'uploaded' ? null : upload.pageIds.length,
          pages_ready: upload.pagesReady,
          error: upload.error,
        };
      }),

    listPages: (projectId) =>
      wait(() => {
        findProject(projectId);
        return projectPages(projectId);
      }),
    getPage: (pageId) => wait(() => findPage(pageId)),
    renamePage: (pageId, name) =>
      wait(() => {
        const page = findPage(pageId);
        const trimmed = name.trim();
        if (!trimmed) throw invalid('validation_error', 'name is required');
        page.name = trimmed;
        return page;
      }),
    pageImageUrl: (page) => {
      const project = projects.find((p) => p.id === page.project_id);
      const packed = packImages.get(page.id);
      if (packed) return packed;
      const title = pageTitles.get(page.id) ?? project?.name ?? 'GravelWorks';
      const building = buildingSheets.get(page.id);
      const layerKind = layerSheets.get(page.id);
      if (layerKind) return layerPlanDataUrl(layerKind);
      return building ? buildingPlanDataUrl(title, page.name, building) : syntheticPlanDataUrl(title, page.name);
    },

    setPageScale: (pageId, request) =>
      wait(() => {
        const page = findPage(pageId);
        if (!(request.value > 0) || !Number.isFinite(request.value)) throw invalid('validation_error', 'value must be > 0');
        dropPackTotals(page.project_id);
        page.scale = { value: request.value, custom_value: request.custom_value ?? null, source: request.source };
        return { page, measurements: measure(page) };
      }),
    clearPageScale: (pageId) =>
      wait(() => {
        const page = findPage(pageId);
        dropPackTotals(page.project_id);
        page.scale = null;
        return { page, measurements: measure(page) };
      }),

    listConditions: (projectId, scope) =>
      wait(() => {
        findProject(projectId);
        return projectConditions(projectId, resolveReadScope(projectId, scope));
      }),
    createCondition: (projectId, input, scope) =>
      wait(() => {
        findProject(projectId);
        const revisionId = resolveScope(projectId, scope);
        const name = input.name.trim();
        if (!name) throw invalid('validation_error', 'name is required');
        assertUnique(projectId, name, input.kind, undefined, revisionId);
        const quantities = input.quantities ?? [BACKEND_DEFAULT_QUANTITY[input.kind]];
        if (!areValidQuantities(input.kind, quantities, input.slope_pct ?? 0)) {
          throw invalid('invalid_quantities', 'Invalid quantity matrix');
        }
        if (revisionId === null) dropPackTotals(projectId);
        return addCondition(projectId, { ...input, name, quantities }, revisionId);
      }),
    updateCondition: (conditionId, patch, scope) =>
      wait(() => {
        const { condition, revisionId } = findScopedCondition(conditionId, scope);
        if ('kind' in patch) throw invalid('validation_error', 'kind cannot change');
        const next: Condition = { ...condition, ...patch, name: (patch.name ?? condition.name).trim() };
        if (!next.name) throw invalid('validation_error', 'name is required');
        assertUnique(condition.project_id, next.name, condition.kind, condition.id, revisionId);
        if (!areValidQuantities(next.kind, next.quantities, next.slope_pct)) {
          throw invalid('invalid_quantities', 'Invalid quantity matrix');
        }
        if (revisionId === null) dropPackTotals(condition.project_id);
        Object.assign(condition, next);
        const measurements = projectPages(condition.project_id).flatMap((page) => measure(page, new Set([condition.id]), revisionId));
        return { condition, measurements };
      }),
    deleteCondition: (conditionId, scope) =>
      wait(() => {
        const { condition, revisionId } = findScopedCondition(conditionId, scope);
        if (revisionId === null) dropPackTotals(condition.project_id);
        conditions.splice(conditions.indexOf(condition), 1);
        revisionOf.delete(condition.id);
        for (let i = shapes.length - 1; i >= 0; i -= 1) {
          if (shapes[i].condition_id === conditionId) shapes.splice(i, 1);
        }
        return undefined;
      }),

    getTakeoff: (pageId, scope) =>
      wait(() => {
        const page = findPage(pageId);
        const revisionId = resolveReadScope(page.project_id, scope);
        const inScope = new Set(projectConditions(page.project_id, revisionId).map((c) => c.id));
        const measurements = revisionId === null ? (packMeasurements.get(pageId) ?? measure(page)) : measure(page, undefined, revisionId);
        return { page, shapes: shapes.filter((s) => s.page_id === pageId && inScope.has(s.condition_id)), measurements };
      }),
    shapesBatch: (pageId, request, scope) =>
      wait(() => {
        const page = findPage(pageId);
        const revisionId = resolveScope(page.project_id, scope);
        if (page.status !== 'ready') throw new ApiError(409, 'page_not_ready', 'Page is not ready');
        const inScope = new Set(projectConditions(page.project_id, revisionId).map((c) => c.id));
        // Transactional: validate everything first, write nothing if one shape is invalid.
        request.upserts.forEach((shape, index) => {
          const fail = (message: string) => invalid('invalid_shape', message, { index });
          // A condition of another scope is as unknown as one that does not exist.
          const condition = conditions.find((c) => c.id === shape.condition_id && c.project_id === page.project_id && inScope.has(c.id));
          if (!condition) throw fail('unknown condition');
          if (SHAPE_KIND[shape.type] !== condition.kind) throw fail('shape type does not match the condition kind');
          if (!shape.points.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) throw fail('point out of range');
          const min = shape.type === 'polygon' ? 3 : shape.type === 'countItem' ? 1 : 2;
          if (shape.points.length < min) throw fail('not enough points');
          const existing = shapes.find((s) => s.id === shape.id);
          if (existing && existing.page_id !== pageId) throw new ApiError(409, 'id_conflict', 'Shape id belongs to another page', { index });
          if (existing && !inScope.has(existing.condition_id)) throw fail('shape of another scope');
        });

        if (revisionId === null) dropPackTotals(page.project_id);
        const affected = new Set<string>();
        for (const id of request.deletes) {
          // Deleting a shape of another scope is ignored.
          const i = shapes.findIndex((s) => s.id === id && s.page_id === pageId && inScope.has(s.condition_id));
          if (i >= 0) {
            affected.add(shapes[i].condition_id);
            shapes.splice(i, 1);
          }
        }
        const written: Shape[] = [];
        for (const incoming of request.upserts) {
          const shape: Shape = { ...incoming, page_id: pageId, meta: incoming.meta ?? {}, z_index: incoming.z_index ?? 0 };
          const i = shapes.findIndex((s) => s.id === shape.id);
          if (i >= 0) {
            affected.add(shapes[i].condition_id);
            shapes[i] = shape;
          } else {
            shapes.push(shape);
          }
          affected.add(shape.condition_id);
          written.push(shape);
        }
        return { shapes: written, measurements: measure(page, affected, revisionId) };
      }),

    listQuantities: (projectId) =>
      wait(() => {
        findProject(projectId);
        return computeTotals(projectId);
      }),
    exportCsvUrl: (projectId) => textDataUrl('text/csv', quantitiesCsv(computeTotals(projectId))),
    exportXlsxUrl: (projectId) =>
      textDataUrl('text/plain', `Simulated Excel export of project ${projectId} (not a real workbook).\n\n${quantitiesCsv(computeTotals(projectId))}`),
    exportPdfUrl: (pageId) =>
      textDataUrl('text/plain', `Simulated PDF export of sheet ${pageId} (not a real PDF).\n`),
  };
  const expediente = createMockExpediente({ delayMs, uuid, now, ...options.expediente });
  const baseCubicacion = createMockCubicacion(client, { seed: options.seed, delayMs, uuid, now, listArchives: expediente.listArchives, ...options.cubicacion }, bridge);
  // The copiloto reads the cubicación and records the key of what the browser confirms (spec 012).
  const { copiloto, cubicacion, createdWith } = createMockCopiloto(baseCubicacion, { delayMs, uuid, now });
  const copilotoProyecto = createMockProjectCopiloto(copiloto, cubicacion, createdWith, { delayMs, uuid, now });
  const estudio = createMockEstudio({ seed: options.seed, cubicacion, delayMs, uuid, now, ...options.estudio });
  const withCubicacion = {
    ...client,
    expediente,
    cubicacion,
    copiloto,
    copilotoProyecto,
    estudio,
    propuesta: createMockPropuesta({ estudio, delayMs, uuid, now }),
    supuestos: createMockSupuestos({ estudio, delayMs }),
    org: createMockOrg({ delayMs, uuid, now, ...options.org }),
  };
  return { client: { ...withCubicacion, assistant: createMockAssistant(withCubicacion, { stepMs: options.assistantStepMs, uuid, now }) }, bridge };
}
