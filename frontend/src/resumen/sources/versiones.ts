import { getSupersededStore } from '../../comparar/superseded';
import type { ResumenSource } from './source';

/** Versiones (`gw:versiones:<projectId>`): the sheets that a newer revision replaced. It is in `dev`, so it is read with its own store. */
export const versionesSource: ResumenSource<readonly string[]> = {
  id: 'versiones',
  read: (projectId) => getSupersededStore().get(projectId),
};
