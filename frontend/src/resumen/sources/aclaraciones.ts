import { asArray, isRecord, savedSource } from './source';

/** Aclaraciones (`feat/aclaraciones`, key `gw:aclaraciones:<projectId>`): the answers of the mandante and what they change. */
export type AclaracionesData = {
  total: number;
  /** The answer left something undefined, or it changes a partida that was not applied or reviewed yet. */
  open: number;
};

export const aclaracionesSource = savedSource<AclaracionesData>('aclaraciones', 'gw:aclaraciones', (data) => {
  if (!isRecord(data) || !Array.isArray(data.items)) return null;
  const items = data.items.filter(isRecord);
  const open = items.filter((item) => item.stillOpen === true || asArray(item.links).some((link) => isRecord(link) && (link.applied === null || link.applied === undefined))).length;
  return { total: items.length, open };
});
