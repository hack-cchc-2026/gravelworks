import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Revision } from '../api/cubicacion';
import { LOS_AROMOS, SEEDED_REVISION_ID } from '../api/cubicacionMock';
import { ApiError } from '../api/errors';
import type { ItemOut, PublicationOut } from '../api/estudio';
import { definitionsFrom } from '../api/estudioMock';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';

const PROJECT = MOCK_SEED.projectId;
const LONG = { timeout: 8000 };
const PATH = paths.cubicacionRevision(PROJECT, SEEDED_REVISION_ID);

beforeEach(() => {
  localStorage.clear();
});

const table = () => screen.findByRole('table', { name: 'Partidas' }, LONG);
const rowOf = (code: string) => screen.getByRole('button', { name: `Ver la partida ${code}` }).closest('tr') as HTMLElement;

async function openItem(code: string) {
  await act(() => userEvent.setup().click(screen.getByRole('button', { name: `Ver la partida ${code}` })));
  return screen.getByRole('region', { name: new RegExp(`^Partida ${code.replace('.', '\\.')}$`) });
}

/** A client whose study already received the seeded revision (the simulated publication 03 → 04). */
/** Opens the decisions dialog of the panel; returns the dialog. */
async function openDecision(decisions: HTMLElement) {
  await act(() => userEvent.setup().click(within(decisions).getByRole('button', { name: /^(Decidir|Cambiar decisión)$/ })));
  return screen.getByRole('dialog', { name: 'Decisiones del estudio' });
}

async function publishedClient() {
  const client = createMockClient({ seed: true });
  await client.estudio.publishRevision(PROJECT, SEEDED_REVISION_ID);
  return client;
}

