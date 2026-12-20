import type { ApiClient } from '../api/client';
import { ApiError, errorMessage } from '../api/errors';

export type UploadPhase = 'queued' | 'converting' | 'sending' | 'processing' | 'done' | 'failed';

/** One file of the progress panel. */
export type UploadItem = {
  /** Local id; the server id only exists after step 1. */
  id: string;
  /** For a DWG it becomes the name of the PDF once the conversion is done. */
  name: string;
  size: number;
  phase: UploadPhase;
  /** Bytes transferred so far (step 2). */
  sent: number;
  /** `null` until the server knows how many sheets the file has. */
  pageCount: number | null;
  pagesReady: number;
  /** The last poll failed; the numbers shown are the previous ones. */
  progressUnavailable: boolean;
  /** Message for a person, in Spanish. Set when the file failed or finished with failed sheets. */
  error: string | null;
  canRetry: boolean;
};

/** A file that passed `validateFile`, with the MIME to declare. */
export type UploadEntry = {
  file: File;
  mime: string;
  /** An AutoCAD DWG: it is converted to PDF (phase «converting») before the usual upload. `mime` is then the PDF's. */
  dwg?: boolean;
  /** The ZIP of the project package: it skips this queue and is prepared whole by the backend (CUB-01). */
  zip?: boolean;
};

export type UploadQueueOptions = {
  api: ApiClient;
  projectId: string;
  /** Called when the sheets of the project may have changed, so the list can refresh. */
  onPagesChanged: () => void;
  /** Reference contract 01 §4: poll every second. */
  pollMs?: number;
};

export type UploadQueue = {
  getSnapshot: () => readonly UploadItem[];
  subscribe: (listener: () => void) => () => void;
  /** Queues files; they upload one after another, in this order. */
  add: (entries: UploadEntry[]) => void;
  /**
   * Tries a failed file again. If its bytes already reached the server it goes on
   * from «complete» (idempotent) with the same upload; otherwise it starts over.
   */
  retry: (id: string) => void;
  /** Clears the list; ignored while a file is still uploading or processing. */
  dismiss: () => void;
  /** Call when the owner mounts; the returned function aborts the transfer and stops polling. */
  connect: () => () => void;
};

/** Retrying these gives the same answer: the file itself is the problem. */
const FILE_PROBLEM_CODES = new Set(['file_too_large', 'empty_file', 'unsupported_file_type']);

const PROCESSING_FAILED = 'No se pudo procesar el archivo. Puede estar dañado o protegido con contraseña.';
const SOME_PAGES_FAILED = 'Algunas hojas no se pudieron procesar.';
const LOST_CONTACT = 'Perdimos el contacto con el servidor mientras procesaba el archivo. Reintenta en un momento.';

/** Failed polls in a row (about as many seconds) before giving up on a file, so the queue is not held forever. */
const MAX_FAILED_POLLS = 30;

/** What the queue keeps per file besides what the panel shows. */
type Tracked = UploadEntry & {
  /** Set once the bytes are on the server (step 2 done): a retry resumes this upload instead of creating another. */
  sourceFileId: string | null;
  /** The PDF a DWG became. Kept so a retry after the conversion does not convert again. */
  converted: File | null;
};

export function isActive(items: readonly UploadItem[]): boolean {
  return items.some(
    (item) => item.phase === 'queued' || item.phase === 'converting' || item.phase === 'sending' || item.phase === 'processing',
  );
}

function isFinished(item: UploadItem): boolean {
  return item.phase === 'done' || item.phase === 'failed';
}

/**
 * Sheets of the file that did not become ready. The API only reports totals,
 * so this is known when the file finishes: `page_count - pages_ready`.
 */
export function failedPages(item: UploadItem): number {
  if (!isFinished(item) || item.pageCount === null) return 0;
  return Math.max(0, item.pageCount - item.pagesReady);
}

