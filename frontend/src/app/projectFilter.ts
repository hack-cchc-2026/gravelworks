import type { Project } from '../api/types';
import { normalize } from '../search/search';

/** Every word of the query appears in the name, in any order, without minding accents or case. */
export function filterProjects(projects: readonly Project[], query: string): Project[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const newestFirst = [...projects].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  if (words.length === 0) return newestFirst;
  return newestFirst.filter((project) => {
    const name = normalize(project.name);
    return words.every((word) => name.includes(word));
  });
}
