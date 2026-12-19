import type { ConditionKind } from '../api/types';
import type { StageId } from '../project/stages';

/** What is open in the editor, as far as the example prompts care. */
export type SuggestionContext = {
  /** `false` only when the sheet is known to have no scale; while it loads, `true`. */
  scaled: boolean;
  /** The condition armed for measuring, if any. */
  condition: { name: string; kind: ConditionKind } | null;
};

const SCALE_HOW = '¿Cómo fijo la escala de esta hoja?';
const SCALE_FIND = 'Busca la escala en el cajetín de esta hoja';

function totalOf({ name, kind }: { name: string; kind: ConditionKind }): string {
  return kind === 'count' ? `¿Cuántas unidades de «${name}» hay en total?` : `¿Cuánto mide en total «${name}»?`;
}

function measureOf({ name, kind }: { name: string; kind: ConditionKind }): string {
  if (kind === 'count') return `Cuenta «${name}» en esta hoja`;
  if (kind === 'area') return `Mide el área de «${name}» en esta hoja`;
  return `Mide «${name}» en esta hoja`;
}

/**
 * Three example prompts for an empty conversation, from what is on screen:
 * a sheet without scale asks for the scale first; an armed condition gets its
 * own questions; otherwise, something about the whole sheet.
 */
export function assistantSuggestions({ scaled, condition }: SuggestionContext): string[] {
  if (!scaled) {
    return [SCALE_HOW, SCALE_FIND, condition ? totalOf(condition) : '¿Qué partidas tiene este proyecto?'];
  }
  if (condition) {
    return [totalOf(condition), measureOf(condition), `Revisa lo medido de «${condition.name}» en esta hoja`];
  }
  return ['Resume lo medido en esta hoja', '¿Qué partidas faltan por medir en esta hoja?', 'Crea las partidas que ves en esta hoja'];
}

/** Three prompts for each stage of the project (Medir, Presupuestar, Licitar), for the assistant of that stage. */
const STAGE_SUGGESTIONS: Record<StageId, readonly string[]> = {
  medir: ['Mide los muros de esta planta', 'Cuenta las puertas y ventanas', 'Calcula el área de las losas'],
  presupuestar: ['Arma el presupuesto con los APU de referencia', '¿Qué partidas no tienen precio?', 'Desglosa el hormigón por grado'],
  licitar: ['¿Qué cotizaciones faltan?', 'Resume las aclaraciones del mandante', '¿Qué entregables vencen esta semana?'],
};

export function stageSuggestions(stage: StageId): readonly string[] {
  return STAGE_SUGGESTIONS[stage];
}
