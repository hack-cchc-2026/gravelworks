import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listenForBrowserErrors } from './browserErrors';

let stop: () => void;
const send = vi.fn<typeof fetch>();
beforeEach(() => {
  sessionStorage.clear();
  send.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', send);
  stop = listenForBrowserErrors();
});
afterEach(() => { stop(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function rejection(reason: unknown) {
  const event = new Event('unhandledrejection');
  Object.defineProperty(event, 'reason', { value: reason });
  window.dispatchEvent(event);
}
function sent() { return JSON.parse(send.mock.calls.at(-1)![1]!.body as string); }

it('reports the window.onerror event without messages, URLs, function names or credentials', () => {
  const error = new TypeError('private@example.invalid Bearer private-token');
  error.stack = 'TypeError: private@example.invalid\n    at privateName (https://example.invalid/assets/app.js?token=private:12:34)\nprivateName@https://example.invalid/app.js#private:56:78';
  window.dispatchEvent(new ErrorEvent('error', { error, message: error.message, filename: '/private?email=private', lineno: 1, colno: 2 }));
  expect(sent()).toEqual({ kind: 'error', name: 'TypeError', frames: [{ line: 12, column: 34 }, { line: 56, column: 78 }] });
  expect(send).toHaveBeenCalledWith('/api/browser-errors', expect.objectContaining({ method: 'POST', credentials: 'same-origin', keepalive: true, redirect: 'error' }));
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/private|Bearer|example.invalid/);
});

it('reports an unhandled rejected Error and safely handles strings, objects and null', () => {
  const error = new ReferenceError('private');
  error.stack = 'ReferenceError: private\n    at https://example.invalid/app.js:9:10';
  rejection(error);
  expect(sent()).toEqual({ kind: 'unhandledrejection', name: 'ReferenceError', frames: [{ line: 9, column: 10 }] });
  for (const reason of ['private@example.invalid', { token: 'private' }, null]) {
    rejection(reason);
    expect(sent()).toEqual({ kind: 'unhandledrejection', name: 'Error', frames: [] });
  }
});

it('uses numeric event positions when no stack is available, and ignores custom names', () => {
  const error = new Error('private');
  error.name = 'private@example.invalid';
  error.stack = '';
  window.dispatchEvent(new ErrorEvent('error', { error, lineno: 42, colno: 3 }));
  expect(sent()).toEqual({ kind: 'error', name: 'Error', frames: [{ line: 42, column: 3 }] });
});

it('caps stack depth and drops invalid positions', () => {
  const error = new Error();
  error.stack = 'Error\n    at app.js:0:1\n    at app.js:10000001:1' + '\n    at app.js:2:3'.repeat(15);
  rejection(error);
  expect(sent().frames).toEqual(Array(10).fill({ line: 2, column: 3 }));
});

it('caps attempts across both events and reinstalls in the same session', () => {
  for (let i = 0; i < 6; i++) rejection(null);
  stop(); stop = listenForBrowserErrors();
  for (let i = 0; i < 10; i++) window.dispatchEvent(new ErrorEvent('error'));
  expect(send).toHaveBeenCalledTimes(10);
  stop(); stop = listenForBrowserErrors();
  rejection(null);
  expect(send).toHaveBeenCalledTimes(10);
});

it('keeps an in-memory cap when storage is unavailable', () => {
  stop();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error(); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error(); });
  stop = listenForBrowserErrors();
  for (let i = 0; i < 15; i++) rejection(null);
  expect(send).toHaveBeenCalledTimes(10);
});

it('swallows failed sends without retrying or causing unhandled rejections', async () => {
  send.mockRejectedValue(new Error('offline'));
  rejection(null);
  await Promise.resolve();
  await Promise.resolve();
  expect(send).toHaveBeenCalledTimes(1);
  send.mockImplementation(() => { throw new Error('unavailable'); });
  expect(() => rejection(null)).not.toThrow();
});

it('removes both listeners', () => {
  stop();
  rejection(null);
  window.dispatchEvent(new ErrorEvent('error'));
  expect(send).not.toHaveBeenCalled();
});

it('ignores resource load errors without consuming the session budget', () => {
  window.dispatchEvent(new Event('error'));
  expect(send).not.toHaveBeenCalled();
  rejection(null);
  expect(send).toHaveBeenCalledTimes(1);
});
