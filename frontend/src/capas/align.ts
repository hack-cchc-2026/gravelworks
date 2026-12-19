/**
 * Alignment of a layer (the sheet of another specialty) over the sheet of its base, with the same mechanism as the
 * levels of the building: two reference points, each one on both sheets, fix a similarity (translation, rotation and
 * uniform scale). It works in pixels of each sheet, so it does not need a scale on either of them.
 */
import type { Page, Point } from '../api/types';
import type { FitRect, Size } from '../editor/fit';
import { applySimilarity, IDENTITY, similarityAngle, similarityFromPairs, similarityScale, type Similarity } from '../vista3d/building/similarity';

/** One reference point: the same spot of the drawing on the layer and on its base, both normalized 0..1. */
export type LayerRef = { layer: Point; base: Point };

export const sheetSize = (page: Pick<Page, 'width_px' | 'height_px'>): Size | null =>
  page.width_px && page.height_px && page.width_px > 0 && page.height_px > 0 ? { width: page.width_px, height: page.height_px } : null;

const px = (p: Point, size: Size) => ({ x: p.x * size.width, y: p.y * size.height });

/** `f` after `g`, as maps of the plane. */
export function compose(f: Similarity, g: Similarity): Similarity {
  return { ax: f.ax * g.ax - f.ay * g.ay, ay: f.ax * g.ay + f.ay * g.ax, bx: f.ax * g.bx - f.ay * g.by + f.bx, by: f.ax * g.by + f.ay * g.bx + f.by };
}

export function invert(t: Similarity): Similarity {
  const n = t.ax * t.ax + t.ay * t.ay;
  const ax = t.ax / n;
  const ay = -t.ay / n;
  return { ax, ay, bx: -(ax * t.bx - ay * t.by), by: -(ay * t.bx + ax * t.by) };
}

export type LayerPlacement = {
  /** From pixels of the layer sheet to pixels of its base. */
  transform: Similarity;
  /** `true` with two reference points; otherwise the layer is only fitted into the box of its base. */
  aligned: boolean;
};

/**
 * Where a layer sits over its base: the similarity of its two points, or else the sheet fitted to the box of the base
 * and centred (the same drawing at the same size lands exactly on top). `null` when a sheet has no size.
 */
export function placeLayer(layer: Pick<Page, 'width_px' | 'height_px'>, base: Pick<Page, 'width_px' | 'height_px'>, refs: readonly LayerRef[]): LayerPlacement | null {
  const l = sheetSize(layer);
  const b = sheetSize(base);
  if (!l || !b) return null;
  if (refs.length >= 2) {
    const t = similarityFromPairs(px(refs[0].layer, l), px(refs[1].layer, l), px(refs[0].base, b), px(refs[1].base, b));
    if (t) return { transform: t, aligned: true };
  }
  const s = Math.min(b.width / l.width, b.height / l.height);
  return { transform: { ax: s, ay: 0, bx: (b.width - s * l.width) / 2, by: (b.height - s * l.height) / 2 }, aligned: false };
}

/**
 * From pixels of the sheet `from` to pixels of the sheet being shown, both given as the similarity that takes each to
 * the base (the base itself is `IDENTITY`).
 */
export const between = (fromToBase: Similarity, shownToBase: Similarity): Similarity => compose(invert(shownToBase), fromToBase);

/** Attributes of a Konva group whose children are in pixels of the layer sheet, placed over the fitted shown sheet. */
export function groupAttrs(t: Similarity, fit: FitRect, shown: Size) {
  const f = fit.width / shown.width;
  return { x: f * t.bx, y: f * t.by, scale: f * similarityScale(t), rotation: (similarityAngle(t) * 180) / Math.PI };
}

/** A point of the shown sheet (normalized) as a point of the layer sheet (normalized): where a click lands on the layer. */
export function toLayerPoint(point: Point, t: Similarity, shown: Size, layer: Size): Point {
  const p = applySimilarity(invert(t), px(point, shown));
  return { x: p.x / layer.width, y: p.y / layer.height };
}

/** A point of a layer sheet (px) in meters of its base: used to lift the runs in the 3D view. */
export const baseOf = (t: Similarity, p: { x: number; y: number }) => applySimilarity(t, p);

export { IDENTITY };
