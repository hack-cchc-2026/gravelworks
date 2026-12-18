import { useCallback, useEffect, useState } from 'react';

/** Wait before each retry, in ms. A failure that needs a retry rarely clears in the same instant. */
export const RETRY_DELAYS_MS = [500, 1500] as const;
/** After the first failure the image is requested this many more times before giving up. */
export const MAX_IMAGE_RETRIES = RETRY_DELAYS_MS.length;

export type ImageState =
  | { status: 'loading' }
  | { status: 'ready'; image: HTMLImageElement }
  | { status: 'error' };

const LOADING: ImageState = { status: 'loading' };

/** Adds `retry=n` so the browser does not reuse a failed response. Data and blob URLs stay as they are. */
export function retryUrl(url: string, attempt: number): string {
  if (attempt <= 0 || /^(data|blob):/i.test(url)) return url;
  const hashAt = url.indexOf('#');
  const base = hashAt === -1 ? url : url.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : url.slice(hashAt);
  return `${base}${base.includes('?') ? '&' : '?'}retry=${attempt}${hash}`;
}

/**
 * Loads an image for the canvas. A failure is retried up to `MAX_IMAGE_RETRIES` times,
 * each after its delay; after that the state is `error` and `retry()` starts over at once.
 * The image is `ready` once it is decoded, so the first draw of a large sheet does not
 * decode it on the main thread.
 */
export function useImage(url: string): { state: ImageState; retry: () => void } {
  const [round, setRound] = useState(0);
  const [settled, setSettled] = useState<{ key: string; state: ImageState } | null>(null);
  const key = `${round}:${url}`;

  useEffect(() => {
    let cancelled = false;
    let current: HTMLImageElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      if (!current) return;
      current.onload = null;
      current.onerror = null;
    };
    const load = (attempt: number) => {
      release();
      const image = new Image();
      current = image;
      image.decoding = 'async';
      const ready = () => {
        if (!cancelled) setSettled({ key, state: { status: 'ready', image } });
      };
      image.onload = () => {
        if (cancelled) return;
        // Without decode() the image is ready as it is. A rejection is not a failure
        // either: the image did load, and the canvas decodes it when it draws.
        if (typeof image.decode === 'function') image.decode().then(ready, ready);
        else ready();
      };
      image.onerror = () => {
        if (cancelled) return;
        if (attempt < MAX_IMAGE_RETRIES) timer = setTimeout(() => load(attempt + 1), RETRY_DELAYS_MS[attempt]);
        else setSettled({ key, state: { status: 'error' } });
      };
      image.src = retryUrl(url, round * (MAX_IMAGE_RETRIES + 1) + attempt);
    };
    load(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      release();
    };
  }, [key, url, round]);

  const retry = useCallback(() => setRound((value) => value + 1), []);
  // A result of another URL or of an earlier round is stale: it counts as still loading.
  return { state: settled?.key === key ? settled.state : LOADING, retry };
}
