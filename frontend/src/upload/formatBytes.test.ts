// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { formatBytes } from './formatBytes';

describe('formatBytes', () => {
  it('uses the unit that reads best, with a decimal comma', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(640)).toBe('640 B');
    expect(formatBytes(12 * 1024)).toBe('12 kB');
    expect(formatBytes(27.44 * 1024 * 1024)).toBe('27,4 MB');
    expect(formatBytes(200 * 1024 * 1024)).toBe('200 MB');
  });
});
