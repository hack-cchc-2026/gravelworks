import './project-logo.css';

/** Words that do not name a project: they are left out of its initials. */
const SKIP = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'en', 'a', 'al']);

/** The two letters of a project: the first of its first two words that name it. «Edificio Las Araucarias» is EA. */
export function projectInitials(name: string): string {
  // «Ejemplo: Casa El Roble (permiso de edificación)» is named by «Casa El Roble».
  const main = name.split('(')[0];
  const named = main.includes(':') ? main.slice(main.lastIndexOf(':') + 1) : main;
  const words = (named.trim() === '' ? name : named)
    .split(/[\s\-–—·,.()«»"]+/)
    .filter((word) => word !== '' && !SKIP.has(word.toLowerCase()));
  const letters = words.slice(0, 2).map((word) => Array.from(word)[0] ?? '');
  return letters.join('').toLocaleUpperCase('es') || '·';
}

/** Six tones; a project keeps the same one wherever it shows, from its id. */
const TONES = 6;
export function projectTone(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (hash % TONES) + 1;
}

/**
 * The logo of a project, made when it is created: its initials on a tile of its own color. It is decoration
 * (the name is always beside it): screen readers skip it, and its letters are drawn by CSS so they never join the
 * text of the row.
 */
export function ProjectLogo({ id, name, size = 'md' }: { id: string; name: string; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`gw-project-logo gw-project-logo--${size} gw-project-logo--t${projectTone(id)}`} data-initials={projectInitials(name)} aria-hidden="true" />
  );
}
