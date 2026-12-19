/**
 * Pure logic of "Grabar recorrido": the camera orbit, the video format and the file name. No three, no React: the
 * scene reads these numbers and the screen shows the counter.
 *
 * World axes follow the scene: plan x is X, plan y (down the sheet) is Z and up is Y.
 */
import { slug } from '../export/filenames';
import { DEFAULT_AZIMUTH, frameBounds, type FramingOptions, type Vec3 } from './framing';
import type { Bounds } from './geometry';

export const RECORD_SECONDS = 15;
export const RECORD_WIDTH = 1920;
export const RECORD_HEIGHT = 1080;
export const RECORD_FPS = 30;
/** Bits per second of the video: enough for a clean 1080p orbit. */
export const RECORD_BITRATE = 8_000_000;
/** Angle above the ground of the camera during the orbit, in degrees. */
export const ORBIT_ELEVATION = 30;

/** Types of video to try, in order. The first one the browser can record wins. */
export const MIME_CANDIDATES = ['video/webm;codecs=vp9', 'video/webm'] as const;

/** The first type of `MIME_CANDIDATES` that `isTypeSupported` accepts; `null` when none. */
export function pickMimeType(isTypeSupported: (type: string) => boolean): string | null {
  return MIME_CANDIDATES.find((type) => isTypeSupported(type)) ?? null;
}

/** Whether this browser can record a canvas (no MediaRecorder in jsdom or old browsers). */
export function canRecordCanvas(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

export function recordingFileName(projectName: string | undefined): string {
  return `recorrido-${slug(projectName ?? '', 'proyecto')}.webm`;
}

export type OrbitPath = {
  target: Vec3;
  /** Horizontal distance from the vertical axis of the target to the camera. */
  radius: number;
  /** Height of the camera over the target. */
  height: number;
  /** Azimuth at the start, in degrees, from +Z toward +X (the one of the isometric view). */
  startAzimuth: number;
};

/**
 * The circle the camera follows around the model. The distance is the one that fits the box from every side, taken
 * once, so the zoom never pulses while the camera turns.
 */
export function orbitPath(box: Bounds, options: Pick<FramingOptions, 'fov' | 'aspect'> & { elevation?: number; margin?: number; startAzimuth?: number }): OrbitPath {
  const { elevation = ORBIT_ELEVATION, margin, startAzimuth = DEFAULT_AZIMUTH } = options;
  let distance = 0;
  let target: Vec3 = [0, 0, 0];
  for (let azimuth = 0; azimuth < 360; azimuth += 15) {
    const framing = frameBounds(box, { fov: options.fov, aspect: options.aspect, azimuth, elevation, margin });
    distance = Math.max(distance, framing.distance);
    target = framing.target;
  }
  const rad = (elevation * Math.PI) / 180;
  return { target, radius: distance * Math.cos(rad), height: distance * Math.sin(rad), startAzimuth };
}

/** Share of the orbit done after `elapsedMs`, from 0 to 1. */
export function orbitProgress(elapsedMs: number, durationMs: number = RECORD_SECONDS * 1000): number {
  if (!(durationMs > 0) || !Number.isFinite(elapsedMs)) return 0;
  return Math.min(1, Math.max(0, elapsedMs / durationMs));
}

/** Camera position after `elapsedMs`: a full turn around the target in the whole duration, starting at the isometric view. */
export function orbitPosition(path: OrbitPath, elapsedMs: number, durationMs: number = RECORD_SECONDS * 1000): Vec3 {
  const azimuth = ((path.startAzimuth + 360 * orbitProgress(elapsedMs, durationMs)) * Math.PI) / 180;
  return [path.target[0] + Math.sin(azimuth) * path.radius, path.target[1] + path.height, path.target[2] + Math.cos(azimuth) * path.radius];
}

/** Whole seconds shown on the counter while recording: 0 at the start, never more than the total. */
export function elapsedSeconds(elapsedMs: number, totalSeconds: number = RECORD_SECONDS): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.min(totalSeconds, Math.floor(elapsedMs / 1000));
}

/** Starts the download of a video in the browser. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // The browser may still be reading the blob when the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
