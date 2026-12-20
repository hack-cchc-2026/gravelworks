import type { Page } from '../api';
import type { LiveManifest } from '../api/cubicacion';

/** File name without folders or `.pdf`: the stem the backend gives each page of that PDF. */
const pdfStem = (path: string): string => (path.split('/').filter(Boolean).pop() ?? path).replace(/\.pdf$/i, '');

/** Stems of the supporting PDFs (memorias, fichas) in the manifest. Their pages are not plans to measure. */
export function supportingPdfStems(manifest: LiveManifest | null | undefined): string[] {
  if (!manifest) return [];
  return manifest.documents
    .filter((doc) => doc.role === 'supporting_document' && doc.format?.toLowerCase() === 'pdf')
    .map((doc) => pdfStem(doc.path));
}

/** A page made from a supporting PDF is named `<stem>-page-N`; it is left out of Hojas. */
export function isSupportingPage(page: Page, stems: readonly string[]): boolean {
  return stems.some((stem) => page.name.startsWith(`${stem}-page-`));
}
