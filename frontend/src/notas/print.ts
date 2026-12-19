import { linkExists, NOTA_SECTIONS, notasOf, type LinkTargets, type Nota } from './model';

export type NotaImprimible = {
  /** «G1», «T2»: the number of the note inside its section. */
  code: string;
  title: string;
  text: string;
  /** What the note points at, with «(ya no existe)» when the target is gone. `null` when it has no link. */
  reference: string | null;
};

export type NotasImprimibles = { heading: string; items: NotaImprimible[] }[];

/**
 * The notes as a document prints them, section by section, without the empty ones. A note without text is left out
 * (it says nothing), and so is a section left without notes. Pure: the CSV and the PDF of the budget read this.
 * `targets` tells which linked aclaraciones and partidas still exist; without it every link is shown as it is.
 */
export function notasParaImprimir(items: readonly Nota[], targets: LinkTargets | null = null): NotasImprimibles {
  return NOTA_SECTIONS.flatMap((section) => {
    const notes = notasOf(items, section.id).filter((nota) => nota.text.trim() !== '');
    if (notes.length === 0) return [];
    return [
      {
        heading: section.label,
        items: notes.map((nota, index) => ({
          code: `${section.prefix}${index + 1}`,
          title: nota.title.trim() || 'Nota',
          text: nota.text.trim(),
          reference: nota.link ? `${nota.link.label}${linkExists(nota.link, targets) ? '' : ' (ya no existe)'}` : null,
        })),
      },
    ];
  });
}
