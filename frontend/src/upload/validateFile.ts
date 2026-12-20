import { ACCEPTED_UPLOAD_MIMES, MAX_UPLOAD_BYTES } from '../api/types';

export type AcceptedMime = (typeof ACCEPTED_UPLOAD_MIMES)[number] | 'application/zip';

/** What the check needs from a `File`; lets tests simulate sizes without allocating memory. */
export type FileLike = { name: string; type: string; size: number };

export type FileRejection = 'unsupported_type' | 'empty' | 'too_large';

export type FileCheck =
  | {
      ok: true;
      /** MIME to declare to the API. For a DWG it is the MIME of the PDF it becomes. */
      mime: AcceptedMime;
      /** Only present (true) for an AutoCAD DWG: it must be converted to PDF before the upload. */
      dwg?: true;
      zip?: true;
    }
  | { ok: false; reason: FileRejection; message: string };

/** Value of the `accept` attribute of the file picker. */
export const UPLOAD_ACCEPT = '.pdf,.jpg,.jpeg,.png,.dwg,.zip,application/pdf,image/jpeg,image/png,application/zip';

/** Types that browsers and systems report for a DWG; most give none at all. */
const DWG_MIMES = new Set([
  'image/vnd.dwg',
  'image/x-dwg',
  'application/acad',
  'application/x-acad',
  'application/autocad_dwg',
  'application/dwg',
  'application/x-dwg',
  'drawing/dwg',
]);

const MIME_BY_EXTENSION: Record<string, AcceptedMime> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

/** Same wording as the server errors in `api/errors.ts`, so both checks read alike. */
const MESSAGES: Record<FileRejection, string> = {
  unsupported_type: 'Ese tipo de archivo no se admite. Sube un PDF, JPG, PNG, DWG o ZIP.',
  empty: 'El archivo está vacío.',
  too_large: 'El archivo supera los 200 MB.',
};

function extensionOf(file: FileLike): string {
  return /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase() ?? '';
}

function isDwg(file: FileLike): boolean {
  if (extensionOf(file) !== 'dwg') return false;
  const declared = file.type.trim().toLowerCase();
  return declared === '' || declared === 'application/octet-stream' || DWG_MIMES.has(declared);
}

function mimeOf(file: FileLike): AcceptedMime | null {
  const declared = file.type.trim().toLowerCase();
  const normalized = declared === 'image/jpg' ? 'image/jpeg' : declared;
  if ((ACCEPTED_UPLOAD_MIMES as readonly string[]).includes(normalized)) return normalized as AcceptedMime;
  // Some systems give no type (or a generic one) for a known extension: then the extension decides.
  if (declared !== '' && declared !== 'application/octet-stream') return null;
  return MIME_BY_EXTENSION[extensionOf(file)] ?? null;
}

/** Client-side check before asking the API for an upload URL. The server checks again. */
export function validateFile(file: FileLike): FileCheck {
  const reject = (reason: FileRejection): FileCheck => ({ ok: false, reason, message: MESSAGES[reason] });
  const zip = extensionOf(file) === 'zip' && ['', 'application/zip', 'application/x-zip-compressed', 'application/octet-stream'].includes(file.type.trim().toLowerCase());
  const dwg = isDwg(file);
  const mime = zip ? 'application/zip' : dwg ? 'application/pdf' : mimeOf(file);
  if (!mime) return reject('unsupported_type');
  if (file.size === 0) return reject('empty');
  if (file.size > MAX_UPLOAD_BYTES) return reject('too_large');
  return zip ? { ok: true, mime, zip: true } : dwg ? { ok: true, mime, dwg: true } : { ok: true, mime };
}
