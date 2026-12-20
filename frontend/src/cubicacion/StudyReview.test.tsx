import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Revision } from '../api/cubicacion';
import { SEEDED_REVISION_ID } from '../api/cubicacionMock';
import type { ItemOut } from '../api/estudio';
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
    expect(screen.getByRole('progressbar', { name: 'Partidas verificadas' })).toHaveAttribute('aria-valuetext', '25 de 71');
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

    await act(() => user.click(within(decisions).getByRole('button', { name: 'Aprobar' })));
    expect(within(decisions).getByRole('alert')).toHaveTextContent('Escribe quién revisa.');
    expect(decide).not.toHaveBeenCalled();

    await act(() => user.type(within(decisions).getByLabelText('Revisor'), 'Ana Pérez'));
    await act(() => user.type(within(decisions).getByLabelText('Motivo'), 'Cuadra con la memoria'));
    await act(() => user.click(within(decisions).getByRole('button', { name: 'Aprobar' })));
    expect(await within(decisions).findByRole('status')).toHaveTextContent('Guardado en la versión 3');
    const item = (await client.estudio.listItems(PROJECT)).find((entry) => entry.code === '1.2') as ItemOut;
    expect(decide).toHaveBeenLastCalledWith(PROJECT, item.id, { version: 2, reviewer: 'Ana Pérez', reason: 'Cuadra con la memoria', approval: 'aprobado' });
    expect(within(rowOf('1.2')).getByText('Aprobada')).toBeInTheDocument();
    expect(within(rowOf('1.2')).getByText('Inclusión pendiente')).toBeInTheDocument();

    // The reviewer is remembered; the inclusion goes on the new version and keeps the approval.
    await act(() => user.type(within(decisions).getByLabelText('Motivo'), 'Parte del contrato'));
    await act(() => user.click(within(decisions).getByRole('button', { name: 'Incluir' })));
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
    await act(() => user.type(within(decisions).getByLabelText('Revisor'), 'Ana'));
    await act(() => user.type(within(decisions).getByLabelText('Motivo'), 'Falta el levantamiento de deslindes'));
    await act(() => user.click(within(decisions).getByRole('button', { name: 'Pedir información' })));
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

    await act(() => user.type(within(decisions).getByLabelText('Revisor'), 'Ana'));
    await act(() => user.type(within(decisions).getByLabelText('Motivo'), 'Fuera del contrato'));
    await act(() => user.click(within(decisions).getByRole('button', { name: 'Excluir' })));
    expect(await within(decisions).findByRole('alert')).toHaveTextContent('Otra persona cambió esta partida mientras la revisabas.');
    await waitFor(() => expect(within(decisions).getByTestId('study-version')).toHaveTextContent('Versión 3'));
    // What the person typed stays, so the retry is one click.
    expect(within(decisions).getByLabelText('Motivo')).toHaveValue('Fuera del contrato');
    await act(() => user.click(within(decisions).getByRole('button', { name: 'Excluir' })));
    expect(await within(decisions).findByRole('status')).toHaveTextContent('Guardado en la versión 4');
    expect(within(rowOf('1.2')).getByText('Excluida')).toBeInTheDocument();
  }, 20000);

  it('cannot approve a partida with no quantity in the study, and publishes from the card (simulation)', async () => {
    renderApp(PATH, { client: createMockClient({ seed: true }) });
    await table();
    const user = userEvent.setup();
    const decisions = within(await openItem('1.2')).getByRole('region', { name: 'Decisiones del estudio' });
    expect(within(decisions).getByRole('button', { name: 'Aprobar' })).toBeDisabled();
    expect(within(decisions).getByRole('button', { name: 'Incluir' })).toBeEnabled();

    const card = screen.getByRole('region', { name: 'Publicación en el estudio' });
    await act(() => user.click(within(card).getByRole('button', { name: 'Publicar en el estudio' })));
    expect(await within(card).findByRole('list', { name: 'Resultado de la publicación' })).toHaveTextContent('Propuestas 71');
    await waitFor(() => expect(within(decisions).getByRole('button', { name: 'Aprobar' })).toBeEnabled());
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
