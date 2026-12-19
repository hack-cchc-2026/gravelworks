import type { Nota, NotaLink, NotaSection, NotasState } from './model';

/** A note of the person's own, empty, at the end of its section. */
export function addNota(state: NotasState, section: NotaSection, id: string): NotasState {
  const nota: Nota = { id, section, title: '', text: '', link: null, fromTemplate: false };
  return { items: [...state.items, nota] };
}

export function patchNota(state: NotasState, id: string, patch: Partial<Pick<Nota, 'title' | 'text'>> & { link?: NotaLink | null }): NotasState {
  if (!state.items.some((nota) => nota.id === id)) return state;
  return { items: state.items.map((nota) => (nota.id === id ? { ...nota, ...patch } : nota)) };
}

export function removeNota(state: NotasState, id: string): NotasState {
  return { items: state.items.filter((nota) => nota.id !== id) };
}

/** Loads the template after the notes there are, or in place of them. */
export function loadNotas(state: NotasState, template: readonly Nota[], mode: 'append' | 'replace'): NotasState {
  return { items: mode === 'replace' ? [...template] : [...state.items, ...template] };
}
