import type { QuantityTotal } from './types';

/**
 * Files for the simulated exports. The simulation has no server, so the "URL" is a `data:` URL
 * that the browser can download as is.
 *   - CSV: a real file, built from the same totals as `listQuantities`.
 *   - Excel and PDF: plain text with the same name. They are not valid workbooks or PDFs; they only
 *     let the buttons of `dev:mock` work. The real files come from the backend.
 */

const csvCell = (value: string | number | null): string => {
  if (value === null) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function quantitiesCsv(totals: QuantityTotal[]): string {
  const header = ['condition', 'kind', 'quantity', 'total', 'measured_pages', 'unmeasured_pages'];
  const rows = totals.map((t) => [t.name, t.kind, t.qkey, t.total, t.measured_pages, t.unmeasured_pages]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function textDataUrl(mime: string, text: string): string {
  return `data:${mime};charset=utf-8,${encodeURIComponent(text)}`;
}
