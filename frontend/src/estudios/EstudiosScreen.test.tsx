import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { setCarteraStore } from '../cartera/store';
import { createLocalStorageCotizacionesStore, setCotizacionesStore } from '../cotizaciones/store';
import { createLocalStorageEntregablesStore, setEntregablesStore } from '../entregables/store';
import { renderApp } from '../test/utils';
import { EJEMPLO_IDS } from './ejemplo';
import { setEstudioStore } from './store';

// These suites read the sample projects, which the app seeds only against the in-memory API.
// CI exports VITE_API_MOCK=1; a local run may not, so the file pins it before any module reads IS_MOCK.
vi.hoisted(() => {
  vi.stubEnv('VITE_API_MOCK', '1');
});

const render = (path: string) => renderApp(path, { mock: { studies: true } });

beforeEach(() => {
  localStorage.clear();
  setCarteraStore(null);
  setEstudioStore(null);
  setCotizacionesStore(createLocalStorageCotizacionesStore());
  setEntregablesStore(createLocalStorageEntregablesStore());
});

afterEach(() => {
  setCotizacionesStore(null);
  setEntregablesStore(null);
  setEstudioStore(null);
});

const list = () => screen.findByRole('list', { name: 'Estudios' }, { timeout: 5000 });
const rowsIn = async () => Array.from((await list()).querySelectorAll<HTMLElement>(':scope > li'));
const rowOf = async (name: RegExp | string) => {
  const item = (await within(await list()).findByRole('link', { name })).closest('li');
  if (!item) throw new Error('no row');
  return item;
};

describe('the sample studies', () => {
  it('are the projects of the simulated app', () => {
    expect(EJEMPLO_IDS.edificio).toBe(MOCK_SEED.buildingProjectId);
    expect(EJEMPLO_IDS.permiso).toBe(MOCK_SEED.permitProjectId);
    expect(EJEMPLO_IDS.licitacion).toBe(MOCK_SEED.tenderProjectId);
  });
});

