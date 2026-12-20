import { describe, expect, it } from 'vitest';
import { plainReply } from './format';

describe('plainReply', () => {
  it('removes bold, code and heading marks and keeps the words', () => {
    expect(plainReply('## Estado\nLa revisión **2** tiene `8` calculadas.')).toBe('Estado\nLa revisión 2 tiene 8 calculadas.');
  });

  it('keeps a lone asterisk of a formula and text without marks', () => {
    expect(plainReply('Largo = 2*(40+1680/40) ml')).toBe('Largo = 2*(40+1680/40) ml');
    expect(plainReply('Sin marcas; lectura_1 queda igual.')).toBe('Sin marcas; lectura_1 queda igual.');
  });

  it('does not turn a Markdown link into anything but its text', () => {
    expect(plainReply('Ver [plano](https://example.com)')).toBe('Ver [plano](https://example.com)');
  });
});