describe('Cubicación › estudio por partida (CUB-02)', () => {
  it('orders the result by chapter and filters by status, approval, inclusion and missing information', async () => {
    const client = await publishedClient();
    const [first] = await client.estudio.listItems(PROJECT);
    await client.estudio.decide(PROJECT, first.id, { version: first.review.version, reason: 'Revisada', reviewer: 'Ana', approval: 'aprobado' });
    renderApp(PATH, { client });
    const partidas = await table();
    const chapters = within(partidas).getAllByRole('columnheader').filter((cell) => cell.getAttribute('scope') === 'colgroup');
    expect(chapters[0]).toHaveTextContent('Obras provisionales (6)');
    expect(chapters).toHaveLength(8);
    expect(within(rowOf('1.1')).getByText('Aprobada')).toBeInTheDocument();

    const user = userEvent.setup();
    const filters = screen.getByRole('group', { name: 'Filtros de partidas' });
    await act(() => user.selectOptions(within(filters).getByLabelText('Estado técnico'), 'measured'));
    expect(within(await table()).getAllByRole('button', { name: /^Ver la partida/ })).toHaveLength(17);

    await act(() => user.selectOptions(within(filters).getByLabelText('Aprobación'), 'aprobado'));
    expect(within(await table()).getAllByRole('button', { name: /^Ver la partida/ }).map((button) => button.textContent)).toEqual(['1.1']);

    await act(() => user.selectOptions(within(filters).getByLabelText('Inclusión'), 'incluido'));
    expect(screen.getByText('Ninguna partida cumple los filtros.')).toBeInTheDocument();

    await act(() => user.click(within(filters).getByRole('button', { name: 'Quitar filtros' })));
    await act(() => user.click(within(filters).getByLabelText('Falta información')));
    const missing = within(await table()).getAllByRole('button', { name: /^Ver la partida/ });
    expect(missing.length).toBeGreaterThan(0);
    expect(missing.map((button) => button.textContent)).toContain('1.2');
    expect(missing.map((button) => button.textContent)).not.toContain('1.1');
  }, 20000);

  it('marks estimated and partial quantities apart from verified ones', async () => {
    renderApp(PATH, { client: await publishedClient() });
    await table();
    expect(rowOf('1.2')).toHaveClass('gw-cub__row--tentative');
    expect(rowOf('1.1')).not.toHaveClass('gw-cub__row--tentative');
    // What it covered first, and with what backing; the counts by status still follow (INI-108).
    const coverage = screen.getByRole('progressbar', { name: 'Partidas cubiertas' });
    expect(coverage).toHaveAttribute('aria-valuetext', '71 de 71');
    expect(screen.getByText(/^Cubrió/)).toHaveTextContent(/^Cubrió 71 de 71 partidas · 71 con fuente citada$/);
    const backing = within(screen.getByRole('list', { name: 'Con qué respaldo' })).getAllByRole('listitem').map((item) => item.textContent);
    expect(backing).toEqual(['25 medidas en el plano o calculadas con una fórmula', '46 estimadas, con los supuestos a la vista para revisarlos']);
    expect(screen.getByRole('list', { name: 'Partidas por status' })).toHaveTextContent('Estimada 46');
    const panel = await openItem('1.2');
    expect(within(panel).getByText('Cantidad estimada: depende de los supuestos de abajo.')).toBeInTheDocument();
  });

  it('approves and includes a partida on its version, separately', async () => {
    const client = await publishedClient();
    const decide = vi.spyOn(client.estudio, 'decide');
    renderApp(PATH, { client });
    await table();
    const user = userEvent.setup();
    const panel = await openItem('1.2');
    const decisions = within(panel).getByRole('region', { name: 'Decisiones del estudio' });
    expect(within(decisions).getByTestId('study-version')).toHaveTextContent('Versión 2 · Propuesta del agente');

    let dialog = await openDecision(decisions);
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Aprobar' })));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Escribe quién revisa.');
    expect(decide).not.toHaveBeenCalled();

    await act(() => user.type(within(dialog).getByLabelText('Revisor'), 'Ana Pérez'));
    await act(() => user.type(within(dialog).getByLabelText('Motivo'), 'Cuadra con la memoria'));
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Aprobar' })));
    expect(await within(decisions).findByRole('status')).toHaveTextContent('Guardado en la versión 3');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const item = (await client.estudio.listItems(PROJECT)).find((entry) => entry.code === '1.2') as ItemOut;
    expect(decide).toHaveBeenLastCalledWith(PROJECT, item.id, { version: 2, reviewer: 'Ana Pérez', reason: 'Cuadra con la memoria', approval: 'aprobado' });
    expect(within(rowOf('1.2')).getByText('Aprobada')).toBeInTheDocument();
    expect(within(rowOf('1.2')).getByText('Inclusión pendiente')).toBeInTheDocument();

    // The reviewer is remembered; the inclusion goes on the new version and keeps the approval.
    dialog = await openDecision(decisions);
    expect(within(dialog).getByLabelText('Revisor')).toHaveValue('Ana Pérez');
    await act(() => user.type(within(dialog).getByLabelText('Motivo'), 'Parte del contrato'));
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Incluir' })));
    await waitFor(() => expect(within(rowOf('1.2')).getByText('Incluida')).toBeInTheDocument());
    expect(decide).toHaveBeenLastCalledWith(PROJECT, item.id, { version: 3, reviewer: 'Ana Pérez', reason: 'Parte del contrato', inclusion: 'incluido' });
    expect(within(rowOf('1.2')).getByText('Aprobada')).toBeInTheDocument();
  }, 20000);

  it('«Pedir información» returns the partida with the request as reason', async () => {
    const client = await publishedClient();
    const decide = vi.spyOn(client.estudio, 'decide');
    renderApp(PATH, { client });
    await table();
    const user = userEvent.setup();
    const decisions = within(await openItem('1.2')).getByRole('region', { name: 'Decisiones del estudio' });
    const dialog = await openDecision(decisions);
    await act(() => user.type(within(dialog).getByLabelText('Revisor'), 'Ana'));
    await act(() => user.type(within(dialog).getByLabelText('Motivo'), 'Falta el levantamiento de deslindes'));
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Pedir información' })));
    await waitFor(() => expect(within(rowOf('1.2')).getByText('Devuelta')).toBeInTheDocument());
    expect(decide.mock.calls[0][2]).toMatchObject({ approval: 'devuelto', reason: 'Pide información: Falta el levantamiento de deslindes' });
    expect(within(decisions).getByText('Pide información: Falta el levantamiento de deslindes')).toBeInTheDocument();
  });

  it('on a version conflict says so, reloads the current version and lets the person decide again', async () => {
    const client = await publishedClient();
    renderApp(PATH, { client });
    await table();
    const user = userEvent.setup();
    const decisions = within(await openItem('1.2')).getByRole('region', { name: 'Decisiones del estudio' });
    expect(within(decisions).getByTestId('study-version')).toHaveTextContent('Versión 2');

    // Someone else saves a revision of 1.2 while the panel is open.
    const item = (await client.estudio.listItems(PROJECT)).find((entry) => entry.code === '1.2') as ItemOut;
    (client.estudio as typeof client.estudio & { bump(projectId: string, itemId: string): void }).bump(PROJECT, item.id);

    const dialog = await openDecision(decisions);
    await act(() => user.type(within(dialog).getByLabelText('Revisor'), 'Ana'));
    await act(() => user.type(within(dialog).getByLabelText('Motivo'), 'Fuera del contrato'));
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Excluir' })));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Otra persona cambió esta partida mientras la revisabas.');
    await waitFor(() => expect(within(decisions).getByTestId('study-version')).toHaveTextContent('Versión 3'));
    // What the person typed stays, so the retry is one click.
    expect(within(dialog).getByLabelText('Motivo')).toHaveValue('Fuera del contrato');
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Excluir' })));
    expect(await within(decisions).findByRole('status')).toHaveTextContent('Guardado en la versión 4');
    expect(within(rowOf('1.2')).getByText('Excluida')).toBeInTheDocument();
  }, 20000);

  it('cannot approve a partida with no quantity in the study, and publishes from the card', async () => {
    renderApp(PATH, { client: createMockClient({ seed: true }) });
    await table();
    const user = userEvent.setup();
    const decisions = within(await openItem('1.2')).getByRole('region', { name: 'Decisiones del estudio' });
    let dialog = await openDecision(decisions);
    expect(within(dialog).getByRole('button', { name: 'Aprobar' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Incluir' })).toBeEnabled();
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Cancelar' })));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const card = screen.getByRole('region', { name: 'Publicación en el estudio' });
    await act(() => user.click(within(card).getByRole('button', { name: 'Publicar en el estudio' })));
    expect(await within(card).findByRole('list', { name: 'Resultado de la publicación' })).toHaveTextContent('Propuestas 71');
    await waitFor(() => expect(within(decisions).queryByText(/Sin cantidad en el estudio todavía/)).not.toBeInTheDocument());
    dialog = await openDecision(decisions);
    expect(within(dialog).getByRole('button', { name: 'Aprobar' })).toBeEnabled();
  });

  it('CUB-03: publication with status, rejected partidas with their reason, and a held proposal adopted from its panel', async () => {
    // The study lacks 1.1 (rejected as an unknown code) and a person already reviewed 1.2 (its proposal is held).
    const client = createMockClient({ seed: true, estudio: { items: { [PROJECT]: definitionsFrom(LOS_AROMOS).filter((definition) => definition.code !== '1.1') } } });
    const fence = (await client.estudio.listItems(PROJECT)).find((entry) => entry.code === '1.2') as ItemOut;
    await client.estudio.reviewQuantity(PROJECT, fence.id, { version: 1, reason: 'Medido en terreno', reviewer: 'Luis', status: 'cubicado', scope: 'Todo', quantity: '150' });
    renderApp(PATH, { client });
    await table();
    const user = userEvent.setup();
    const card = screen.getByRole('region', { name: 'Publicación en el estudio' });
    await act(() => user.click(within(card).getByRole('button', { name: 'Publicar en el estudio' })));

    expect(await within(card).findByTestId('publication-status')).toHaveTextContent('Publicada');
    const counts = within(card).getByRole('list', { name: 'Resultado de la publicación' });
    expect(counts).toHaveTextContent('Retenidas por una revisión profesional 1');
    expect(counts).toHaveTextContent('Rechazadas: código fuera del itemizado 1');
    expect(within(card).getByRole('list', { name: 'Partidas rechazadas' })).toHaveTextContent('1.1 · Código fuera del itemizado');
    expect(within(card).queryByRole('button', { name: 'Publicar en el estudio' })).not.toBeInTheDocument();

    await act(() => user.click(within(card).getByRole('button', { name: 'Revisar y adoptar 1.2' })));
    const decisions = within(screen.getByRole('region', { name: /^Partida 1\.2$/ })).getByRole('region', { name: 'Decisiones del estudio' });
    expect(within(decisions).getByRole('note')).toHaveTextContent('propuesta nueva del agente retenida');
    const dialog = await openDecision(decisions);
    await act(() => user.type(within(dialog).getByLabelText('Revisor'), 'Ana'));
    await act(() => user.type(within(dialog).getByLabelText('Motivo'), 'La propuesta del agente corrige el deslinde'));
    await act(() => user.click(within(dialog).getByRole('button', { name: 'Adoptar la propuesta' })));
    expect(await within(decisions).findByRole('status')).toHaveTextContent('Propuesta adoptada en la versión 3');
    expect(await within(card).findByText('Adoptada en la versión 3 por Ana')).toBeInTheDocument();
    await waitFor(() => expect(within(decisions).queryByRole('note')).not.toBeInTheDocument());
    const reopened = await openDecision(decisions);
    expect(within(reopened).queryByRole('button', { name: 'Adoptar la propuesta' })).not.toBeInTheDocument();
  }, 20000);

  it.each([
    ['publication_superseded', 'Ya se publicó en el estudio una revisión más nueva'],
    ['study_not_imported', 'El estudio todavía no tiene el itemizado importado'],
    ['revision_not_completed', 'Solo se puede publicar una revisión completa.'],
    ['study_revision_changed', 'Las partidas del estudio cambiaron mientras se publicaba'],
  ])('CUB-03: a 409 %s on publishing reads in plain words', async (code, text) => {
    const client = createMockClient({ seed: true });
    vi.spyOn(client.estudio, 'publishRevision').mockRejectedValue(new ApiError(409, code, 'server text', {}));
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    renderApp(PATH, { client });
    await table();
    const card = screen.getByRole('region', { name: 'Publicación en el estudio' });
    await act(() => userEvent.setup().click(within(card).getByRole('button', { name: 'Publicar en el estudio' })));
    expect(await within(card).findByRole('alert')).toHaveTextContent(text);
    expect(card).not.toHaveTextContent('server text');
    info.mockRestore();
  });

  it('CUB-03: a failed or quality-blocked publication can be retried', async () => {
    const client = createMockClient({ seed: true });
    const publication: PublicationOut = {
      id: 'pub-1', project_id: PROJECT, revision_id: SEEDED_REVISION_ID, revision_number: 1, adapter_version: '1', status: 'blocked_quality',
      trigger: 'auto', attempts: 2, result_sha256: null, plan_sha256: null, counts: {}, error: { code: 'invalid_result', message: 'server text' },
      created_at: '2026-12-19T00:00:00Z', finished_at: null, origin_run: null, rejected: [], entries: [],
    };
    vi.spyOn(client.estudio, 'listPublications').mockResolvedValue([publication]);
    vi.spyOn(client.estudio, 'getPublication').mockResolvedValue(publication);
    const publish = vi.spyOn(client.estudio, 'publishRevision').mockResolvedValue({ ...publication, status: 'published', counts: { proposed: 71 }, attempts: 3 });
    renderApp(PATH, { client });
    await table();
    const card = screen.getByRole('region', { name: 'Publicación en el estudio' });
    expect(await within(card).findByTestId('publication-status')).toHaveTextContent('Bloqueada por calidad');
    expect(card).toHaveTextContent('publicación automática · 2 intentos');
    expect(within(card).getByRole('alert')).toHaveTextContent('no pasó el control de calidad');
    expect(card).not.toHaveTextContent('server text');
    await act(() => userEvent.setup().click(within(card).getByRole('button', { name: 'Reintentar la publicación' })));
    expect(publish).toHaveBeenCalledWith(PROJECT, SEEDED_REVISION_ID);
    expect(await within(card).findByTestId('publication-status')).toHaveTextContent('Publicada');
  });

  it('CUB-03: the panel shows the 1.1 quality downgrades, the breakdown and the CAD and V7 references', async () => {
    const base = createMockClient({ seed: true });
    const client = {
      ...base,
      cubicacion: {
        ...base.cubicacion,
        getRevision: async (projectId: string, revisionId: string): Promise<Revision> => {
          const revision = await base.cubicacion.getRevision(projectId, revisionId);
          if (revision.status === 'completed') {
            const doc = revision.result;
            doc.schema_version = '1.1';
            const index = doc.items.findIndex((entry) => entry.id === '1.2');
            const item = doc.items[index];
            doc.items[index] = {
              ...item,
              formula_expression: '2*(frente+fondo)',
              decimals: 2,
              method: { engine: 'v7' },
              contributions: [{ name: 'frente', value: 40, unit: 'ml', kind: 'read' }],
              formula_inputs: [{ name: 'frente', value: 40, unit: 'ml', evidence_ids: [], calculo_ref: 'calc-77' }],
            };
            const evidence = doc.evidence.find((entry) => entry.id === item.evidence_ids[0]);
            if (evidence) Object.assign(evidence, { cad_ref: { document_id: 'dxf', handle: '2A4F', measure: 'length' }, calculo_ref: 'calc-77', measurement_id: 'med-9', read_event_id: 'lec-3' });
            doc.quality = {
              checks: [
                { rule: 'R2', severity: 'demoted', message: 'La medición no resuelve contra el takeoff.', item_id: '1.2', from: 'measured', to: 'estimated' },
                { rule: 'R5', severity: 'aviso', message: 'Otra partida.', item_id: '9.9' },
              ],
            };
          }
          return revision;
        },
      },
    };
    renderApp(PATH, { client });
    await table();
    const panel = await openItem('1.2');
    const quality = within(panel).getByRole('region', { name: 'Control de calidad' });
    expect(quality).toHaveTextContent('Degradada');
    expect(quality).toHaveTextContent('Medida → Estimada');
    expect(quality).toHaveTextContent('La medición no resuelve contra el takeoff.');
    expect(quality).not.toHaveTextContent('Otra partida.');
    expect(panel).toHaveTextContent('Expresión: 2*(frente+fondo)');
    expect(panel).toHaveTextContent('Motor V7 · 2 decimales');
    expect(within(panel).getByRole('list', { name: 'Desglose por medida' })).toHaveTextContent('frente · 40 ml · Leída');
    expect(within(panel).getByRole('list', { name: 'Variables de la fórmula' })).toHaveTextContent('Cálculo: calc-77');
    const evidence = within(panel).getByRole('list', { name: 'Evidencia' });
    expect(evidence).toHaveTextContent('CADEntidad 2A4F · length');
    expect(evidence).toHaveTextContent('Cálculocalc-77');
    expect(evidence).toHaveTextContent('med-9');
    expect(evidence).toHaveTextContent('lec-3');
  });

  it('G08: corrects one variable of the formula with a reason, for the next child revision', async () => {
    const base = createMockClient({ seed: true });
    const client = {
      ...base,
      cubicacion: {
        ...base.cubicacion,
        getRevision: async (projectId: string, revisionId: string): Promise<Revision> => {
          const revision = await base.cubicacion.getRevision(projectId, revisionId);
          if (revision.status === 'completed') {
            const index = revision.result.items.findIndex((entry) => entry.id === '1.2');
            revision.result.items[index] = {
              ...revision.result.items[index],
              formula: '2*(frente+superficie/frente)',
              formula_inputs: [
                { name: 'frente', value: 40, unit: 'ml', evidence_ids: ['evidence-1.2-2'] },
                { name: 'superficie', value: 1680, unit: 'm2', evidence_ids: [] },
              ],
              dependencies: ['Superficie de subterráneo de la memoria'],
            };
          }
          return revision;
        },
      },
    };
    const feedback = vi.spyOn(client.cubicacion, 'createFeedback');
    renderApp(PATH, { client });
    await table();
    const user = userEvent.setup();
    const panel = await openItem('1.2');
    const variables = within(panel).getByRole('list', { name: 'Variables de la fórmula' });
    expect(within(variables).getByText('Fuente: memoria.pdf · memoria.pdf p. 1 §1, ficha del proyecto')).toBeInTheDocument();
    expect(within(variables).getByText('Sin fuente.')).toBeInTheDocument();
    expect(within(panel).getByText('Superficie de subterráneo de la memoria')).toBeInTheDocument();

    await act(() => user.click(within(variables).getByRole('button', { name: 'Corregir frente' })));
    const form = within(panel).getByRole('form', { name: 'Corregir la variable frente' });
    await act(() => user.type(within(form).getByLabelText('Valor corregido (ml)'), '35'));
    await act(() => user.click(within(form).getByRole('button', { name: 'Guardar corrección' })));
    expect(within(form).getByRole('alert')).toHaveTextContent('Escribe el motivo.');
    await act(() => user.type(within(form).getByLabelText('Motivo'), 'Deslinde medido en terreno'));
    await act(() => user.click(within(form).getByRole('button', { name: 'Guardar corrección' })));
    await waitFor(() => expect(feedback).toHaveBeenCalled());
    expect(feedback.mock.calls[0][2]).toEqual({
      target: { type: 'item', id: '1.2' },
      action: 'add_note',
      rationale: 'Variable frente: 35 ml (antes 40 ml). Deslinde medido en terreno',
    });
    // It joins the corrections of the revision, ready for «Pedir revisión nueva».
    const refine = await screen.findByRole('region', { name: 'Correcciones de la revisión' });
    expect(within(refine).getByText(/Variable frente: 35 ml/)).toBeInTheDocument();
  }, 20000);
});
