import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retryUrl, useImage } from './useImage';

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

const last = () => FakeImage.created[FakeImage.created.length - 1];
const succeed = () => act(() => last().onload?.());
const fail = () => act(() => last().onerror?.());

beforeEach(() => {
  FakeImage.created = [];
  vi.stubGlobal('Image', FakeImage);
});

afterEach(() => {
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

  it('retries twice before giving up', () => {
    const { result } = renderHook(() => useImage('/api/pages/p1/image'));
    fail();
    expect(result.current.state.status).toBe('loading');
    expect(last().src).toBe('/api/pages/p1/image?retry=1');
    fail();
    expect(result.current.state.status).toBe('loading');
    expect(last().src).toBe('/api/pages/p1/image?retry=2');
    fail();
    expect(result.current.state.status).toBe('error');
    expect(FakeImage.created).toHaveLength(3);
  });

  it('recovers when a retry loads', () => {
    const { result } = renderHook(() => useImage('/api/pages/p1/image'));
    fail();
    succeed();
    expect(result.current.state.status).toBe('ready');
  });

  it('starts over, with new URLs, when the person asks to retry', () => {
    const { result } = renderHook(() => useImage('/api/pages/p1/image'));
    fail();
    fail();
    fail();
    act(() => result.current.retry());
    expect(result.current.state.status).toBe('loading');
    expect(FakeImage.created).toHaveLength(4);
    expect(last().src).toBe('/api/pages/p1/image?retry=3');
    succeed();
    expect(result.current.state.status).toBe('ready');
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
