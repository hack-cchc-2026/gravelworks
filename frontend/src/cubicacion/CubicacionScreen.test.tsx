import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateRevisionInput, Revision } from '../api/cubicacion';
import type { PackageDocument } from '../api/expediente';
import { SEEDED_REVISION_ID } from '../api/cubicacionMock';
import { createMockClient, MOCK_SEED, type MockOptions } from '../api/mock';
import { paths } from '../app/paths';
import { resetEditorLayoutStore } from '../screens/editorLayout';
import { resetConditionsStore } from '../conditions/store';
import { renderApp } from '../test/utils';

const PROJECT = MOCK_SEED.projectId;
const LONG = { timeout: 8000 };

beforeEach(() => {
  localStorage.clear();
});

const status = () => screen.getByTestId('revision-status');
const table = () => screen.findByRole('table', { name: 'Partidas' }, LONG);

function open(path: string, mock: MockOptions = {}) {
  return renderApp(path, { mock: { seed: true, ...mock } });
}

async function openItem(code: string) {
  await act(() => userEvent.setup().click(screen.getByRole('button', { name: `Ver la partida ${code}` })));
  return screen.getByRole('region', { name: new RegExp(`^Partida ${code.replace('.', '\\.')}$`) });
}

describe('Cubicación', () => {
  it('opens the latest revision from the tab of Medir, with a linkable route', async () => {
    const { router } = open(paths.project(PROJECT));
    const tabs = await screen.findByRole('navigation', { name: 'Secciones del proyecto' }, LONG);
    await act(() => userEvent.setup().click(within(tabs).getByRole('link', { name: 'Cubicación' })));
    await table();
    expect(router.state.location.pathname).toBe(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID));
    expect(status()).toHaveTextContent('Completa');
    expect(within(screen.getByRole('list', { name: 'Historial de cubicaciones' })).getByRole('link', { name: /Revisión 1/ })).toHaveAttribute('aria-current', 'page');
  });

  it('shows the empty state when there is no revision', async () => {
    open(paths.cubicacion(PROJECT), { cubicacion: { seed: false } });
    expect(await screen.findByText('Todavía no hay cubicaciones.', {}, LONG)).toBeInTheDocument();
  });

  it('HU-20: the panel of 1.2 shows formula, assumptions, missing information and a citation without a sheet; ARQ-01 opens its sheet', async () => {
    open(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID));
    await table();
    const panel = await openItem('1.2');
    expect(within(panel).getByText('164 ml')).toBeInTheDocument();
    expect(within(panel).getByText('Estimada')).toBeInTheDocument();
    expect(within(panel).getByText('2*(40+1680/40)')).toBeInTheDocument();
    expect(within(panel).getByText(/Si el frente midiera 35 m y el fondo 48 m/)).toBeInTheDocument();
    expect(within(panel).getByText(/Faltan levantamiento de deslindes/)).toBeInTheDocument();
    const evidence = within(panel).getByRole('list', { name: 'Evidencia' });
    expect(within(evidence).getByText(/^ARQ-02 p\. 1, contorno/).tagName).toBe('BLOCKQUOTE');
    expect(within(evidence).queryByRole('link')).not.toBeInTheDocument();

    const other = await openItem('3.4');
    const link = within(other).getByRole('link', { name: /^Abrir hoja: ARQ-01 p\. 1/ });
    expect(link.getAttribute('href')).toMatch(new RegExp(`^/projects/${PROJECT}/pages/[^/?]+\\?partida=`));
  });

  it('shows a pending quantity as «pendiente», never 0', async () => {
    const base = createMockClient({ seed: true });
    const client = {
      ...base,
      cubicacion: {
        ...base.cubicacion,
        getRevision: async (projectId: string, revisionId: string): Promise<Revision> => {
          const revision = await base.cubicacion.getRevision(projectId, revisionId);
          if (revision.status === 'completed') revision.result.items[0] = { ...revision.result.items[0], quantity: null, status: 'pending' };
          return revision;
        },
      },
    };
    renderApp(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID), { client });
    // The first partida, under its chapter row.
    const row = within(await table()).getByRole('button', { name: 'Ver la partida 1.1' }).closest('tr') as HTMLElement;
    expect(within(row).getByText('pendiente')).toBeInTheDocument();
    expect(within(row).getByText('Pendiente')).toBeInTheDocument();
    expect(within(row).queryByText('0')).not.toBeInTheDocument();
  });

  it('HU-19: asks for a revision with every ready source, says what stays out and why; it runs and then completes', async () => {
    const client = createMockClient({ seed: true, cubicacion: { pollsToComplete: 4 } });
    const create = vi.spyOn(client.cubicacion, 'createRevision');
    const { router } = renderApp(paths.cubicacionNueva(PROJECT), { client });
    const user = userEvent.setup();
    const form = await screen.findByRole('form', { name: 'Nueva cubicación' }, LONG);
    expect(await within(form).findByText('La cubicación revisará en conjunto 16 documentos del proyecto.', {}, LONG)).toBeInTheDocument();
    const out = within(form).getByRole('list', { name: 'Fuera de la cubicación' });
    expect(within(out).getAllByRole('listitem')).toHaveLength(2);
    expect(within(out).getByText('ARQ-04_Elevaciones.pdf').closest('li')).toHaveTextContent('Procesando');
    expect(within(out).getByText('oferta-subcontrato.xlsx').closest('li')).toHaveTextContent('Formato no admitido');
    expect(within(form).getByRole('status')).toHaveTextContent('1 documento se está preparando.');

    // No plan to choose: asking without the one in preparation is the person's explicit decision.
    await act(() => user.click(within(form).getByRole('button', { name: 'Pedir cubicación sin el que está en preparación' })));
    await waitFor(() => expect(router.state.location.pathname).not.toBe(paths.cubicacionNueva(PROJECT)), LONG);
    const sent = create.mock.calls[0][1];
    expect(sent.sources).toHaveLength(16);
    expect(sent.document_ids).toBeUndefined();
    expect(await screen.findByText(/El agente está cubicando/, {}, LONG)).toBeInTheDocument();
    expect(status()).toHaveTextContent('En curso');

    await waitFor(() => expect(status()).toHaveTextContent('Completa'), LONG);
    await table();
    const history = screen.getByRole('list', { name: 'Historial de cubicaciones' });
    await waitFor(() => expect(within(history).getAllByText('Completa')).toHaveLength(2), LONG);
  }, 15000);

  it('CUB-01: uses the ready package by itself, sends its text documents and lists every member that stays out', async () => {
    const doc = (id: string, path: string, extra: Partial<PackageDocument> = {}): PackageDocument => ({
      id, path, byte_size: 10, suggested_category: 'otro', category: 'otro', decision: 'confirmado', reason: 'texto del servidor', source_file_id: null, ...extra,
    });
    const archive = (id: string, created_at: string, documents: PackageDocument[]) => ({ id, filename: `${id}.zip`, sha256: id, byte_size: 10, created_at, documents });
    const client = createMockClient({
      seed: true,
      cubicacion: { pollsToComplete: 50 },
      expediente: {
        itemCount: { [PROJECT]: 71 },
        archives: {
          [PROJECT]: [
            archive('viejo', '2026-12-18T10:00:00Z', [doc('old-dxf', 'cad/fundaciones.dxf')]),
            archive('nuevo', '2026-12-19T10:00:00Z', [
              doc('elev', 'planos/ARQ-04_Elevaciones.pdf', { category: 'arquitectura', source_file_id: 'ARQ-04:pdf' }),
              doc('dxf', 'cad/fundaciones.dxf', { category: 'referencia' }),
              doc('item', 'itemizado.xlsx', { category: 'itemizado' }),
              doc('duda', 'anexos/plano-sin-rotulo.pdf', { decision: 'dudoso' }),
              doc('rar', 'anexos/fotos.rar'),
            ]),
          ],
        },
      },
    });
    const create = vi.spyOn(client.cubicacion, 'createRevision');
    renderApp(paths.cubicacionNueva(PROJECT), { client });
    const user = userEvent.setup();
    const form = await screen.findByRole('form', { name: 'Nueva cubicación' }, LONG);
    expect(await within(form).findByText('La cubicación revisará en conjunto 17 documentos del proyecto.', {}, LONG)).toBeInTheDocument();
    expect(within(form).getByText('Itemizado del mandante: 71 partidas.')).toBeInTheDocument();
    expect(within(form).getByRole('list', { name: 'Itemizado' })).toHaveTextContent('Se usa como itemizado del mandante.');

    const out = within(form).getByRole('list', { name: 'Fuera de la cubicación' });
    const row = (name: string, index = 0) => within(out).getAllByText(name)[index].closest('li') as HTMLElement;
    expect(row('ARQ-04_Elevaciones.pdf')).toHaveTextContent('Procesando');
    expect(row('ARQ-04_Elevaciones.pdf')).toHaveTextContent('Arquitectura');
    expect(row('ARQ-04_Elevaciones.pdf')).toHaveTextContent('Rev. B');
    expect(row('plano-sin-rotulo.pdf')).toHaveTextContent('Su clasificación es dudosa y falta revisarla.');
    expect(row('fotos.rar')).toHaveTextContent('El agente aún no puede leer este formato.');
    expect(row('fundaciones.dxf')).toHaveTextContent('Hay una versión más nueva en otro paquete.');
    expect(row('oferta-subcontrato.xlsx')).toHaveTextContent('Formato no admitido');
    expect(within(out).getAllByRole('listitem')).toHaveLength(5);
    expect(form).not.toHaveTextContent('texto del servidor');

    await act(() => user.click(within(form).getByRole('button', { name: 'Pedir cubicación sin el que está en preparación' })));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1), LONG);
    const sent: CreateRevisionInput = create.mock.calls[0][1];
    expect(sent.sources).toHaveLength(16);
    expect(sent.document_ids).toEqual(['dxf']);
  }, 15000);

  it('shows a failed revision with the message of its code, never the text of the server', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    open(paths.cubicacionNueva(PROJECT), { cubicacion: { pollsToComplete: 1, fail: () => ({ code: 'runner_lost', message: 'secret stack' }) } });
    const user = userEvent.setup();
    const form = await screen.findByRole('form', { name: 'Nueva cubicación' }, LONG);
    await act(() => user.click(within(form).getByRole('button', { name: 'Pedir cubicación sin el que está en preparación' })));

    await waitFor(() => expect(status()).toHaveTextContent('Fallida'), LONG);
    expect(screen.getByRole('alert')).toHaveTextContent('El agente dejó de responder y la cubicación se detuvo.');
    expect(screen.queryByText(/secret stack/)).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Partidas' })).not.toBeInTheDocument();
    errorLog.mockRestore();
  }, 15000);

  it('HU-21: corrects 1.2 from 164 to 166 ml, asks for a child and compares it with the parent by item id', async () => {
    const { router } = open(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID));
    const user = userEvent.setup();
    await table();
    const panel = await openItem('1.2');
    const form = within(panel).getByRole('form', { name: 'Corregir la partida' });

    // Quantity, unit and rationale are required.
    await act(() => user.click(within(form).getByRole('button', { name: 'Guardar' })));
    expect(within(form).getByText('Escribe una cantidad, por ejemplo 166 o 166,5.')).toBeInTheDocument();
    expect(within(form).getByText('Escribe el motivo.')).toBeInTheDocument();

    await act(() => user.type(within(form).getByLabelText('Cantidad corregida'), '166'));
    expect(within(form).getByLabelText('Unidad')).toHaveValue('ml');
    await act(() => user.type(within(form).getByLabelText('Motivo'), 'Predio de 35 × 48 m; falta levantamiento'));
    await act(() => user.click(within(form).getByRole('button', { name: 'Guardar' })));
    expect(await within(form).findByRole('status')).toHaveTextContent('Corrección guardada');

    const refine = await screen.findByRole('region', { name: 'Correcciones de la revisión' });
    expect(within(refine).getByText(/Corregir cantidad: 166 ml/)).toBeInTheDocument();
    await act(() => user.click(within(refine).getByRole('button', { name: 'Pedir revisión nueva' })));

    await waitFor(() => expect(router.state.location.pathname).not.toBe(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID)), LONG);
    await waitFor(() => expect(status()).toHaveTextContent('Completa'), LONG);
    const compare = await screen.findByRole('region', { name: 'Comparación con la revisión madre' }, LONG);
    const outcomes = within(compare).getByRole('list', { name: 'Resultado de las correcciones' });
    expect(within(outcomes).getByText('Aplicada')).toBeInTheDocument();
    expect(within(outcomes).getByText(/Corregir cantidad: 166 ml/)).toBeInTheDocument();
    const changed = within(compare).getByRole('list', { name: 'Partidas cambiadas' });
    expect(within(changed).getAllByRole('listitem')).toHaveLength(1);
    expect(within(changed).getByText(/^1\.2 · Cierro provisorio/)).toBeInTheDocument();
    expect(within(changed).getByText('164 ml → 166 ml')).toBeInTheDocument();
    expect(within(changed).getByText(/Sigue estimada/)).toBeInTheDocument();
    expect(within(compare).queryByRole('list', { name: 'Partidas agregadas' })).not.toBeInTheDocument();
    expect(within(compare).queryByRole('list', { name: 'Partidas quitadas' })).not.toBeInTheDocument();

    const child = await openItem('1.2');
    expect(within(child).getByText('166 ml')).toBeInTheDocument();
    expect(within(child).getByText('Estimada')).toBeInTheDocument();
    expect(within(child).getByText(/Escenario de revisión: predio rectangular supuesto de 35 × 48 m/)).toBeInTheDocument();

    // The parent stays in the history, with its 164 ml.
    await act(() => user.click(within(compare).getByRole('link', { name: 'Ver la revisión 1' })));
    expect(router.state.location.pathname).toBe(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID));
    await table();
    expect(within(await openItem('1.2')).getByText('164 ml')).toBeInTheDocument();
  }, 20000);
  it('HU-22: edits a manual draft, isolates takeoff geometry, corrects 1.2 and closes with both changes', async () => {
    resetEditorLayoutStore();
    resetConditionsStore();
    const client = createMockClient({ seed: true });
    const manualBefore = await client.listConditions(PROJECT);
    const pageId = MOCK_SEED.pageIds[0];
    const manualShapes = (await client.getTakeoff(pageId)).shapes;
    const { router } = renderApp(paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID), { client });
    const user = userEvent.setup();
    await table();
    await act(() => user.click(screen.getByRole('button', { name: 'Editar' })));
    const bar = await screen.findByRole('region', { name: 'Edición de la cubicación' }, LONG);
    const revision = new URLSearchParams(router.state.location.search).get('cubicacion');
    if (!revision) throw new Error('not editing a draft');
    const scope = { cubicacionRevisionId: revision };
    expect(bar).toHaveTextContent('Borrador');
    expect(screen.queryByRole('button', { name: 'Preguntar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Escala:/ })).not.toBeInTheDocument();
    const selector = await within(bar).findByRole('combobox', { name: 'Hoja de la revisión' }, LONG);
    expect(selector).toHaveValue(pageId);
    await act(() => user.selectOptions(selector, MOCK_SEED.pageIds[1]));
    expect(router.state.location.pathname).toBe(paths.page(PROJECT, MOCK_SEED.pageIds[1]));
    expect(new URLSearchParams(router.state.location.search).get('cubicacion')).toBe(revision);
    await act(() => user.selectOptions(selector, pageId));

    const scopedConditions = await client.listConditions(PROJECT, scope);
    const copy = scopedConditions.find((condition) => condition.name === 'Luminarias')!;
    expect(manualBefore.some((condition) => condition.id === copy.id)).toBe(false);
    const editorList = await screen.findByRole('list', { name: 'Partidas del proyecto' }, LONG);
    expect(within(editorList).getByText('Luminarias')).toBeInTheDocument();
    // The editor uses this same scoped batch endpoint for the measuring gestures.
    await client.shapesBatch(pageId, { upserts: [{ id: crypto.randomUUID(), page_id: pageId, condition_id: copy.id, type: 'countItem', points: [{ x: 0.5, y: 0.5 }], meta: {}, z_index: 0 }], deletes: [] }, scope);
    expect(await client.listConditions(PROJECT)).toEqual(manualBefore);
    expect((await client.getTakeoff(pageId)).shapes).toEqual(manualShapes);

    await act(() => user.click(within(bar).getByRole('link', { name: 'Volver a la cubicación' })));
    await table();
    expect(status()).toHaveTextContent('Borrador');
    const measured = await openItem('7.1');
    expect(within(measured).queryByRole('form')).not.toBeInTheDocument();
    expect(within(measured).getByRole('link', { name: 'Abrir el editor de planos' })).toHaveAttribute('href', paths.pageEdicion(PROJECT, pageId, revision));

    const panel = await openItem('1.2');
    const form = within(panel).getByRole('form', { name: 'Corregir la partida' });
    await act(() => user.type(within(form).getByLabelText('Cantidad corregida'), '166'));
    await act(() => user.click(within(form).getByRole('button', { name: 'Guardar' })));
    expect(within(form).getByText('Escribe el motivo.')).toBeInTheDocument();
    await act(() => user.type(within(form).getByLabelText('Motivo'), 'Predio medido por el estimador'));
    await act(() => user.click(within(form).getByRole('button', { name: 'Guardar' })));
    expect(await within(form).findByRole('status')).toHaveTextContent('Se aplica al cerrar');
    const draftCard = screen.getByRole('region', { name: 'Edición en borrador' });
    await act(() => user.click(within(draftCard).getByRole('button', { name: 'Cerrar revisión' })));
    await waitFor(() => expect(status()).toHaveTextContent('Completa'), LONG);

    const compare = await screen.findByRole('region', { name: 'Comparación con la revisión madre' }, LONG);
    expect(within(compare).getByText('164 ml → 166 ml')).toBeInTheDocument();
    expect(within(compare).getByText('2 un → 3 un')).toBeInTheDocument();
    expect(within(compare).getByText('Aplicada')).toBeInTheDocument();
    const mother = await client.cubicacion.getRevision(PROJECT, SEEDED_REVISION_ID);
    if (mother.status !== 'completed') throw new Error('parent no longer complete');
    expect(mother.result.items.find((entry) => entry.id === '1.2')?.quantity).toBe(164);
    expect(mother.result.items.find((entry) => entry.id === '7.1')?.quantity).toBe(2);
  }, 20000);

});
