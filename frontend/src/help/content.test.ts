import { describe, expect, it } from 'vitest';
import { viewOf } from '../app/currentView';
import { AREA_IDS, AREA_LABEL } from '../estudios/areas';
import { ESTUDIOS, FLUJO, helpFor, MATERIALES, MCP_CONFIG, MCP_HELP, REVISION } from './content';

const titles = (sections: { title: string }[]) => sections.map((section) => section.title);
const textOf = (sections: { title: string; text: string }[], title: string) =>
  sections.find((section) => section.title === title)?.text;

describe('helpFor', () => {
  it('has two to four short sections on every screen', () => {
    for (const view of ['projects', 'project', 'gestion', 'entregables', 'norma', 'itemizado', 'materiales', 'flujo', 'cotizaciones', 'pendientes', '3d', 'editor', 'other'] as const) {
      const sections = helpFor(view, { hasScale: true, activeKind: null });
      expect(sections.length).toBeGreaterThanOrEqual(2);
      expect(sections.length).toBeLessThanOrEqual(4);
    }
  });

  it('changes with the screen', () => {
    expect(titles(helpFor('projects'))).toEqual(['Proyectos', 'Nuevo proyecto', 'Buscar', 'Trabaja desde Revit o AutoCAD con tu agente']);
    expect(titles(helpFor('project'))).toEqual(['Hojas', 'Subir archivos', 'Escala', 'Exportar']);
    expect(titles(helpFor('gestion'))).toEqual(['Gestión', 'Estados', 'Tareas típicas', 'Copiar solicitud']);
    expect(titles(helpFor('entregables'))).toEqual(['Entregables', 'Cargar desde las bases', 'Responsables y fechas', 'Vencidos']);
    expect(titles(helpFor('norma'))).toEqual(['Revisión de norma', 'Los cuatro estados', 'Tipo de edificación', 'Qué datos usa']);
    expect(titles(helpFor('cotizaciones'))).toEqual(['Cotizaciones', 'Tablero', 'Comparativo']);
    expect(titles(helpFor('pendientes'))).toEqual(['Pendientes', 'Consultas', 'Copiar y descargar', 'Aclaraciones']);
    expect(titles(helpFor('3d'))).toEqual(['Vista 3D', 'Sin alto o espesor', 'Mover la vista']);
    expect(titles(helpFor('editor', { hasScale: true, activeKind: null }))).toEqual(['Partidas', 'Medir', 'Escala', 'Vista y deshacer']);
  });

  it('explains what used to sit inline: staying while uploading, and a volume without its dimensions', () => {
    expect(textOf(helpFor('project'), 'Subir archivos')).toContain('hasta que termine la transferencia');
    expect(textOf(helpFor('editor', { hasScale: true, activeKind: null }), 'Partidas')).toContain('El volumen sale de sus dimensiones');
    expect(textOf(helpFor('editor', { hasScale: true, activeKind: 'linear' }), 'Partidas')).toContain('Si no le das dimensiones');
  });

  it('with a partida active, «Partidas» is two short sentences, without «…» or «pronto»', () => {
    const text = textOf(helpFor('editor', { hasScale: true, activeKind: 'linear' }), 'Partidas') ?? '';
    expect(text).toBe('La resaltada es la activa y su total sale al lado. Si no le das dimensiones, su volumen se ve «—».');
    expect(text.match(/\.(\s|$)/g)).toHaveLength(2);
    expect(text).not.toMatch(/…|pronto/i);
  });

  it('in the editor, «Deshacer» also points to the right-click menu', () => {
    expect(textOf(helpFor('editor', { hasScale: true, activeKind: null }), 'Vista y deshacer')).toContain('clic derecho');
  });

  it('in the editor, a sheet without scale puts the scale first and says there are no measures', () => {
    const sections = helpFor('editor', { hasScale: false, activeKind: null });
    expect(titles(sections)[0]).toBe('Escala');
    expect(textOf(sections, 'Escala')).toMatch(/^Sin escala no hay medidas/);
    expect(textOf(sections, 'Escala')).toContain('cota conocida');
    expect(textOf(helpFor('editor', { hasScale: true, activeKind: null }), 'Escala')).toMatch(/^La escala de la hoja/);
  });

  it('in the editor, «Medir» follows the kind of the active condition and says how to arm it', () => {
    const measure = (activeKind: 'linear' | 'area' | 'count' | null) =>
      textOf(helpFor('editor', { hasScale: true, activeKind }), 'Medir') ?? '';
    // Active is not armed: every measurable case says where to arm it.
    for (const kind of [null, 'linear', 'area', 'count'] as const) {
      expect(measure(kind)).toMatch(/^Elige la partida en el panel, o con el botón «Medir» de la barra/);
    }
    expect(measure('linear')).toContain('cada punto del tramo');
    expect(measure('count')).toContain('cada clic suma uno');
    expect(measure('area')).toContain('cierra en el primer punto o con doble clic');
    expect(measure('area')).toContain('«Agregar hueco»');
    expect(measure(null)).toContain('líneas, áreas y conteos');
    for (const kind of [null, 'linear', 'area', 'count'] as const) expect(measure(kind)).not.toMatch(/pronto|…|todavía/);
  });
});

