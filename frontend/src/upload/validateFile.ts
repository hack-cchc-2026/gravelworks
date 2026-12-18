import { ACCEPTED_UPLOAD_MIMES, MAX_UPLOAD_BYTES } from '../api/types';

export type AcceptedMime = (typeof ACCEPTED_UPLOAD_MIMES)[number];

/** What the check needs from a `File`; lets tests simulate sizes without allocating memory. */
export type FileLike = { name: string; type: string; size: number };

export type FileRejection = 'unsupported_type' | 'empty' | 'too_large';

export type FileCheck =
  | { ok: true; /** MIME to declare to the API. */ mime: AcceptedMime }
  | { ok: false; reason: FileRejection; message: string };

/** Value of the `accept` attribute of the file picker. */
export const UPLOAD_ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';

const MIME_BY_EXTENSION: Record<string, AcceptedMime> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

/** Same wording as the server errors in `api/errors.ts`, so both checks read alike. */
const MESSAGES: Record<FileRejection, string> = {
  unsupported_type: 'Ese tipo de archivo no se admite. Sube un PDF, JPG o PNG.',
  empty: 'El archivo está vacío.',
  too_large: 'El archivo supera los 200 MB.',
};

function mimeOf(file: FileLike): AcceptedMime | null {
  const declared = file.type.trim().toLowerCase();
  const normalized = declared === 'image/jpg' ? 'image/jpeg' : declared;
  if ((ACCEPTED_UPLOAD_MIMES as readonly string[]).includes(normalized)) return normalized as AcceptedMime;
  // Some systems give no type (or a generic one) for a known extension: then the extension decides.
  if (declared !== '' && declared !== 'application/octet-stream') return null;
  const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[extension] ?? null;
}

/** Client-side check before asking the API for an upload URL. The server checks again. */
export function validateFile(file: FileLike): FileCheck {
  const reject = (reason: FileRejection): FileCheck => ({ ok: false, reason, message: MESSAGES[reason] });
  const mime = mimeOf(file);
  if (!mime) return reject('unsupported_type');
  if (file.size === 0) return reject('empty');
  if (file.size > MAX_UPLOAD_BYTES) return reject('too_large');
  return { ok: true, mime };
}
