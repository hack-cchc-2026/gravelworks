import { useMemo } from 'react';
import type { Page } from '../../api/types';
import { useConditions } from '../../conditions/queries';
import { usePageShapes } from '../tools/queries';
import { buildCuadro, type Cuadro } from './cuadro';
import { useRoomNames, type UseRoomNames } from './namesStore';
import { roomsOf, slabsOf, type Room } from './recintos';

export type RoomsOfSheet = UseRoomNames & {
  rooms: Room[];
  cuadro: Cuadro;
  /** The shapes of the sheet are still loading. */
  loading: boolean;
  failed: boolean;
};

const NONE: never[] = [];

/** The rooms of the open sheet with their names, and the table built from them. Same cache as the plan's shapes. */
export function useRooms(page: Page): RoomsOfSheet {
  const shapes = usePageShapes(page.id);
  const conditions = useConditions(page.project_id);
  const { names, rename, setMany } = useRoomNames(page.id);
  const shapeList = shapes.data ?? NONE;
  const conditionList = conditions.data ?? NONE;
  const rooms = useMemo(() => roomsOf(shapeList, conditionList, page, names), [shapeList, conditionList, page, names]);
  const slabs = useMemo(() => slabsOf(shapeList, conditionList, page), [shapeList, conditionList, page]);
  const cuadro = useMemo(() => buildCuadro(rooms, slabs, shapeList, conditionList, page), [rooms, slabs, shapeList, conditionList, page]);
  return { names, rename, setMany, rooms, cuadro, loading: shapes.isPending || conditions.isPending, failed: shapes.isError || conditions.isError };
}
