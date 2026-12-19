/** The two kinds of notes that go with a budget. */
export type NotaSection = 'generales' | 'tecnicas';

export const NOTA_SECTIONS: readonly { id: NotaSection; label: string; hint: string; prefix: string }[] = [
  { id: 'generales', label: 'Notas generales', hint: 'Validez de la oferta, moneda, pago, plazo y lo que no incluye.', prefix: 'G' },
  { id: 'tecnicas', label: 'Notas técnicas', hint: 'Supuestos de cubicación, especificaciones asumidas, alternativas y lo que queda por aclarar.', prefix: 'T' },
];

export function isNotaSection(value: unknown): value is NotaSection {
  return value === 'generales' || value === 'tecnicas';
}

/** What a note points at: an aclaración of Pendientes or a row of the itemizado. The label is kept in case the target is gone. */
export type NotaLink = { kind: 'aclaracion'; id: string; label: string } | { kind: 'partida'; key: string; label: string };

export type Nota = {
  id: string;
  section: NotaSection;
  title: string;
  text: string;
  link: NotaLink | null;
  /** Loaded from the template (and so counted in the progress), as opposed to written by the person. */
  fromTemplate: boolean;
};

export type NotasState = { items: readonly Nota[] };

export const EMPTY_NOTAS: NotasState = { items: [] };

/** A field left to fill in is written between brackets: «[30] días». */
const PLACEHOLDER = /\[[^\]]*\]/;

/** A note is complete when it has text and no field between brackets is left to fill in. */
export function isComplete(nota: Pick<Nota, 'text'>): boolean {
  const text = nota.text.trim();
  return text !== '' && !PLACEHOLDER.test(text);
}

export type NotasProgress = {
  /** Complete notes out of the ones that came from the template. */
  complete: number;
  total: number;
  /** Notes the person wrote, outside of the count. */
  own: number;
};

export function notasProgress(items: readonly Nota[]): NotasProgress {
  const template = items.filter((nota) => nota.fromTemplate);
  return { complete: template.filter(isComplete).length, total: template.length, own: items.length - template.length };
}

/** What a link points at today: the aclaraciones registered and the rows of the itemizado. */
export type LinkTargets = {
  aclaraciones: ReadonlySet<string>;
  partidas: ReadonlySet<string>;
};

/** Whether the target of a link still exists. Without targets to compare with, a link is taken as valid. */
export function linkExists(link: NotaLink, targets: LinkTargets | null): boolean {
  if (targets === null) return true;
  return link.kind === 'aclaracion' ? targets.aclaraciones.has(link.id) : targets.partidas.has(link.key);
}

/** The notes of one section, in the order they were loaded or written. */
export function notasOf(items: readonly Nota[], section: NotaSection): Nota[] {
  return items.filter((nota) => nota.section === section);
}
