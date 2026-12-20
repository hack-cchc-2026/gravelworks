import { normalize } from '../search/search';

/**
 * Projects made to test the app, not to bid. The API has no flag for them, so the name decides (INI-108):
 * - the words «qa», «test», «tests», «prueba» or «pruebas», alone, in any case and with or without accents;
 * - HTML in the name (`<b>…</b>`), which only a test of escaping writes;
 * - the projects the contract test creates: «Contrato 2026-12-20T…» and «Contrato cubicación 2026-…».
 * A real project that matches can be renamed; a test project that does not match still shows.
 */
const TEST_WORD = /(^|[^\p{L}\p{N}])(qa|tests?|pruebas?)(?=$|[^\p{L}\p{N}])/u;
const HTML_TAG = /<\/?[a-z][^>]*>/i;
const CONTRACT_TEST = /^contrato( cubicacion)? \d{4}-\d{2}-\d{2}t/;

export function isTestProjectName(name: string): boolean {
  const text = normalize(name.trim());
  return TEST_WORD.test(text) || HTML_TAG.test(name) || CONTRACT_TEST.test(text);
}

/** The projects that are not tests, in the same order. */
export function realProjects<T extends { name: string }>(projects: readonly T[]): T[] {
  return projects.filter((project) => !isTestProjectName(project.name));
}