export function hasErrors(item: UploadItem): boolean {
  return item.phase === 'failed' || item.error !== null || failedPages(item) > 0;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/** The request did not reach the server or the server stumbled: worth asking again. */
function isTransient(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

/** The server understood and said no: the same call will get the same answer. */
function isRejection(error: unknown): boolean {
  return error instanceof ApiError && error.status >= 400 && error.status < 500;
}

function canRetryAfter(error: unknown): boolean {
  return !(error instanceof ApiError && FILE_PROBLEM_CODES.has(error.code));
}

/**
 * Upload of the files of one project, outside React so it can be tested alone.
 * Per file (reference contract 01 §4): declare it, PUT the bytes, tell the
 * server it is complete, and poll until its sheets are ready.
 */
export function createUploadQueue(options: UploadQueueOptions): UploadQueue {
  const { api, projectId, onPagesChanged } = options;
  const pollMs = options.pollMs ?? 1000;

  let items: readonly UploadItem[] = [];
  const entries = new Map<string, Tracked>();
  const listeners = new Set<() => void>();
  let abort = new AbortController();
  let running = false;
  let nextId = 1;

  function emit(next: readonly UploadItem[]) {
    items = next;
    for (const listener of listeners) listener();
  }

  function patch(id: string, changes: Partial<UploadItem>) {
    emit(items.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }

  /** Resolves after `ms`, or at once if the queue is disconnected. */
  function sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal.addEventListener('abort', done);
    });
  }

  async function poll(id: string, name: string, sourceFileId: string, signal: AbortSignal) {
    let pageCount: number | null = null;
    let pagesReady = 0;
    let failedPolls = 0;
    for (;;) {
      await sleep(pollMs, signal);
      if (signal.aborted) return;
      let status;
      try {
        status = await api.getUpload(sourceFileId);
      } catch (error) {
        if (signal.aborted) return;
        if (!isTransient(error)) throw error;
        failedPolls += 1;
        if (failedPolls >= MAX_FAILED_POLLS) {
          // The server may still finish the file; a retry asks it again without uploading twice.
          patch(id, { phase: 'failed', error: LOST_CONTACT, canRetry: true, progressUnavailable: false });
          return;
        }
        patch(id, { progressUnavailable: true });
        continue;
      }
      if (signal.aborted) return;
      failedPolls = 0;
      // For whoever debugs it; a person never sees the text of the server.
      if (status.error !== null) console.warn(`Upload of "${name}" reported a processing error:`, status.error);

      const finished = status.status === 'done' || status.status === 'failed';
      const changed = status.page_count !== pageCount || status.pages_ready !== pagesReady;
      pageCount = status.page_count;
      pagesReady = status.pages_ready;
      const progress = { pageCount, pagesReady, progressUnavailable: false };

      if (status.status === 'failed') {
        patch(id, { ...progress, phase: 'failed', error: PROCESSING_FAILED, canRetry: false });
      } else if (status.status === 'done') {
        const incomplete = status.error !== null || (pageCount !== null && pagesReady < pageCount);
        patch(id, { ...progress, phase: 'done', error: incomplete ? SOME_PAGES_FAILED : null });
      } else {
        patch(id, progress);
      }
      if (changed || finished) onPagesChanged();
      if (finished) return;
    }
  }

  async function upload(id: string, signal: AbortSignal) {
    const entry = entries.get(id);
    if (!entry) return;
    const { mime } = entry;
    const fresh = { pageCount: null, pagesReady: 0, progressUnavailable: false, error: null, canRetry: false };
    try {
      if (entry.dwg && entry.converted === null) {
        patch(id, { ...fresh, phase: 'converting', sent: 0 });
        const pdf = await api.convertDwg(entry.file, signal);
        if (signal.aborted) return;
        entry.converted = new File([pdf], entry.file.name.replace(/\.dwg$/i, '.pdf'), { type: 'application/pdf' });
        // From here on the upload is the one of the PDF: same name, new extension and size.
        patch(id, { name: entry.converted.name, size: entry.converted.size });
      }
      const file = entry.converted ?? entry.file;
      let sourceFileId = entry.sourceFileId;
      if (sourceFileId === null) {
        patch(id, { ...fresh, phase: 'sending', sent: 0 });
        const target = await api.createUpload(projectId, { name: file.name, mime, size: file.size });
        if (signal.aborted) return;
        await api.putFile(
          target,
          file,
          (progress) => {
            if (!signal.aborted) patch(id, { sent: Math.min(progress.loaded, file.size) });
          },
          signal,
        );
        if (signal.aborted) return;
        patch(id, { sent: file.size });
        sourceFileId = target.source_file_id;
        entry.sourceFileId = sourceFileId;
      } else {
        // A retry after the transfer: the same upload goes on, nothing is sent again.
        patch(id, { ...fresh, phase: 'processing', sent: file.size });
      }
      await api.completeUpload(sourceFileId);
      if (signal.aborted) return;
      patch(id, { phase: 'processing' });
      onPagesChanged();
      await poll(id, file.name, sourceFileId, signal);
    } catch (error) {
      if (signal.aborted || isAbort(error)) return;
      // E.g. «upload_incomplete»: this upload cannot be resumed, the next try starts from step 1.
      if (isRejection(error)) entry.sourceFileId = null;
      patch(id, { phase: 'failed', error: errorMessage(error), canRetry: canRetryAfter(error) });
    }
  }

  async function pump() {
    if (running) return;
    running = true;
    try {
      for (;;) {
        const signal = abort.signal;
        const next = items.find((item) => item.phase === 'queued');
        if (!next || signal.aborted) return;
        await upload(next.id, signal);
      }
    } finally {
      running = false;
    }
  }

  return {
    getSnapshot: () => items,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add(added) {
      if (added.length === 0) return;
      const created = added.map((entry): UploadItem => {
        const id = `upload-${nextId}`;
        nextId += 1;
        entries.set(id, { ...entry, sourceFileId: null, converted: null });
        return {
          id,
          name: entry.file.name,
          size: entry.file.size,
          phase: 'queued',
          sent: 0,
          pageCount: null,
          pagesReady: 0,
          progressUnavailable: false,
          error: null,
          canRetry: false,
        };
      });
      emit([...items, ...created]);
      void pump();
    },
    retry(id) {
      const item = items.find((candidate) => candidate.id === id);
      if (!item || item.phase !== 'failed' || !item.canRetry) return;
      patch(id, { phase: 'queued', error: null, canRetry: false });
      void pump();
    },
    dismiss() {
      if (items.length === 0 || isActive(items)) return;
      entries.clear();
      emit([]);
    },
    connect() {
      if (abort.signal.aborted) abort = new AbortController();
      const current = abort;
      return () => current.abort();
    },
  };
}
