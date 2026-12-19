import { fichaUrl, type PublicProject } from './model';

/**
 * Example works for the demo. Each tender was read from the Mercado Público API on 2026-12-19
 * (name, buyer, state, dates, amounts and supplier are what the API returned, with the capitals tidied) and links to its public page.
 * Quinta Monroy (2003-2004) is not a Mercado Público tender: its source is the architects' project page,
 * and its stage and progress are the ones the project reached, written by hand.
 */
const READ_ON = '2026-12-19';

export const SEED: readonly PublicProject[] = [
  {
    id: 'seed-2591-230-LP26',
    name: 'Conexión sanitaria conjunto habitacional Sol Tarapacá I',
    organismo: 'Ilustre Municipalidad de Pozo Almonte',
    region: 'Región de Tarapacá',
    code: '2591-230-LP26',
    url: fichaUrl('2591-230-LP26'),
    tenderStage: 'licitacion',
    fetchedAt: READ_ON,
    closesAt: '2027-01-20',
    currency: 'CLP',
    estimatedAmount: 330000000,
  },
  {
    id: 'seed-2403-97-LP26',
    name: 'Construcción multicancha sede inclusiva Peñalolén',
    organismo: 'I Municipalidad de Peñalolén',
    region: 'Región Metropolitana de Santiago',
    code: '2403-97-LP26',
    url: fichaUrl('2403-97-LP26'),
    tenderStage: 'licitacion',
    fetchedAt: READ_ON,
    closesAt: '2027-01-06',
    currency: 'CLP',
    estimatedAmount: 157554303,
  },
  {
    id: 'seed-2405-109-LP26',
    name: 'Construcción sede social y entorno JJ.VV. Huantajaya I, Iquique',
    organismo: 'I Municipalidad de Iquique',
    region: 'Región de Tarapacá',
    code: '2405-109-LP26',
    url: fichaUrl('2405-109-LP26'),
    tenderStage: 'adjudicado',
    fetchedAt: READ_ON,
    closesAt: '2026-08-17',
    awardedAt: '2026-10-13',
    currency: 'CLP',
    estimatedAmount: 175449993,
    awardedAmount: 143574187,
    supplier: 'Zuva SPA',
  },
  {
    id: 'seed-2709-4-LP26',
    name: 'Construcción sede social Centro de Madres Sor Teresa, Ovalle',
    organismo: 'Municipalidad de Ovalle',
    region: 'Región de Coquimbo',
    code: '2709-4-LP26',
    url: fichaUrl('2709-4-LP26'),
    tenderStage: 'adjudicado',
    fetchedAt: READ_ON,
    closesAt: '2026-04-02',
    awardedAt: '2026-06-11',
    currency: 'CLP',
    estimatedAmount: 117125867,
    awardedAmount: 98027345,
    supplier: 'Marcos Alberto Tapia Cortés',
  },
  {
    id: 'seed-2591-177-LE25',
    name: 'Familiar integral 6 viviendas, Pozo Almonte',
    organismo: 'Ilustre Municipalidad de Pozo Almonte',
    region: 'Región de Tarapacá',
    code: '2591-177-LE25',
    url: fichaUrl('2591-177-LE25'),
    tenderStage: 'adjudicado',
    fetchedAt: READ_ON,
    closesAt: '2025-12-09',
    awardedAt: '2025-12-12',
    currency: 'CLP',
    estimatedAmount: 26100000,
    awardedAmount: 21865775,
    supplier: 'Construcciones Arias SPA',
  },
  {
    id: 'seed-quinta-monroy',
    name: 'Quinta Monroy, Iquique',
    region: 'Región de Tarapacá',
    url: 'https://www.archdaily.com/10775/quinta-monroy-elemental',
    manualStage: 'terminado',
    progress: 100,
    updatedAt: READ_ON,
  },
];

/** The example works only exist against the in-memory API: a real session starts with an empty list. */
export function seedFor(isMock: boolean): readonly PublicProject[] {
  return isMock ? SEED : [];
}
