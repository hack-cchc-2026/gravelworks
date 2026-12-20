// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { projectInitials, projectTone } from './ProjectLogo';

describe('project logo', () => {
  it('takes the first letters of the two words that name the project', () => {
    expect(projectInitials('Edificio Las Araucarias')).toBe('EA');
    expect(projectInitials('Sede vecinal Pudahuel')).toBe('SV');
    expect(projectInitials('Ejemplo: Casa El Roble (permiso de edificación)')).toBe('CR');
    expect(projectInitials('obra')).toBe('O');
    expect(projectInitials('')).toBe('·');
  });

  it('keeps one of six tones per project', () => {
    const tone = projectTone('5eed0000-0000-4000-8000-000000000002');
    expect(tone).toBeGreaterThanOrEqual(1);
    expect(tone).toBeLessThanOrEqual(6);
    expect(projectTone('5eed0000-0000-4000-8000-000000000002')).toBe(tone);
  });
});
