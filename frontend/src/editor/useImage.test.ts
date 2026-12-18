import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_DELAYS_MS, retryUrl, useImage } from './useImage';

/** jsdom never loads images: this stand-in lets the test decide when each one loads or fails. */
class FakeImage {
  static created: FakeImage[] = [];
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  decoding = '';
  src = '';
  constructor() {
    FakeImage.created.push(this);
  }
}

/** An image whose decoding the test settles by hand. */
class DecodingImage extends FakeImage {
  static settle: { resolve: () => void; reject: (reason: Error) => void } | null = null;
  decode = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        DecodingImage.settle = { resolve, reject };
      }),
  );
}

const last = () => FakeImage.created[FakeImage.created.length - 1];
const succeed = () => act(() => last().onload?.());
const fail = () => act(() => last().onerror?.());
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** Fails the current attempt and waits for the next one to start. */
const failAndWait = (retry: number) => {
  fail();
  wait(RETRY_DELAYS_MS[retry]);
};

beforeEach(() => {
  vi.useFakeTimers();
  FakeImage.created = [];
  DecodingImage.settle = null;
  vi.stubGlobal('Image', FakeImage);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('retryUrl', () => {
  it('leaves the first attempt untouched', () => {
    expect(retryUrl('/api/pages/p1/image', 0)).toBe('/api/pages/p1/image');
  });

  it('adds the retry number so a cached failure is not reused', () => {
    expect(retryUrl('/api/pages/p1/image', 1)).toBe('/api/pages/p1/image?retry=1');
    expect(retryUrl('/api/pages/p1/image?v=3', 2)).toBe('/api/pages/p1/image?v=3&retry=2');
  });

  it('never alters a data or blob URL', () => {
    expect(retryUrl('data:image/svg+xml;charset=utf-8,%3Csvg%3E', 2)).toBe('data:image/svg+xml;charset=utf-8,%3Csvg%3E');
    expect(retryUrl('blob:http://localhost/abc', 1)).toBe('blob:http://localhost/abc');
  });
});

describe('useImage', () => {
  it('starts loading and becomes ready with the image', () => {
    const { result } = renderHook(() => useImage('/api/pages/p1/image'));
    expect(result.current.state.status).toBe('loading');
    expect(last().src).toBe('/api/pages/p1/image');

    succeed();
    expect(result.current.state).toEqual({ status: 'ready', image: last() });
  });

  it('retries twice, after 500 ms and after 1500 ms, before giving up', () => {
    expect(RETRY_DELAYS_MS).toEqual([500, 1500]);
    const { result } = renderHook(() => useImage('/api/pages/p1/image'));

    fail();
    wait(499);
    expect(FakeImage.created).toHaveLength(1);
    expect(result.current.state.status).toBe('loading');
    wait(1);
    expect(FakeImage.created).toHaveLength(2);
    expect(last().src).toBe('/api/pages/p1/image?retry=1');

    fail();
    wait(1499);
    expect(FakeImage.created).toHaveLength(2);
    expect(result.current.state.status).toBe('loading');
    wait(1);
    expect(FakeImage.created).toHaveLength(3);
    expect(last().src).toBe('/api/pages/p1/image?retry=2');

    // The third failure is final: no more waiting.
    fail();
    expect(result.current.state.status).toBe('error');
    wait(60_000);
    expect(FakeImage.created).toHaveLength(3);
  });

  it('recovers when a retry loads', () => {
    const { result } = renderHook(() => useImage('/api/pages/p1/image'));
    failAndWait(0);
    succeed();
    expect(result.current.state.status).toBe('ready');
  });

  it('starts over at once, with new URLs, when the person asks to retry', () => {
    const { result } = renderHook(() => useImage('/api/pages/p1/image'));
    failAndWait(0);
    failAndWait(1);
    fail();
    act(() => result.current.retry());
    expect(result.current.state.status).toBe('loading');
    expect(FakeImage.created).toHaveLength(4);
    expect(last().src).toBe('/api/pages/p1/image?retry=3');
    succeed();
    expect(result.current.state.status).toBe('ready');
  });

  it('does not retry after unmounting, nor for a URL that was replaced, during the wait', () => {
    const { rerender, unmount } = renderHook(({ url }) => useImage(url), { initialProps: { url: '/a' } });
    fail();
    rerender({ url: '/b' });
    expect(FakeImage.created).toHaveLength(2);
    wait(60_000);
    expect(FakeImage.created).toHaveLength(2);
    expect(last().src).toBe('/b');

    fail();
    unmount();
    wait(60_000);
    expect(FakeImage.created).toHaveLength(2);
  });

  it('waits for the image to be decoded before it is ready', async () => {
    vi.stubGlobal('Image', DecodingImage);
    const { result } = renderHook(() => useImage('/api/pages/p1/image'));
    succeed();
    expect((last() as DecodingImage).decode).toHaveBeenCalledTimes(1);
    expect(result.current.state.status).toBe('loading');

    await act(async () => DecodingImage.settle?.resolve());
    expect(result.current.state).toEqual({ status: 'ready', image: last() });
  });

  it('is ready all the same if the browser refuses to decode ahead of time', async () => {
    vi.stubGlobal('Image', DecodingImage);
    const { result } = renderHook(() => useImage('/api/pages/p1/image'));
    succeed();
    await act(async () => DecodingImage.settle?.reject(new Error('EncodingError')));
    expect(result.current.state).toEqual({ status: 'ready', image: last() });
  });

  it('ignores a decoding that ends after the URL changed', async () => {
    vi.stubGlobal('Image', DecodingImage);
    const { result, rerender } = renderHook(({ url }) => useImage(url), { initialProps: { url: '/a' } });
    succeed();
    const stale = DecodingImage.settle;
    rerender({ url: '/b' });
    await act(async () => stale?.resolve());
    expect(result.current.state.status).toBe('loading');
    expect(last().src).toBe('/b');
  });

  it('loads again when the URL changes and ignores the image of the old one', () => {
    const { result, rerender } = renderHook(({ url }) => useImage(url), { initialProps: { url: '/a' } });
    const first = last();
    rerender({ url: '/b' });
    expect(result.current.state.status).toBe('loading');
    expect(last().src).toBe('/b');
    expect(first.onload).toBeNull();

    succeed();
    expect(result.current.state).toEqual({ status: 'ready', image: last() });
  });

  it('stops listening when it unmounts', () => {
    const { unmount } = renderHook(() => useImage('/a'));
    const image = last();
    unmount();
    expect(image.onload).toBeNull();
    expect(image.onerror).toBeNull();
  });
});