describe('MATERIALES', () => {
  it('has three short sections with no ellipsis', () => {
    expect(titles(MATERIALES)).toEqual(['Materiales', 'Total', 'Sin escala']);
    for (const section of MATERIALES) expect(section.text).not.toMatch(/…|\.\.\./);
  });

  it('is the help of the materials tab', () => {
    expect(helpFor('materiales')).toBe(MATERIALES);
  });

  it('gives the review tab what its sections used to explain in the view', () => {
    expect(helpFor('revision')).toBe(REVISION);
    expect(titles(REVISION)).toEqual(['Inconsistencias', 'Supuestos y preguntas', 'Meta']);
    expect(textOf(REVISION, 'Supuestos y preguntas')).toMatch(/pregunta para el mandante/);
  });
});

describe('MCP_HELP', () => {
  it('is the last section of the projects list, with a configuration that parses and says what to change', () => {
    const sections = helpFor('projects');
    expect(sections[sections.length - 1]).toBe(MCP_HELP);
    expect(MCP_HELP.title).toBe('Trabaja desde Revit o AutoCAD con tu agente');
    const config = JSON.parse(MCP_CONFIG);
    expect(config.mcpServers.gravelworks.command).toBe('node');
    expect(config.mcpServers.gravelworks.args[0]).toMatch(/^RUTA\/integrations\/mcp\/bin\/gravelworks-mcp\.mjs$/);
    expect(config.mcpServers.gravelworks.env.GW_API_URL).toBe('http://127.0.0.1:8000/api');
    expect(MCP_HELP.text).toContain('cambia RUTA');
    expect(MCP_HELP.text + MCP_HELP.title).not.toMatch(/…|\.\.\.|pronto|sin dato/i);
  });

  it('only the projects list carries it', () => {
    for (const view of ['project', 'itemizado', 'editor'] as const) {
      expect(helpFor(view, { hasScale: true, activeKind: null })).not.toContain(MCP_HELP);
    }
  });
});

describe('FLUJO', () => {
  it('has three short sections with no ellipsis, and is the help of the cash flow tab', () => {
    expect(titles(FLUJO)).toEqual(['Flujo de caja', 'Pagos', 'Curva']);
    for (const section of FLUJO) expect(section.text).not.toMatch(/…|\.\.\./);
    expect(helpFor('flujo')).toBe(FLUJO);
  });
});

describe('ESTUDIOS', () => {
  it('is the help of the list of studies and names the nine areas in the order of the bars', () => {
    expect(viewOf('/projects/estudios')).toEqual({ name: 'estudios' });
    expect(helpFor('estudios')).toBe(ESTUDIOS);
    expect(ESTUDIOS.find((section) => section.title === 'Avance por área')?.text).toContain(AREA_IDS.map((area) => AREA_LABEL[area]).join(', '));
  });
});

