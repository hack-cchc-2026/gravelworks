import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Circle, Group, Image as KonvaImage, Line, Path, Text } from 'react-konva';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import type { Page, Point, Shape } from '../api/types';
import { planToFitted } from '../editor/coords';
import { planSize } from '../editor/planSize';
import { useImage } from '../editor/useImage';
import { usePlanPointer, usePlanView } from '../editor/viewContext';
import { polygonRings, ringsToPathData, withAlpha } from '../editor/tools/geometry';
import { between, groupAttrs, IDENTITY, sheetSize, toLayerPoint } from './align';
import { useAlignStore } from './alignStore';
import { DISCIPLINE_COLOR } from './disciplines';
import { baseOfSheet, layersOf, placementOf, type SheetLayer } from './resolve';
import { useCruces, useSheetLayers } from './useCapasView';

/** The layers that go over the shown sheet: every sheet of its group (its base included) but itself. */
export function useOverlays(projectId: string, pageId: string) {
  const { sheets, capas, loaded } = useSheetLayers(projectId);
  return useMemo(() => {
    const current = sheets.get(pageId);
    const baseId = current ? baseOfSheet(current) : null;
    const base = baseId ? sheets.get(baseId) : undefined;
    if (!current || !base) return { sheets, capas, loaded, current, base: undefined, members: [] as SheetLayer[], toBase: () => IDENTITY };
    const toBase = (sheet: SheetLayer) => (sheet.discipline === 'arquitectura' ? IDENTITY : (placementOf(sheet, sheets)?.transform ?? IDENTITY));
    const members = [base, ...layersOf(base.page.id, sheets)].filter((sheet) => sheet.page.id !== pageId);
    return { sheets, capas, loaded, current, base, members, toBase };
  }, [sheets, capas, loaded, pageId]);
}

/** Konva: the layers over the sheet, and the marks of the cruce and of the alignment. A child of the plan viewer. */
export function LayersLayer({ page }: { page: Page }) {
  const { fit, zoom } = usePlanView();
  const { current, base, members, toBase, capas } = useOverlays(page.project_id, page.id);
  const align = useAlignStore();
  const shown = sheetSize(page);
  const aligning = align.pageId !== null && base?.page.id === page.id;
  const target = aligning ? members.find((sheet) => sheet.page.id === align.pageId) : undefined;

  const cruces = useCruces(page.project_id, current?.discipline === 'arquitectura');
  const marks = (cruces.data?.hallazgos ?? []).map((hallazgo, index) => ({ hallazgo, n: index + 1 })).filter(({ hallazgo }) => hallazgo.ubicacion.hojaId === page.id);

  usePlanPointer(
    {
      onClick: (point) => {
        if (!target || !shown) return;
        const layerSize = sheetSize(target.page);
        if (!layerSize) return;
        const step = align.points.length;
        const clicked = step % 2 === 0 ? toLayerPoint(point, between(toBase(target), toBase(current as SheetLayer)), shown, layerSize) : point;
        const next = [...align.points, clicked];
        if (next.length < 4) return align.add(clicked);
        capas.patchSheet(target.page.id, { refs: [{ layer: next[0], base: next[1] }, { layer: next[2], base: next[3] }] });
        align.cancel();
      },
    },
    target !== undefined,
  );

  if (!current || !shown) return null;
  return (
    <Group listening={false}>
      {members
        .filter((sheet) => sheet.visible)
        .map((sheet) => (
          <LayerNode key={sheet.page.id} sheet={sheet} transform={between(toBase(sheet), toBase(current))} shown={shown} />
        ))}
      {aligning &&
        align.points.map((point, i) => {
          const p = planToFitted(point, fit);
          return <Mark key={i} x={p.x} y={p.y} text={String(Math.floor(i / 2) + 1)} color={i % 2 === 0 ? (target ? DISCIPLINE_COLOR[target.discipline] : '#000') : DISCIPLINE_COLOR.arquitectura} zoom={zoom} />;
        })}
      {marks.map(({ hallazgo, n }) => {
        const p = planToFitted(hallazgo.ubicacion, fit);
        return <Mark key={hallazgo.id} x={p.x} y={p.y} text={String(n)} color={hallazgo.gravedad === 'alta' ? '#C92A2A' : hallazgo.gravedad === 'media' ? '#E67700' : '#1971C2'} zoom={zoom} ring />;
      })}
    </Group>
  );
}

/** A circle with a number, of fixed size on screen. */
function Mark({ x, y, text, color, zoom, ring = false }: { x: number; y: number; text: string; color: string; zoom: number; ring?: boolean }) {
  const k = 1 / (zoom > 0 ? zoom : 1);
  return (
    <Group x={x} y={y} scaleX={k} scaleY={k}>
      <Circle radius={11} fill={ring ? withAlpha(color, 0.15) : '#ffffff'} stroke={color} strokeWidth={2.5} />
      <Text x={-11} y={-6.5} width={22} align="center" text={text} fontSize={12} fontStyle="bold" fontFamily="Arial, Helvetica, sans-serif" fill={color} />
    </Group>
  );
}

function LayerNode({ sheet, transform, shown }: { sheet: SheetLayer; transform: ReturnType<typeof between>; shown: { width: number; height: number } }) {
  const api = useApi();
  const { fit, zoom } = usePlanView();
  const { state } = useImage(api.pageImageUrl(sheet.page));
  const takeoff = useQuery({ queryKey: queryKeys.takeoff(sheet.page.id), queryFn: () => api.getTakeoff(sheet.page.id) });
  const size = state.status === 'ready' ? (sheetSize(sheet.page) ?? planSize(sheet.page, state.image)) : null;
  if (state.status !== 'ready' || !size) return null;
  const attrs = groupAttrs(transform, fit, shown);
  const color = DISCIPLINE_COLOR[sheet.discipline];
  const unit = 1 / (zoom * attrs.scale);
  return (
    <Group x={attrs.x} y={attrs.y} scaleX={attrs.scale} scaleY={attrs.scale} rotation={attrs.rotation} opacity={sheet.opacity}>
      <KonvaImage image={state.image} width={size.width} height={size.height} globalCompositeOperation="multiply" perfectDrawEnabled={false} />
      {(takeoff.data?.shapes ?? []).map((shape) => (
        <LayerShape key={shape.id} shape={shape} size={size} color={color} unit={unit} />
      ))}
    </Group>
  );
}

function LayerShape({ shape, size, color, unit }: { shape: Shape; size: { width: number; height: number }; color: string; unit: number }) {
  const rect = { offset: { x: 0, y: 0 }, width: size.width, height: size.height };
  const px = (p: Point) => planToFitted(p, rect);
  if (shape.type === 'countItem') {
    const [p] = shape.points;
    if (!p) return null;
    const c = px(p);
    return <Circle x={c.x} y={c.y} radius={5 * unit} fill={color} stroke="#ffffff" strokeWidth={unit} perfectDrawEnabled={false} />;
  }
  if (shape.type === 'polygon') {
    return <Path data={ringsToPathData(polygonRings(shape, rect))} fill={withAlpha(color, 0.18)} fillRule="evenodd" stroke={color} strokeWidth={2} strokeScaleEnabled={false} perfectDrawEnabled={false} />;
  }
  return <Line points={shape.points.flatMap((p) => [px(p).x, px(p).y])} stroke={color} strokeWidth={2.5} strokeScaleEnabled={false} lineCap="round" lineJoin="round" perfectDrawEnabled={false} />;
}
