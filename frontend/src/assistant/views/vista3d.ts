import type { Page } from '../../api/types';
import { paths } from '../../app/paths';
import type { Lift, PendingReason } from '../../vista3d/geometry';
import { useVista3D } from '../../vista3d/useVista3D';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type Vista3DData = { projectId: string; page: Page | null; sheets: number; lift: Lift | null; loaded: boolean };

const REASON: Record<PendingReason, string> = {
  missing_size: 'la hoja no tiene tamaño',
  missing_scale: 'la hoja no tiene escala',
  invalid_scale: 'la escala de la hoja no es válida',
  invalid_dpi: 'la hoja no tiene resolución (dpi)',
  missing_height: 'falta el alto de la partida: se dibuja plana',
  missing_thickness: 'falta el espesor de la partida: se dibuja plana',
  invalid_geometry: 'la forma dibujada no es válida',
};

const SHEET_LEVEL: readonly PendingReason[] = ['missing_size', 'missing_scale', 'invalid_scale', 'invalid_dpi'];

export function buildVista3DView({ projectId, page, sheets, lift, loaded }: Vista3DData): ViewAgentContext {
  const none = say('Todavía no hay hojas listas para ver en 3D.', link('Ir a las hojas', paths.project(projectId)));
  const fix = page ? [link(`Abrir ${page.name} para corregir`, paths.page(projectId, page.id))] : [];
  return {
    id: 'vista3d',
    name: '3D',
    projectId,
    questions: [
      {
        id: 'no-levantan',
        label: '¿Qué partidas no se pueden levantar y por qué?',
        match: [['no', 'levantar'], ['no', 'se', 'ven'], ['por', 'que', 'plana'], ['partidas', 'planas'], ['no', 'aparece'], ['faltan', '3d']],
        answer: () => {
          if (sheets === 0) return none;
          if (!loaded || !lift) return LOADING;
          if (lift.pending.length === 0) return say(`Todas las partidas de ${page?.name ?? 'la hoja'} se levantaron sin faltantes.`);
          const sheetLevel = lift.pending.find((item) => SHEET_LEVEL.includes(item.reason));
          if (sheetLevel) return say(`**${page?.name ?? 'La hoja'} no se puede levantar**: ${REASON[sheetLevel.reason]}.`, ...fix);
          return say(
            `**${plural(lift.pending.length, 'partida no se levantó completa', 'partidas no se levantaron completas')}** en ${page?.name ?? 'la hoja'}:\n\n${bullets(lift.pending.map((item) => `${item.name}: ${REASON[item.reason]} (${plural(item.shapes, 'forma', 'formas')})`))}`,
            ...fix,
          );
        },
      },
      {
        id: 'piezas',
        label: '¿Cuántas piezas tiene el modelo de esta hoja?',
        match: [['cuantas', 'piezas'], ['piezas', 'modelo'], ['cuantos', 'muros'], ['que', 'tiene', 'modelo']],
        answer: () => {
          if (sheets === 0) return none;
          if (!loaded || !lift) return LOADING;
          const count = (kind: 'wall' | 'slab' | 'box') => lift.solids.filter((solid) => solid.kind === kind).length;
          return say(`El modelo de ${page?.name ?? 'la hoja'} tiene **${plural(lift.solids.length, 'pieza', 'piezas')}**: ${plural(count('wall'), 'tramo de muro', 'tramos de muro')}, ${plural(count('slab'), 'losa', 'losas')} y ${plural(count('box'), 'objeto', 'objetos')} (puertas, ventanas y conteos).`);
        },
      },
      {
        id: 'hoja',
        label: '¿Qué hoja estoy viendo?',
        match: [['que', 'hoja'], ['hoja', 'viendo'], ['cuantas', 'hojas'], ['otras', 'hojas']],
        answer: () => (sheets === 0 ? none : say(`Estás viendo **${page?.name ?? 'la primera hoja'}**, de ${plural(sheets, 'hoja lista', 'hojas listas')}. Cambia de hoja con el selector de esta vista.`)),
      },
    ],
  };
}

export function useVista3DView(projectId: string): ViewAgentContext {
  const data = useVista3D(projectId);
  return buildVista3DView({ projectId, page: data.page, sheets: data.pages.length, lift: data.lift, loaded: !data.isLoading && data.error === null });
}