describe('Estudios view', () => {
  it('is a view of Proyectos', async () => {
    render(paths.estudios());
    await list();
    expect(within(screen.getByRole('navigation', { name: 'Vistas de proyectos' })).getByRole('link', { name: 'Estudios' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows the three examples, marked as examples, ordered by the nearest cierre', async () => {
    render(paths.estudios());
    const rows = await rowsIn();
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent('Casa El Roble');
    expect(rows[1]).toHaveTextContent('Edificio Las Araucarias');
    expect(rows[0]).toHaveTextContent('Permiso de edificación');
    expect(rows[0]).toHaveTextContent('Presentada');
    expect(rows[0]).toHaveTextContent('en 9 días');
    expect(rows[1]).toHaveTextContent('Licitación privada');
    expect(rows[1]).toHaveTextContent('en 15 días');
    for (const index of [0, 1, 2]) expect(within(rows[index]).getByText('Ejemplo')).toBeInTheDocument();
    // The project with nothing chosen is «Sin definir» and, with no date, goes last.
    expect(rows[2]).toHaveTextContent('Escuela Villa Alegre');
    expect(rows[3]).toHaveTextContent('Sede vecinal Pudahuel');
    expect(within(rows[3]).getByText('Sin definir')).toBeInTheDocument();
  });

  it('says «Sin iniciar» instead of 0 %, and measures a permit by its documents', async () => {
    render(paths.estudios());
    const sede = await rowOf('Sede vecinal Pudahuel');
    expect(sede).toHaveTextContent('Sin iniciar');
    expect(sede).not.toHaveTextContent(/\b0 %/);
    expect(await rowOf(/Casa El Roble/)).toHaveTextContent('55 %');
  });

  it('shows the nine areas of each study with their names for a screen reader and for the tooltip', async () => {
    render(paths.estudios());
    const row = await rowOf('Edificio Las Araucarias');
    // The total and the areas come from the progress of the study (resumen/avance.ts): the sample tender has some.
    expect(row).not.toHaveTextContent('Sin iniciar');
    const areas = within(row).getByRole('list', { name: 'Avance por área' });
    const items = within(areas).getAllByRole('listitem');
    expect(items).toHaveLength(9);
    // Their order is explained in the help (?), not in a paragraph of the page.
    expect(screen.queryByText(/Barras por área/)).toBeNull();
    expect(items.map((item) => item.getAttribute('title')?.split(':')[0])).toEqual([
      'Estudios y presupuesto',
      'Oficina técnica',
      'Adquisiciones',
      'Finanzas',
      'Legal',
      'Prevención',
      'Calidad',
      'Terreno',
      'Especialidades',
    ]);
    // An area is a percent, «sin iniciar» or «no aplica», never a 0 %.
    for (const item of items) expect(item.getAttribute('title')).toMatch(/: (\d+ %|sin iniciar|no aplica en estas bases)$/);
    expect(items[4]).toHaveTextContent(/Legal: \d+ %/);
  });

  it('shows the numbers of the whole list', async () => {
    render(paths.estudios());
    await list();
    const figures = screen.getByRole('list', { name: 'Cifras de los estudios' });
    const read = (label: string) => within(figures).getByText(label).previousElementSibling?.textContent;
    // «Sede vecinal» (nothing chosen) and Las Araucarias are being studied; the permit is submitted.
    expect(read('Estudios en curso')).toBe('2');
    expect(read('Cierres en 14 días')).toBe('1');
    expect(read('Permisos en trámite')).toBe('1');
    expect(read('Adjudicadas en el año')).toBe('0');
  });

  it('filters by type and by state, and clears the filters', async () => {
    const user = userEvent.setup();
    render(paths.estudios());
    await list();
    await user.selectOptions(screen.getByLabelText('Tipo'), 'licitacion-publica');
    expect(await rowsIn()).toHaveLength(1);
    await user.selectOptions(screen.getByLabelText('Estado'), 'estudio');
    expect(await screen.findByText('Ningún estudio coincide con los filtros.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await rowsIn()).toHaveLength(4);
  });

  it('opens the summary of the project on click', async () => {
    const user = userEvent.setup();
    render(paths.estudios());
    await user.click(await within(await list()).findByRole('link', { name: /Casa El Roble/ }));
    expect(await screen.findByRole('heading', { name: /^Estudio/ })).toBeInTheDocument();
  });
});

describe('Estudio in the summary', () => {
  it('edits the type, the mandante and the state from the dialog, and the list shows them', async () => {
    const user = userEvent.setup();
    render(paths.resumen(MOCK_SEED.projectId));
    await screen.findByRole('heading', { name: 'Estudio' });
    expect(screen.queryByText('Sin definir')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tipo y estado' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tipo y estado del estudio' });
    await user.selectOptions(within(dialog).getByLabelText('Tipo de estudio'), 'trato-directo');
    await user.type(within(dialog).getByLabelText('Mandante'), 'Constructora Sur');
    await user.selectOptions(within(dialog).getByLabelText('Estado'), 'desistida');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Trato directo')).toBeInTheDocument();
    expect(screen.getByText('Desistida')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`gw:estudio:${MOCK_SEED.projectId}`) ?? '{}')).toMatchObject({ tipo: 'trato-directo', mandante: 'Constructora Sur' });
    expect(JSON.parse(localStorage.getItem('gw:cartera') ?? '{}').projects[MOCK_SEED.projectId].estado).toBe('desistida');
  });

  it('ticks the documents of a permit and the progress follows', async () => {
    const user = userEvent.setup();
    render(paths.resumen(MOCK_SEED.permitProjectId));
    const docs = await screen.findByRole('list', { name: 'Documentos del permiso' });
    expect(screen.getByText(/6 de 11/)).toBeInTheDocument();
    await user.click(within(docs).getByRole('checkbox', { name: /Estudio de mecánica de suelos/ }));
    expect(await screen.findByText(/7 de 11/)).toBeInTheDocument();
    expect(within(docs).getAllByText('Revisar contra la OGUC vigente').length).toBeGreaterThan(0);
  });

  it('lets the permit documents be edited, and goes back to the template', async () => {
    const user = userEvent.setup();
    render(paths.resumen(MOCK_SEED.permitProjectId));
    await screen.findByRole('list', { name: 'Documentos del permiso' });
    await user.click(screen.getByRole('button', { name: 'Tipo y estado' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Agregar documento' }));
    await user.type(within(dialog).getByLabelText('Documento 12'), 'Certificado de ejemplo');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(/6 de 12/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Certificado de ejemplo/ })).toBeInTheDocument();
  });

  it('takes the cierre of a tender from Gestión', async () => {
    const user = userEvent.setup();
    render(paths.resumen(MOCK_SEED.buildingProjectId));
    await screen.findByRole('heading', { name: /^Estudio/ });
    expect(screen.getByText('Licitación privada')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tipo y estado' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Cierre')).toBeDisabled();
    expect(within(dialog).getByText(/Viene de las fechas clave de Gestión/)).toBeInTheDocument();
  });
});
