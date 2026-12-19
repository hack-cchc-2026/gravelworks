import { paths } from '../../app/paths';
import { useItemizado } from '../../itemizado/useItemizado';
import { MISSING_TEXT, type MaterialListLine } from '../../materiales/materialLines';
import { buildMateriales, type Materiales } from '../../materiales/rows';
import { useMateriales } from '../../materiales/store';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, LOADING, plural, say } from './shared';

export type MaterialesData = { projectId: string; materiales: Materiales; loaded: boolean };

const lineName = (line: MaterialListLine) => `${line.material} (${line.unit})`;

export function buildMaterialesView({ projectId, materiales, loaded }: MaterialesData): ViewAgentContext {
  const { lines, partidas, incomplete } = materiales;
  const here = link('Ir a Materiales', paths.materiales(projectId));
  return {
    id: 'materiales',
    name: 'Materiales',
    projectId,
    questions: [
      {
        id: 'sin-especificar',
        label: '¿Qué materiales faltan especificar?',
        match: [['faltan', 'especificar'], ['sin', 'especificar'], ['falta', 'especificacion'], ['sin', 'especificacion'], ['materiales', 'especificar'], ['marca']],
        answer: () => {
          if (!loaded) return LOADING;
          if (lines.length === 0) return say('Todavía no hay materiales declarados en las partidas.', here);
          const open = lines.filter((line) => !line.specified);
          if (open.length === 0) return say(`Los ${lines.length} materiales de la lista tienen su especificación.`);
          return say(`**${plural(open.length, 'material falta', 'materiales faltan')} especificar** de ${lines.length}:\n\n${bullets(open.map((line) => `${lineName(line)}, usado en ${line.partidas.join(', ')}`))}`, here);
        },
      },
      {
        id: 'no-suman',
        label: '¿Qué materiales no suman todavía y por qué?',
        match: [['no', 'suman'], ['por', 'que', 'no'], ['incompletos'], ['falta', 'rendimiento'], ['falta', 'base']],
        answer: () => {
          if (!loaded) return LOADING;
          const reasons = partidas.flatMap((partida) =>
            partida.uses.flatMap((use) => {
              const why = use.missing !== null ? MISSING_TEXT[use.missing] : use.pending;
              return why === null ? [] : [`${partida.name}, ${use.item.name.trim() || 'material sin nombre'}: ${why}`];
            }),
          );
          if (reasons.length === 0) return say(incomplete === 0 ? 'Todos los materiales declarados suman: tienen nombre, rendimiento y una base medida.' : 'No encontré materiales pendientes.');
          return say(`**${plural(reasons.length, 'material no suma', 'materiales no suman')}** todavía:\n\n${bullets(reasons)}`, here);
        },
      },
      {
        id: 'cuantos',
        label: '¿Cuántos materiales hay en la lista?',
        match: [['cuantos', 'materiales'], ['cuantas', 'partidas'], ['resumen', 'materiales'], ['lista', 'materiales']],
        answer: () => {
          if (!loaded) return LOADING;
          if (lines.length === 0) return say('La lista de materiales está vacía: ninguna partida declara materiales todavía.', here);
          const measured = lines.filter((line) => line.total !== null).length;
          return say(
            `La lista tiene **${plural(lines.length, 'material', 'materiales')}** repartidos en ${plural(partidas.length, 'partida', 'partidas')}. ${measured} de ${lines.length} tienen cantidad total; el resto espera una medición.`,
            here,
          );
        },
      },
    ],
  };
}

export function useMaterialesView(projectId: string): ViewAgentContext {
  const itemizado = useItemizado(projectId);
  const saved = useMateriales(projectId);
  const materiales = buildMateriales({ rows: itemizado.rows, items: saved.items, losses: saved.losses, elements: saved.elements });
  return buildMaterialesView({ projectId, materiales, loaded: itemizado.isReady });
}