describe('viewOf', () => {
  it('reads the screen and its ids from the path', () => {
    expect(viewOf('/projects')).toEqual({ name: 'projects' });
    expect(viewOf('/projects/p1')).toEqual({ name: 'project', projectId: 'p1' });
    expect(viewOf('/projects/p1/itemizado')).toEqual({ name: 'itemizado', projectId: 'p1' });
    expect(viewOf('/projects/p1/gestion')).toEqual({ name: 'gestion', projectId: 'p1' });
    expect(viewOf('/projects/p1/entregables')).toEqual({ name: 'entregables', projectId: 'p1' });
    expect(viewOf('/projects/p1/norma')).toEqual({ name: 'norma', projectId: 'p1' });
    expect(viewOf('/projects/p1/revision')).toEqual({ name: 'revision', projectId: 'p1' });
    expect(viewOf('/projects/p1/materiales')).toEqual({ name: 'materiales', projectId: 'p1' });
    expect(viewOf('/projects/p1/flujo')).toEqual({ name: 'flujo', projectId: 'p1' });
    expect(viewOf('/projects/p1/pendientes')).toEqual({ name: 'pendientes', projectId: 'p1' });
    expect(viewOf('/projects/p1/3d')).toEqual({ name: '3d', projectId: 'p1' });
    expect(viewOf('/projects/p1/pages/s1')).toEqual({ name: 'editor', projectId: 'p1', pageId: 's1' });
    expect(viewOf('/nada')).toEqual({ name: 'other' });
  });
});

describe('helpFor, edges', () => {
  const full = (sections: { title: string; text: string }[]) => sections.every((s) => s.title.trim() !== '' && s.text.trim() !== '');

  it('every section of every screen has a title and a text', () => {
    for (const view of ['projects', 'project', 'itemizado', 'other'] as const) expect(full(helpFor(view)), view).toBe(true);
    for (const hasScale of [true, false, null]) {
      for (const activeKind of [null, 'linear', 'area', 'count'] as const) {
        expect(full(helpFor('editor', { hasScale, activeKind })), `${hasScale} ${activeKind}`).toBe(true);
      }
    }
  });

  it('an unknown screen gets the help of the projects list', () => {
    expect(helpFor('other')).toEqual(helpFor('projects'));
  });

  it('the editor without state reads as a sheet that is still loading', () => {
    expect(helpFor('editor')).toEqual(helpFor('editor', { hasScale: null, activeKind: null }));
    expect(textOf(helpFor('editor'), 'Escala')).toMatch(/^La escala se fija con el chip/);
    expect(titles(helpFor('editor'))[0]).toBe('Partidas');
  });

  it('puts the scale first only when the sheet is known to have none', () => {
    expect(titles(helpFor('editor', { hasScale: false, activeKind: 'linear' }))).toEqual(['Escala', 'Partidas', 'Medir', 'Vista y deshacer']);
    expect(titles(helpFor('editor', { hasScale: null, activeKind: 'linear' }))[0]).toBe('Partidas');
    expect(titles(helpFor('editor', { hasScale: true, activeKind: 'linear' }))[0]).toBe('Partidas');
  });

  it('mentions the active partida only when there is one', () => {
    expect(textOf(helpFor('editor', { hasScale: true, activeKind: 'count' }), 'Partidas')).toContain('La resaltada es la activa');
    expect(textOf(helpFor('editor', { hasScale: true, activeKind: null }), 'Partidas')).not.toContain('resaltada');
  });

  it('with no active partida «Medir» says lines, areas and counts', () => {
    expect(textOf(helpFor('editor', { hasScale: true, activeKind: null }), 'Medir')).toContain('Se miden líneas, áreas y conteos');
  });

  it('does not depend on the editor state outside the editor', () => {
    expect(helpFor('project', { hasScale: false, activeKind: 'area' })).toEqual(helpFor('project'));
  });
});
