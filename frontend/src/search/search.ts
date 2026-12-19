import type { Condition, Page, Project } from '../api/types';

export type SearchItem =
  | { type: 'project'; id: string; label: string }
  | { type: 'page'; id: string; label: string; projectId: string; ready: boolean }
  | { type: 'condition'; id: string; label: string; projectId: string; color: string };

export type SearchGroup = { type: SearchItem['type']; label: string; items: SearchItem[] };

export type SearchSources = {
  projects?: readonly Project[];
  /** Sheets and conditions of the open project only. */
  pages?: readonly Page[];
  conditions?: readonly Condition[];
};

export const MAX_PER_GROUP = 5;

/** Lower case and without accents: «Área» and «area» are the same word, and so are «2º» and «2o». */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/º/g, 'o').replace(/ª/g, 'a').toLowerCase();
}

/** Every word of the query appears in the text, in any order. */
function matcher(query: string): ((text: string) => boolean) | null {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return (text) => {
    const target = normalize(text);
    return words.every((word) => target.includes(word));
  };
}

/** Results of the top bar search, by group, at most `MAX_PER_GROUP` each. Empty groups are left out. */
export function search(query: string, sources: SearchSources): SearchGroup[] {
  const matches = matcher(query);
  if (!matches) return [];
  const pick = <T extends { name: string }>(list: readonly T[] | undefined) =>
    (list ?? []).filter((entry) => matches(entry.name)).slice(0, MAX_PER_GROUP);

  const groups: SearchGroup[] = [
    {
      type: 'project',
      label: 'Proyectos',
      items: pick(sources.projects).map((project) => ({ type: 'project', id: project.id, label: project.name })),
    },
    {
      type: 'page',
      label: 'Hojas',
      items: pick(sources.pages).map((page) => ({
        type: 'page',
        id: page.id,
        label: page.name,
        projectId: page.project_id,
        ready: page.status === 'ready',
      })),
    },
    {
      type: 'condition',
      label: 'Partidas',
      items: pick(sources.conditions).map((condition) => ({
        type: 'condition',
        id: condition.id,
        label: condition.name,
        projectId: condition.project_id,
        color: condition.color,
      })),
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}
