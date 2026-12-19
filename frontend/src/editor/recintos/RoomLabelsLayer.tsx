import { memo, useMemo } from 'react';
import { Group, Path, Rect, Text } from 'react-konva';
import type { Page } from '../../api/types';
import { planToFitted } from '../coords';
import { ringsToPathData, screenPx } from '../tools/geometry';
import { LABEL_FONT_PX, LABEL_LINE_PX, LABEL_PADDING_PX } from '../tools/measureLabels';
import { tokenColor } from '../tokenColor';
import { usePlanView } from '../viewContext';
import { labelPriority, layoutRoomLabels, type PlacedRoomLabel } from './labels';
import { useRooms } from './useRooms';
import { useRoomsUi } from './uiStore';

const LABEL_BACKGROUND = 'rgba(255, 255, 255, 0.82)';
const LABEL_TEXT = '#111827';
const LABEL_FONT = 'Arial, Helvetica, sans-serif';
/** Stroke of the outline of the highlighted room, in screen pixels. */
const HIGHLIGHT_WIDTH_PX = 4;

/**
 * Over the plan: the label of every room (name, sides and area) when «Rótulos» is on, and the
 * outline of the room the table points at. Not interactive. Sizes are fixed on screen, so the
 * layout is redone at each zoom (labels.ts) and a label that no longer fits is left out.
 */
export function RoomLabelsLayer({ page }: { page: Page }) {
  const { fit, zoom } = usePlanView();
  const labelsOn = useRoomsUi((state) => state.labelsOn);
  const highlightId = useRoomsUi((state) => state.highlightId);
  const { rooms } = useRooms(page);
  const accent = useMemo(() => tokenColor('--color-accent', '#f59f00'), []);

  const placed = useMemo(
    () => (labelsOn ? layoutRoomLabels(labelPriority(rooms, highlightId), fit, zoom) : []),
    [labelsOn, rooms, highlightId, fit, zoom],
  );
  const highlighted = rooms.find((room) => room.id === highlightId);

  return (
    <Group listening={false}>
      {highlighted && (
        <Path
          data={ringsToPathData(highlighted.rings.map((ring) => ring.map((point) => planToFitted(point, fit))))}
          fillRule="evenodd"
          stroke={accent}
          strokeWidth={screenPx(HIGHLIGHT_WIDTH_PX, zoom)}
          lineJoin="round"
          perfectDrawEnabled={false}
        />
      )}
      {placed.map((label) => (
        <RoomLabelNode key={label.id} label={label} zoom={zoom} color={rooms.find((room) => room.id === label.id)?.color} emphasis={label.id === highlightId} accent={accent} />
      ))}
    </Group>
  );
}

type NodeProps = { label: PlacedRoomLabel; zoom: number; color: string | undefined; emphasis: boolean; accent: string };

const RoomLabelNode = memo(function RoomLabelNode({ label, zoom, color, emphasis, accent }: NodeProps) {
  const scale = screenPx(1, zoom);
  const { width, height, lines, named } = label;
  return (
    <Group x={label.x} y={label.y} scaleX={scale} scaleY={scale} listening={false}>
      <Rect
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        fill={LABEL_BACKGROUND}
        stroke={emphasis ? accent : color}
        strokeWidth={emphasis ? 2 : 1}
        cornerRadius={3}
      />
      {lines.map((line, index) => (
        <Text
          key={`${index}:${line}`}
          x={-width / 2}
          y={-height / 2 + LABEL_PADDING_PX - 2 + index * LABEL_LINE_PX}
          width={width}
          height={LABEL_LINE_PX}
          text={line}
          wrap="none"
          align="center"
          verticalAlign="middle"
          fontSize={LABEL_FONT_PX}
          fontStyle={named && index === 0 ? 'bold' : 'normal'}
          fontFamily={LABEL_FONT}
          fill={LABEL_TEXT}
        />
      ))}
    </Group>
  );
});
