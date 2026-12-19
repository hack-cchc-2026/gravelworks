/**
 * Construction stages of the 3D view ("Etapas de obra"). Pure: no three, no React.
 *
 * Every partida goes to one of four stages, in building order: structure, walls, roof and finish. The stage `s` of the
 * view shows the solids of `s` and of every stage before it. The classification reads only what the partida says
 * about itself (its name and its kind): nothing about the geometry, because every solid of a sheet stands on the same
 * base and a slab cannot be told apart by its elevation.
 *
 * The rules are explicit and ordered; the first one that matches wins:
 *   1. roof      - cubierta, techumbre, techo, tejado, entretecho, cercha.
 *   2. finish    - puertas, ventanas, pavimentos, revestimientos, pisos de terminación, cielos, pinturas, artefactos...
 *   3. walls     - tabiques, albañilería, ladrillo, bloque, volcanita, medianeras and anything "no estructural".
 *   4. structure - hormigón, pilares, vigas, columnas, fundaciones, radier, losas, muros estructurales...
 * Then one adjustment: when the sheet has two or more slabs (partidas with "losa" in the name that are not
 * foundations), the last one in the order of the list is the highest, and it goes to the roof.
 * What matches nothing falls back by kind: a line is a wall, an area is structure, and a count item is a finish.
 */
import type { Condition } from '../api/types';

export type Stage = 'structure' | 'walls' | 'roof' | 'finish';

/** In building order. */
export const STAGES: readonly Stage[] = ['structure', 'walls', 'roof', 'finish'];

export const STAGE_LABEL: Record<Stage, string> = {
  structure: 'Estructura',
  walls: 'Muros',
  roof: 'Techo',
  finish: 'Terminado',
};

/** Where the view starts: everything standing. */
export const LAST_STAGE: Stage = 'finish';

export const stageIndex = (stage: Stage): number => STAGES.indexOf(stage);

type Rule = { stage: Stage; pattern: RegExp };

/** Applied to the name without accents and in lower case. */
const RULES: readonly Rule[] = [
  { stage: 'roof', pattern: /cubierta|techumbre|techo|tejado|entretecho|cercha/ },
  {
    stage: 'finish',
    pattern: /puerta|ventana|\bvanos?\b|pavimento|revestimiento|\bpisos? (?:de|flotante|laminado|vinilic)|cielo|pintura|estuco|ceramic|porcelanato|baldosa|quincaller|cornisa|guardapolvo|artefacto|sanitari|griferia|luminaria|closet|mueble/,
  },
  { stage: 'walls', pattern: /tabique|albanil|ladrillo|bloque|volcanita|drywall|yeso|medianer|no estructural/ },
  { stage: 'structure', pattern: /hormigon|pilar|viga|columna|fundaci|zapata|cimiento|radier|estructural|losa|cadena|enfierradura|armadura|pilote|moldaje/ },
];

/** A slab that is a foundation is never the roof. */
const FOUNDATION = /radier|fundaci|zapata|cimiento/;
const SLAB = /losa/;

const FALLBACK: Record<Condition['kind'], Stage> = { linear: 'walls', area: 'structure', count: 'finish' };

const plain = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

type Classifiable = Pick<Condition, 'id' | 'name' | 'kind' | 'sort_index'>;

/** The stage of one partida by its name and kind, before the adjustment of the highest slab. */
export function stageByRules(condition: Pick<Condition, 'name' | 'kind'>): Stage {
  const name = plain(condition.name);
  return RULES.find((rule) => rule.pattern.test(name))?.stage ?? FALLBACK[condition.kind];
}

/** The stage of every partida, by condition id. */
export function classifyStages(conditions: readonly Classifiable[]): Record<string, Stage> {
  const result: Record<string, Stage> = {};
  for (const condition of conditions) result[condition.id] = stageByRules(condition);

  const slabs = conditions.filter((condition) => {
    const name = plain(condition.name);
    return result[condition.id] === 'structure' && SLAB.test(name) && !FOUNDATION.test(name);
  });
  if (slabs.length >= 2) {
    const highest = slabs.reduce((top, slab) => (slab.sort_index >= top.sort_index ? slab : top));
    result[highest.id] = 'roof';
  }
  return result;
}
