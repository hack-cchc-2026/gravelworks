import { MOCK_SEED } from '../../api/mock';
import { metersToInches } from '../../conditions/dimensions';
import { priceKey } from '../../itemizado/prices';
import { pendientesKey } from '../store';
import { aclaracionesKey, type Aclaracion } from './store';

/** The consulta of the sample: an own question about the height of the partitions. */
export const EJEMPLO_CONSULTA = { id: 'propia:ejemplo-tabique', text: '¿Qué altura tienen los tabiques del piso tipo?' } as const;

const { losa, tabique, pilar, artefactos } = MOCK_SEED.buildingConditionIds;

/** Two answers for the sample building: one from another bidder's question, one that answers the own consulta. */
export const EJEMPLO_ACLARACIONES: readonly Aclaracion[] = [
  {
    id: 'acl:ejemplo-9',
    reference: '9',
    date: '2026-12-11',
    text: 'Respuesta a la consulta de otro proponente sobre la losa del piso tipo: el espesor de la losa es de 18 cm en todos los pisos, no 15 cm como figura en la planta.',
    origin: 'otro',
    queryId: null,
    queryLabel: null,
    stillOpen: false,
    links: [{ conditionId: losa, conditionName: 'Losa e=15 cm', cambio: { kind: 'dimension', column: 'height_in', to: metersToInches(0.18) }, applied: null }],
    createdAt: '2026-12-11T12:00:00.000Z',
  },
  {
    id: 'acl:ejemplo-12',
    reference: '12',
    date: '2026-12-16',
    text: 'La altura libre de los tabiques del piso tipo es de 2,50 m.',
    origin: 'propia',
    queryId: EJEMPLO_CONSULTA.id,
    queryLabel: EJEMPLO_CONSULTA.text,
    stillOpen: false,
    links: [{ conditionId: tabique, conditionName: 'Tabique e=10 cm', cambio: { kind: 'dimension', column: 'height_in', to: metersToInches(2.5) }, applied: null }],
    createdAt: '2026-12-16T12:00:00.000Z',
  },
];

/**
 * Invented, round unit prices for the rows that change between the two revisions of the sample plan (and that the sample
 * aclaraciones move), so their effect on the cost can be seen. Each row of a partida prices a different item (the
 * framing of the tabique apart from its boards, the formwork of a pilar apart from its concrete), so nothing is counted
 * twice. The other rows have no price on purpose.
 */
const EJEMPLO_PRECIOS = {
  [priceKey(tabique, 'lineLength.LM')]: 4800,
  [priceKey(tabique, 'surfaceAreaBothSides.SM')]: 9500,
  [priceKey(pilar, 'count.EA')]: 38000,
  [priceKey(pilar, 'volume.M3')]: 210000,
  [priceKey(losa, 'areaBackouts.SM')]: 14500,
  [priceKey(losa, 'volume.M3')]: 145000,
  [priceKey(artefactos, 'count.EA')]: 85000,
};

/**
 * Puts the sample aclaraciones, their consulta and a few prices in the browser for the sample building of the simulated
 * API. Only what is not there yet: whatever the person saved is never overwritten.
 */
export function seedAclaracionesEjemplo(storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  const project = MOCK_SEED.buildingProjectId;
  try {
    if (storage.getItem(aclaracionesKey(project)) === null) {
      storage.setItem(aclaracionesKey(project), JSON.stringify({ items: EJEMPLO_ACLARACIONES }));
      if (storage.getItem(pendientesKey(project)) === null) {
        storage.setItem(pendientesKey(project), JSON.stringify({ edits: {}, resolved: [], custom: [EJEMPLO_CONSULTA] }));
      }
    }
    const pricesKey = `gw:prices:${project}`;
    if (storage.getItem(pricesKey) === null) storage.setItem(pricesKey, JSON.stringify({ prices: EJEMPLO_PRECIOS, currency: 'CLP' }));
  } catch {
    // The browser does not let the page save: the screen simply starts empty.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
