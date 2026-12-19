/**
 * Optional extra sample projects for the simulation, read from a "local pack" that the
 * dev server serves from a folder OUTSIDE the repo (`npm run dev:mock:local`, see
 * `vite/localPack.ts`). Without that server the pack is simply absent and the mock
 * behaves as always. The drawings are never part of the repo or of a build.
 */
import type { Condition, Page, Project, QuantityTotal, TakeoffResponse } from './types';

export const LOCAL_PACK_URL = '/__local-pack';

export type LocalPackProject = {
  project: Project;
  pages: { page: Page; image_file: string; takeoff: TakeoffResponse }[];
  conditions: Condition[];
  quantities: QuantityTotal[];
};

export type LocalPack = { projects: LocalPackProject[] };

/** Same-origin URL of a page image of the pack; `image_file` may carry an `images/` folder. */
export function localPackImageUrl(imageFile: string): string {
  const name = imageFile.split(/[\\/]/).pop() ?? imageFile;
  return `${LOCAL_PACK_URL}/images/${encodeURIComponent(name)}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Keeps the projects that have the expected shape; `null` if the manifest is not a pack. */
export function parseLocalPack(json: unknown): LocalPack | null {
  if (!isRecord(json) || !Array.isArray(json.projects)) return null;
  const projects = json.projects.filter(
    (entry): entry is LocalPackProject =>
      isRecord(entry) &&
      isRecord(entry.project) &&
      typeof entry.project.id === 'string' &&
      typeof entry.project.name === 'string' &&
      Array.isArray(entry.pages) &&
      entry.pages.every(
        (p) =>
          isRecord(p) &&
          isRecord(p.page) &&
          typeof p.page.id === 'string' &&
          typeof p.image_file === 'string' &&
          isRecord(p.takeoff) &&
          Array.isArray(p.takeoff.shapes) &&
          Array.isArray(p.takeoff.measurements),
      ) &&
      Array.isArray(entry.conditions) &&
      Array.isArray(entry.quantities),
  );
  return projects.length > 0 ? { projects } : null;
}

/**
 * Asks the dev server for the pack. Anything but a valid manifest (404, a server that
 * does not know the route and answers with the app's HTML, network failure) is "no pack".
 */
export async function fetchLocalPack(fetchFn: typeof fetch = fetch): Promise<LocalPack | null> {
  try {
    const response = await fetchFn(`${LOCAL_PACK_URL}/manifest.json`);
    if (response.status !== 200) return null;
    return parseLocalPack(await response.json());
  } catch {
    return null;
  }
}
