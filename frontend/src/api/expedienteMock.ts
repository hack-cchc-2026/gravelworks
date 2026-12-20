import { ApiError } from './errors';
import {
  type DocumentCategory,
  type ExpedienteApi,
  type PackageArchive,
  type PackageDocument,
  type PreparedArchive,
  TEXT_DOCUMENT,
} from './expediente';

export type MockExpedienteOptions = {
  /** Packages each project starts with, by project id. */
  archives?: Record<string, PackageArchive[]>;
  /** Partidas of the study, by project id. */
  itemCount?: Record<string, number>;
  delayMs?: number;
  uuid?: () => string;
  now?: () => Date;
};

/** A ZIP member as its central directory lists it. Folders are left out. */
export type ZipEntry = { path: string; size: number };

const EOCD = 0x06054b50;
const PLAN_FILE = /\.(pdf|jpe?g|png|dwg)$/i;
const CENTRAL = 0x02014b50;

/**
 * Reads the names and sizes of a ZIP from its central directory, without decompressing anything. Enough for the
 * simulation to list the real members of the package the person chose. Throws on anything that is not a ZIP.
 */
export function readZipEntries(bytes: ArrayBuffer): ZipEntry[] {
  const view = new DataView(bytes);
  let end = -1;
  for (let i = bytes.byteLength - 22; i >= Math.max(0, bytes.byteLength - 22 - 0xffff); i -= 1) {
    if (view.getUint32(i, true) === EOCD) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('not a zip');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n += 1) {
    if (at + 46 > bytes.byteLength || view.getUint32(at, true) !== CENTRAL) throw new Error('broken zip');
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const path = decoder.decode(new Uint8Array(bytes, at + 46, nameLength));
    if (!path.endsWith('/')) entries.push({ path, size });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** A rough copy of the backend's classification by path, so the simulation reads alike. */
export function guessCategory(path: string): DocumentCategory {
  const text = path.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const ext = /\.([^.]+)$/.exec(text)?.[1] ?? '';
  if (/(^|[^a-z])(itemizado|presupuesto)([^a-z]|$)/.test(text) && ['xlsx', 'xls', 'csv'].includes(ext)) return 'itemizado';
  if (text.includes('bases')) return 'bases';
  if (/eett|especificaci/.test(text)) return 'especificaciones';
  if (ext === 'dxf' || ext === 'dwg') return 'referencia';
  if (['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) {
    if (/\barq[-_]|arquitectura/.test(text)) return 'arquitectura';
    if (/\best[-_]|estructura/.test(text)) return 'estructura';
    if (/\b(ele|san)[-_]|instalaciones/.test(text)) return 'instalaciones';
    if (text.includes('planos/')) return 'plano';
  }
  return 'otro';
}

async function bytesOf(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

/**
 * In-memory packages. Like the prototype backend, preparing confirms every member with no question; nothing becomes
 * a sheet here (the simulation does not rasterize), so plans stay without a processed version.
 */
export function createMockExpediente(options: MockExpedienteOptions = {}): ExpedienteApi {
  const archives = new Map<string, PackageArchive[]>(Object.entries(options.archives ?? {}).map(([id, list]) => [id, structuredClone(list)]));
  const items = new Map<string, number>(Object.entries(options.itemCount ?? {}));
  const delayMs = options.delayMs ?? 0;
  let counter = 0;
  const uuid = options.uuid ?? (() => `mock-package-${(counter += 1)}`);
  const now = options.now ?? (() => new Date());
  const wait = <T>(value: () => T | Promise<T>): Promise<T> =>
    new Promise((resolve, reject) => setTimeout(() => Promise.resolve().then(value).then(resolve, reject), delayMs));

  return {
    prepareArchive: (projectId, file) =>
      wait(async () => {
        let entries: ZipEntry[];
        try {
          entries = readZipEntries(await bytesOf(file));
        } catch {
          throw new ApiError(422, 'invalid_study', 'not a zip', {});
        }
        const documents: PackageDocument[] = entries.map((entry) => {
          const category = guessCategory(entry.path);
          return {
            id: uuid(),
            path: entry.path,
            byte_size: entry.size,
            suggested_category: category,
            category,
            decision: 'confirmado',
            reason: null,
            source_file_id: null,
          };
        });
        const archive: PackageArchive = {
          id: uuid(),
          filename: file.name,
          sha256: '',
          byte_size: file.size,
          created_at: now().toISOString(),
          documents,
        };
        archives.set(projectId, [...(archives.get(projectId) ?? []), archive]);
        const itemLists = documents.filter((doc) => doc.category === 'itemizado' && /\.xlsx$/i.test(doc.path));
        const unavailable: PreparedArchive['unavailable'] = documents
          // Plans are not «unavailable» for the backend: they become sources. Here they just stay without a version.
          .filter((doc) => !TEXT_DOCUMENT.test(doc.path) && !PLAN_FILE.test(doc.path) && !itemLists.includes(doc))
          .map((doc) => ({ path: doc.path, kind: 'unsupported_format' }));
        if (itemLists.length > 1) unavailable.push({ path: 'itemizados', kind: 'several_item_lists' });
        return {
          archive_id: archive.id,
          filename: archive.filename,
          file_count: documents.length,
          // The simulation cannot read a workbook: an item list counts as imported with no partidas.
          item_count: itemLists.length === 1 ? (items.get(projectId) ?? 0) : null,
          source_ids: [],
          document_ids: documents.filter((doc) => TEXT_DOCUMENT.test(doc.path)).map((doc) => doc.id),
          unavailable,
        };
      }),
    listArchives: (projectId) => wait(() => structuredClone(archives.get(projectId) ?? [])),
    countItems: (projectId) => wait(() => items.get(projectId) ?? 0),
  };
}
