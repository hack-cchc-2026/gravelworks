import type { AssistantApi } from './assistant';
import type { CubicacionApi } from './cubicacion';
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
 * project, as always. With a revision: only the conditions of that cubicación revision, which must be a `draft` of
 * the project (404 if it is not of the project, 409 `revision_not_draft` if it is not a draft). It travels as the
 * query parameter `cubicacion_revision_id`, also when creating.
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

  /** Sorted by `page_number`. With a scope, `scale` is the one the revision measures with (contract 03, D9). */
  listPages(projectId: string, scope?: TakeoffScope): Promise<Page[]>;
  getPage(pageId: string, scope?: TakeoffScope): Promise<Page>;
  renamePage(pageId: string, name: string): Promise<Page>;
  /** Absolute or same-origin URL of the page image, ready for an `<img>` or a canvas. */
  pageImageUrl(page: Page): string;

  /**
   * The backend recalculates every condition of the page. With a scope (a draft revision, contract 03 and D9) it sets
   * or clears the scale of that revision only: the scale of the sheet and the manual takeoff do not change, and
   * clearing goes back to the scale of the sheet. A revision that is not a draft answers 409 `revision_not_draft`.
   */
  setPageScale(pageId: string, request: ScaleRequest, scope?: TakeoffScope): Promise<ScaleResponse>;
  clearPageScale(pageId: string, scope?: TakeoffScope): Promise<ScaleResponse>;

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
}
