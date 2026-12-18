import { Grid2x2Plus, Pentagon, Slash } from 'lucide-react';
import type { ConditionKind } from '../api/types';

/** Icon of a kind of condition: a stroke, a polygon or a grid with a plus. Decorative. */
export function KindIcon({ kind }: { kind: ConditionKind }) {
  if (kind === 'area') return <Pentagon aria-hidden="true" />;
  if (kind === 'count') return <Grid2x2Plus aria-hidden="true" />;
  return <Slash aria-hidden="true" />;
}
