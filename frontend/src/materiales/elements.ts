/** Building elements the materials list breaks quantities down by. "otros" holds what is none of the five. */
export const ELEMENTS = ['fundaciones', 'muros', 'losas', 'vigas', 'pilares', 'otros'] as const;
export type ElementKey = (typeof ELEMENTS)[number];

export const ELEMENT_LABEL: Record<ElementKey, string> = {
  fundaciones: 'Fundaciones',
  muros: 'Muros',
  losas: 'Losas',
  vigas: 'Vigas',
  pilares: 'Pilares',
  otros: 'Otros',
};

export const isElement = (value: unknown): value is ElementKey => typeof value === 'string' && (ELEMENTS as readonly string[]).includes(value);

/** Case, accents and spacing do not make a different word: "Hormigón  g25" is "hormigon g25". */
export function fold(text: string): string {
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es-CL');
}

/** Words in a condition's name that say which element it is, in the order they are tried. */
const NAME_WORDS: readonly [RegExp, ElementKey][] = [
  [/\b(fundacion|fundaciones|zapata|zapatas|cimiento|cimientos|poyo|poyos|radier|radieres|sobrecimiento|sobrecimientos)\b/, 'fundaciones'],
  [/\b(muro|muros)\b/, 'muros'],
  [/\b(losa|losas)\b/, 'losas'],
  [/\b(viga|vigas|cadena|cadenas)\b/, 'vigas'],
  [/\b(pilar|pilares|columna|columnas)\b/, 'pilares'],
];

/**
 * The element a condition starts in, read from its name ("Muro de hormigón e=20 cm" is muros). It is only where the
 * condition starts: the person can move it, and a name that says none of the five goes to "otros".
 */
export function elementFromName(name: string): ElementKey {
  const text = fold(name);
  for (const [words, element] of NAME_WORDS) if (words.test(text)) return element;
  return 'otros';
}

/** The element of a condition: the one the person chose, or the one its name says. */
export function elementOf(conditionId: string, name: string, chosen: Readonly<Record<string, ElementKey>>): ElementKey {
  return chosen[conditionId] ?? elementFromName(name);
}
