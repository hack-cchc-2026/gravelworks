import type { Page } from '../api';
import type { LiveManifest, ManifestDocument } from '../api/cubicacion';
import { PLAN_CATEGORIES } from '../api/expediente';
import type { PackagePlan } from '../cubicacion/packagePlan';
import { isArchiveNoise } from '../upload/PackagePanel';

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

/** Whether a manifest document is a DXF drawing read directly as CAD (no rasterized sheet in `pages`). */
export const isDxfDocument = (doc: ManifestDocument): boolean =>
  doc.format?.toLowerCase() === 'dxf' || doc.tool === 'leer_cad';

/** Ready DXF drawings of the live manifest, leaving out macOS archive noise. */
export function readyDxfDocuments(manifest: LiveManifest | null | undefined): ManifestDocument[] {
  if (!manifest) return [];
  return manifest.documents.filter((doc) => !isArchiveNoise(doc.path) && doc.state === 'ready' && isDxfDocument(doc));
}

/** Total ready pages reported by the live manifest across all non-noise documents. */
export function manifestReadyPageCount(manifest: LiveManifest | null | undefined): number {
  if (!manifest) return 0;
  return manifest.documents
    .filter((doc) => !isArchiveNoise(doc.path))
    .reduce((sum, doc) => sum + (doc.pages?.ready ?? 0), 0);
}

/** What Hojas should explain when `pages` has no measurable sheets yet. */
export type SheetsEmptyState =
  | { kind: 'dxf'; dxfs: ManifestDocument[]; count: number }
  | { kind: 'preparing'; count: number }
  | { kind: 'antecedentes' }
  | { kind: 'empty' };

/**
 * Classifies why Hojas has no rasterized sheets (`pages` is empty), so the screen never says «Este proyecto no tiene
 * planos» when the project already has ready DXF drawings or a ZIP package being prepared (#179, #201).
 */
export function sheetsEmptyState(manifest: LiveManifest | null | undefined, plan: PackagePlan | undefined): SheetsEmptyState {
  const readyDxfs = readyDxfDocuments(manifest);
  if (readyDxfs.length > 0) return { kind: 'dxf', dxfs: readyDxfs, count: readyDxfs.length };

  if (manifest && manifest.state !== 'empty') {
    const docs = manifest.documents.filter((doc) => !isArchiveNoise(doc.path));
    const preparing = docs.filter((doc) => doc.state === 'queued' || doc.state === 'preparing');
    if (preparing.length > 0) return { kind: 'preparing', count: preparing.length };
    if (docs.some((doc) => doc.state === 'ready' && (doc.role === 'drawing' || isDxfDocument(doc)))) {
      return { kind: 'antecedentes' };
    }
  }

  if (plan) {
    const packaged = plan.entries.filter((entry) => entry.archive !== null);
    const legacyDxfs = packaged.filter((entry) => (entry.state === 'text' || entry.state === 'ready') && /\.dxf$/i.test(entry.name));
    if (legacyDxfs.length > 0) return { kind: 'dxf', dxfs: [], count: legacyDxfs.length };
    const legacyProcessing = packaged.filter((entry) => entry.state === 'processing').length;
    if (legacyProcessing > 0) return { kind: 'preparing', count: legacyProcessing };
    if (packaged.some((entry) => (entry.state === 'ready' || entry.state === 'no_version') && (entry.category === null || PLAN_CATEGORIES.has(entry.category)))) {
      return { kind: 'antecedentes' };
    }
  }

  return { kind: 'empty' };
}
