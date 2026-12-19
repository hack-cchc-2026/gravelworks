import { paths } from '../../app/paths';
import { ESTIMATE_SOURCE } from '../../estructura/estimates';
import { buildingStoreys, DEFAULT_FLOOR_HEIGHT, measuredTotals, type Measured } from '../../estructura/measured';
import { predesign, type Predesign } from '../../estructura/predesign';
import { useStructure, type StructureState } from '../../estructura/store';
import { useItemizado } from '../../itemizado/useItemizado';
import { ELEMENT_LABEL } from '../../materiales/elements';
import { useMateriales } from '../../materiales/store';
import { useLevels } from '../../vista3d/building/store';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type EstructuraData = {
  projectId: string;
  state: StructureState;
  measured: Measured;
  /** Levels the 3D building has, or `null` without them. */
  buildingLevels: number | null;
  /** Floor height computed from the levels of the 3D building, or `null`. */
  buildingFloorHeight: number | null;
  /** Lines the pre-design already took to Materiales. */
  taken: number;
  loaded: boolean;
};

const number = (value: number, decimals = 1) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: decimals }).format(value);

/** What the screen resolves from the state and the measures, so the answers use the numbers the person sees. */
function resolve({ state, measured, buildingLevels, buildingFloorHeight }: EstructuraData): { result: Predesign; slabArea: number; wallLength: number; levels: number } {
  const levels = state.levels ?? buildingLevels ?? 1;
  const slabArea = state.slabArea ?? measured.slabArea ?? 0;
  const wallLength = state.wallLength ?? measured.wallLength ?? 0;
  const result = predesign({ ...state, levels, floorHeight: state.floorHeight ?? buildingFloorHeight ?? DEFAULT_FLOOR_HEIGHT, slabArea, wallLength }, state.assumptions);
  return { result, slabArea, wallLength, levels };
}

export function buildEstructuraView(data: EstructuraData): ViewAgentContext {
  const { projectId, state, measured, buildingLevels, taken, loaded } = data;
  const here = link('Ir a Estructura', paths.estructura(projectId));
  const toMateriales = link('Ir a Materiales', paths.materiales(projectId));
  return {
    id: 'estructura',
    name: 'Estructura',
    projectId,
    questions: [
      {
        id: 'cantidades',
        label: '¿Cuánto hormigón y acero estima el predimensionado?',
        match: [['cuanto', 'hormigon'], ['cuanto', 'acero'], ['hormigon', 'acero'], ['cantidades'], ['estimacion'], ['total']],
        answer: () => {
          if (!loaded) return LOADING;
          const { result } = resolve(data);
          if (result.total.concrete <= 0) return say('Todavía no hay cantidades: faltan los m² de losa y los metros de muro. Escríbelos en Entradas o mide losas y muros en las hojas.', here);
          return say(
            `El predimensionado estima **${number(result.total.concrete)} m³ de hormigón**, ${number(result.total.steel, 0)} kg de acero y ${number(result.total.formwork, 0)} m² de moldaje. Es una estimación con supuestos: no reemplaza el cálculo del ingeniero estructural.`,
            here,
          );
        },
      },
      {
        id: 'elemento-que-pesa',
        label: '¿Qué elemento lleva más hormigón?',
        match: [['elemento', 'mas'], ['que', 'pesa'], ['mas', 'hormigon'], ['fundaciones'], ['losas'], ['pilares']],
        answer: () => {
          if (!loaded) return LOADING;
          const { result } = resolve(data);
          const ranked = result.elements.filter((item) => item.concrete > 0).sort((a, b) => b.concrete - a.concrete);
          if (ranked.length === 0) return say('Todavía no hay hormigón estimado en ningún elemento: faltan los m² de losa y los metros de muro.', here);
          return say(`**${ELEMENT_LABEL[ranked[0].element]}** es el que más hormigón lleva, con ${number(ranked[0].concrete)} m³ de ${number(result.total.concrete)} m³.\n\n${bullets(ranked.map((item) => `${ELEMENT_LABEL[item.element]}: ${number(item.concrete)} m³`))}`, here);
        },
      },
      {
        id: 'de-donde-salen',
        label: '¿De dónde salen los m² de losa y los metros de muro?',
        match: [['de', 'donde'], ['salen', 'metros'], ['medido'], ['medidas'], ['origen']],
        answer: () => {
          if (!loaded) return LOADING;
          const lines = [
            state.slabArea !== null ? `Losa: ${number(state.slabArea)} m², los escribiste tú` : measured.slabArea !== null ? `Losa: ${number(measured.slabArea)} m², medidos en el itemizado` : 'Losa: sin dato, no hay losas medidas ni un valor escrito',
            state.wallLength !== null ? `Muro: ${number(state.wallLength)} m, los escribiste tú` : measured.wallLength !== null ? `Muro: ${number(measured.wallLength)} m, medidos en el itemizado` : 'Muro: sin dato, no hay muros medidos ni un valor escrito',
            state.levels !== null ? `Niveles: ${state.levels}, los escribiste tú` : buildingLevels !== null ? `Niveles: ${buildingLevels}, tomados del edificio en 3D` : 'Niveles: 1 por defecto, escribe cuántos tiene',
          ];
          return say(bullets(lines), here);
        },
      },
      {
        id: 'supuestos-cambiados',
        label: '¿Qué supuestos he cambiado?',
        match: [['supuestos'], ['cambiado'], ['cambie'], ['valores', 'norma']],
        answer: () => {
          const changed = Object.keys(state.assumptions).length;
          if (changed === 0) return say('No has cambiado ningún supuesto: el predimensionado usa los valores por defecto de la norma y de la regla práctica. Los ves, con su origen, en Estructura.', here);
          return say(`Cambiaste **${plural(changed, 'supuesto', 'supuestos')}** respecto de los valores por defecto. Se ven marcados en Estructura, con su origen, y puedes volver al valor original.`, here);
        },
      },
      {
        id: 'en-materiales',
        label: '¿Ya llevé la estimación a Materiales?',
        match: [['llevado', 'materiales'], ['llevar', 'materiales'], ['agregar', 'materiales'], ['en', 'materiales'], ['predimensionado']],
        answer: () => {
          if (taken === 0) return say('Todavía no. Cuando estés conforme con las entradas, usa «Agregar a Materiales» en Estructura: las líneas entran marcadas como Predimensionado y no reemplazan una medida.', here);
          return say(`Sí: ${plural(taken, 'línea del predimensionado está', 'líneas del predimensionado están')} en Materiales, marcadas como Predimensionado. Si cambias las entradas, vuelve a agregarlas para actualizarlas.`, toMateriales);
        },
      },
    ],
  };
}

export function useEstructuraView(projectId: string): ViewAgentContext {
  const itemizado = useItemizado(projectId);
  const materiales = useMateriales(projectId);
  const { state } = useStructure(projectId);
  const building = buildingStoreys(useLevels(projectId).levels);
  return buildEstructuraView({
    projectId,
    state,
    measured: measuredTotals(itemizado.rows, materiales.elements),
    buildingLevels: building.count,
    buildingFloorHeight: building.floorHeight,
    taken: materiales.estimates.filter((estimate) => estimate.source === ESTIMATE_SOURCE).length,
    loaded: !itemizado.isLoading && itemizado.error === null,
  });
}
