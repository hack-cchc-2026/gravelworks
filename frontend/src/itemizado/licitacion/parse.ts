/** Reading the itemizado of the mandante: text pasted from Excel or the bytes of a CSV, as a grid of cells. */

export type Delimiter = '\t' | ';' | ',';

/** Splits `text` into records, honouring quotes (a quoted cell may hold the delimiter, a line break or `""`). */
function splitRecords(text: string, delimiter: Delimiter): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  let wasQuoted = false;

  const endCell = () => {
    record.push(wasQuoted ? cell : cell.trim());
    cell = '';
    wasQuoted = false;
  };
  const endRecord = () => {
    endCell();
    records.push(record);
    record = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.trim() === '') {
      quoted = true;
      wasQuoted = true;
      cell = '';
    } else if (char === delimiter) {
      endCell();
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      endRecord();
    } else {
      cell += char;
    }
  }
  if (cell !== '' || record.length > 0 || wasQuoted) endRecord();
  return records;
}

/** How many times `delimiter` shows up in each of the first lines, outside quotes. */
function countsPerLine(text: string, delimiter: Delimiter, sample: number): number[] {
  return splitRecords(text, delimiter)
    .slice(0, sample)
    .filter((record) => record.some((cell) => cell !== ''))
    .map((record) => record.length - 1);
}

/** How many of the counts are the most common positive one (0 when no line has the delimiter). */
function consistency(counts: number[]): number {
  const positive = counts.filter((count) => count > 0);
  if (positive.length === 0) return 0;
  const frequency = new Map<number, number>();
  for (const count of positive) frequency.set(count, (frequency.get(count) ?? 0) + 1);
  return Math.max(...frequency.values());
}

/**
 * Tab when the text has one (Excel copies with tabs); otherwise the one of `;` and `,` that splits the first lines
 * into the same number of cells most often. A tie goes to `;`, which is what Excel in Spanish writes.
 */
export function detectDelimiter(text: string): Delimiter {
  if (text.includes('\t')) return '\t';
  const semicolon = consistency(countsPerLine(text, ';', 12));
  const comma = consistency(countsPerLine(text, ',', 12));
  return comma > semicolon ? ',' : ';';
}

/** Cells of the text, with no empty lines and every line as wide as the widest. */
export function parseTable(text: string, delimiter: Delimiter = detectDelimiter(text)): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const records = splitRecords(clean, delimiter).filter((record) => record.some((cell) => cell !== ''));
  const width = Math.max(0, ...records.map((record) => record.length));
  return records.map((record) => [...record, ...Array<string>(width - record.length).fill('')]);
}

/**
 * Text of a CSV file: UTF-8 when it is valid UTF-8, otherwise Windows-1252, which is what Excel in Spanish writes
 * when the person picks "CSV (delimitado por comas)".
 */
export function decodeCsvBytes(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const THOUSANDS_ONLY = /^\d{1,3}(\.\d{3})+$/;
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;

/**
 * A quantity as Excel in Spanish writes it: "1.234,56", "12,5", "1234" or "1.234". A lone dot with other than
 * three digits after it ("12.5") is a decimal point. `null` when the text is not a number of zero or more.
 */
export function parseQuantity(text: string): number | null {
  const clean = text.trim().replace(/\s+/g, '');
  if (clean === '') return null;
  let normal: string;
  if (clean.includes(',')) {
    if (clean.indexOf(',') !== clean.lastIndexOf(',')) return null;
    normal = clean.replace(/\./g, '').replace(',', '.');
  } else if (THOUSANDS_ONLY.test(clean)) {
    normal = clean.replace(/\./g, '');
  } else {
    normal = clean;
  }
  if (!PLAIN_NUMBER.test(normal)) return null;
  const value = Number(normal);
  return Number.isFinite(value) ? value : null;
}
