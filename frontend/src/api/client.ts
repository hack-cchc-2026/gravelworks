import type { AssistantApi } from './assistant';
import type { CopilotoApi } from './copiloto';
import type { ProjectCopilotoApi } from './copilotoProyecto';
import type { CubicacionApi } from './cubicacion';
import type { EstudioApi } from './estudio';
import type { ExpedienteApi } from './expediente';
import type { PropuestaApi } from './propuesta';
import type { SupuestosApi } from './supuestos';
import type { OrgApi } from './org';
import type {
  CompleteUploadResponse,
  Condition,
  ConditionInput,
  ConditionPatch,
  ConditionPatchResponse,
  CreateUploadRequest,
  CreateUploadResponse,
  Page,
  Project,
  QuantityTotal,
  ScaleRequest,
  ScaleResponse,
  ShapesBatchRequest,
  ShapesBatchResponse,
  TakeoffResponse,
  UploadStatus,
} from './types';

/**
 * Whose takeoff a condition or shape route works on (reference contract 03 §2). Omitted: the manual takeoff of the
 * project, as always. With a revision: only the conditions of that cubicación revision of the project (404 if it is
 * not of the project). Reading (`listConditions`, `getTakeoff`) works in any status, so a closed revision still shows
 * what it measured; writing (create, update, delete, `shapesBatch`) needs a `draft` (409 `revision_not_draft`). It
 * travels as the query parameter `cubicacion_revision_id`, also when creating.
 */
export type TakeoffScope = { cubicacionRevisionId: string };

/** Transfer progress of the file itself (step 2 of the upload). */
export type UploadProgress = { loaded: number; total: number };

/**
 * Everything the app needs from the API (reference contract 01 §4).
 * `http.ts` talks to the backend; `mock.ts` implements the same interface in memory.
 */
export interface ApiClient {
  listProjects(): Promise<Project[]>;
  createProject(name: string): Promise<Project>;
  /** Borrado definitivo del proyecto y de todo lo que contiene (contrato 01 §4). */
  deleteProject(projectId: string): Promise<void>;
  getProject(projectId: string): Promise<Project>;

  /** Upload step 1: declare the file and get where to PUT it. */
  createUpload(projectId: string, request: CreateUploadRequest): Promise<CreateUploadResponse>;
  /** Upload step 2: PUT the bytes to `upload_url` (Cloud Storage signed URL, or the backend locally). */
  putFile(
    target: CreateUploadResponse,
    file: Blob,
    onProgress?: (progress: UploadProgress) => void,
    signal?: AbortSignal,
  ): Promise<void>;
  /** Upload step 3: the file is complete; rasterization starts in the background. */
  completeUpload(sourceFileId: string): Promise<CompleteUploadResponse>;
  /** Poll every second until `done` or `failed`. */
  getUpload(sourceFileId: string): Promise<UploadStatus>;

  /**
   * Converts an AutoCAD DWG to a PDF with all its layouts, through the small CAD service (`services/cad`).
   * Not part of the backend contract. Fails with an `ApiError` of code `dwg_conversion_failed`.
   */
  convertDwg(file: File, signal?: AbortSignal): Promise<Blob>;

  /** Sorted by `page_number`. */
  listPages(projectId: string): Promise<Page[]>;
  getPage(pageId: string): Promise<Page>;
  renamePage(pageId: string, name: string): Promise<Page>;
  /** Absolute or same-origin URL of the page image, ready for an `<img>` or a canvas. */
  pageImageUrl(page: Page): string;

  /** The backend recalculates every condition of the page. */
  setPageScale(pageId: string, request: ScaleRequest): Promise<ScaleResponse>;
  clearPageScale(pageId: string): Promise<ScaleResponse>;

  /** Sorted by `sort_index`. */
  listConditions(projectId: string, scope?: TakeoffScope): Promise<Condition[]>;
  /** 409 `duplicate_condition` if name + kind exists; 422 if the quantity matrix is invalid. */
  createCondition(projectId: string, input: ConditionInput, scope?: TakeoffScope): Promise<Condition>;
  /** A condition of another scope answers 404. */
  updateCondition(conditionId: string, patch: ConditionPatch, scope?: TakeoffScope): Promise<ConditionPatchResponse>;
  deleteCondition(conditionId: string, scope?: TakeoffScope): Promise<void>;

  getTakeoff(pageId: string, scope?: TakeoffScope): Promise<TakeoffResponse>;
  /**
   * The only route that writes geometry. One user gesture = one call; it is transactional. A shape on a condition of
   * another scope is 422 `invalid_shape`; deleting one is ignored.
   */
  shapesBatch(pageId: string, request: ShapesBatchRequest, scope?: TakeoffScope): Promise<ShapesBatchResponse>;

  listQuantities(projectId: string): Promise<QuantityTotal[]>;
  /** Same-origin URL of the CSV export of the project. */
  exportCsvUrl(projectId: string): string;
  /** Same-origin URL of the Excel workbook of the project (sheets "Totals" and "Detail"). */
  exportXlsxUrl(projectId: string): string;
  /** Same-origin URL of the PDF of one sheet, with its shapes and legend. */
  exportPdfUrl(pageId: string): string;

  /** Chat of the assistant (reference spec 006). */
  assistant: AssistantApi;

  /** Cubicación by the agent (reference spec 009 §5). */
  cubicacion: CubicacionApi;

  /** Copiloto of a cubicación revision: reads it and proposes corrections the person confirms (reference spec 012). */
  copiloto: CopilotoApi;

  /** Copiloto of the project in the side panel: cubicación, study and budget (reference spec 013). */
  copilotoProyecto: ProjectCopilotoApi;

  /** The project package (ZIP) and its prepared members, for the cubicación (`expediente.ts`). */
  expediente: ExpedienteApi;

  /** The study by partida: current revision, approval and inclusion of each one (contract 04, `estudio.ts`). */
  estudio: EstudioApi;

  /** The working budget of the study, its unit prices, its Excel and the frozen offers (`propuesta.ts`). */
  propuesta: PropuestaApi;

  /** The supuestos de cubicación of the project and their effect on the plazo (`supuestos.ts`). */
  supuestos: SupuestosApi;

  /** The person, their companies and the members of the active one (spec 014, `org.ts`). */
  org: OrgApi;
}
