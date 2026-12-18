import { describe, expect, it } from 'vitest';
import { viewOf } from '../app/currentView';
import { helpFor } from './content';

const titles = (sections: { title: string }[]) => sections.map((section) => section.title);
const textOf = (sections: { title: string; text: string }[], title: string) =>
  sections.find((section) => section.title === title)?.text;

describe('helpFor', () => {
  it('has three or four short sections on every screen', () => {
    for (const view of ['projects', 'project', 'itemizado', 'editor', 'other'] as const) {
      const sections = helpFor(view, { hasScale: true, activeKind: null });
      expect(sections.length).toBeGreaterThanOrEqual(3);
      expect(sections.length).toBeLessThanOrEqual(4);
    }
  });

  it('changes with the screen', () => {
    expect(titles(helpFor('projects'))).toEqual(['Proyectos', 'Nuevo proyecto', 'Buscar']);
    expect(titles(helpFor('project'))).toEqual(['Hojas', 'Subir planos', 'Escala', 'Exportar']);
    expect(titles(helpFor('editor', { hasScale: true, activeKind: null }))).toEqual(['Partidas', 'Medir', 'Escala', 'Deshacer']);
  });

  it('in the editor, a sheet without scale puts the scale first and says there are no measures', () => {
    const sections = helpFor('editor', { hasScale: false, activeKind: null });
    expect(titles(sections)[0]).toBe('Escala');
    expect(textOf(sections, 'Escala')).toMatch(/^Sin escala no hay medidas/);
    expect(textOf(sections, 'Escala')).toContain('cota conocida');
    expect(textOf(helpFor('editor', { hasScale: true, activeKind: null }), 'Escala')).toMatch(/^La escala de la hoja/);
  });

  it('in the editor, «Medir» follows the active condition and its kind', () => {
    const measure = (activeKind: 'linear' | 'area' | 'count' | null) =>
      textOf(helpFor('editor', { hasScale: true, activeKind }), 'Medir');
    expect(measure(null)).toBe('Elige una partida y haz clic en el plano. Doble clic o Esc termina.');
    expect(measure('linear')).toMatch(/lineal/);
    expect(measure('area')).toMatch(/de área/);
    expect(measure('count')).toMatch(/de conteo/);
  });
});

describe('viewOf', () => {
  it('reads the screen and its ids from the path', () => {
    expect(viewOf('/projects')).toEqual({ name: 'projects' });
    expect(viewOf('/projects/p1')).toEqual({ name: 'project', projectId: 'p1' });
    expect(viewOf('/projects/p1/itemizado')).toEqual({ name: 'itemizado', projectId: 'p1' });
    expect(viewOf('/projects/p1/pages/s1')).toEqual({ name: 'editor', projectId: 'p1', pageId: 's1' });
    expect(viewOf('/nada')).toEqual({ name: 'other' });
  });
});
