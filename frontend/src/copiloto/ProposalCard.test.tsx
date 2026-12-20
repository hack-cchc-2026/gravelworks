import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectProposal } from '../api/copilotoProyecto';
import { ProposalCard, type ProposalCardProps } from './ProposalCard';

function proposal(fields: Partial<ProjectProposal> = {}): ProjectProposal {
  return {
    proposal_id: 'p1',
    kind: 'presupuesto_actualizar',
    status: 'pending',
    summary: 'Actualizar el presupuesto con la versión vigente de la 1.2',
    confirm_via: 'server',
    target: { type: 'budget', id: 'b1', label: 'Presupuesto de trabajo' },
    changes: [
      { label: '1.2 · cantidad', before: '164 ml', after: '166 ml' },
      { label: 'Total', before: '$ 412.580.000', after: '$ 412.651.000' },
    ],
    budget_preview: { currency: 'CLP', total_before: '412580000', total_after: '412651000', blockers_after: ['x', 'y'] },
    feedback: null,
    refine: null,
    result_id: null,
    result: null,
    confirmed_by: null,
    confirmed_at: null,
    ...fields,
  };
}

function renderCard(props: Partial<ProposalCardProps> = {}) {
  const onConfirm = vi.fn();
  const onDismiss = vi.fn();
  render(<ProposalCard proposal={proposal()} busy={false} problem={null} reviewer="" onConfirm={onConfirm} onDismiss={onDismiss} {...props} />);
  return { onConfirm, onDismiss, card: screen.getByRole('article', { name: 'Propuesta: Actualizar presupuesto' }) };
}

describe('ProposalCard', () => {
  it('shows what changes, from → to, and the budget total before and after with its blockers', () => {
    const { card } = renderCard();
    const table = within(card).getByRole('table', { name: 'Lo que cambia' });
    const row = within(table).getByRole('row', { name: /1\.2 · cantidad/ });
    expect(row).toHaveTextContent('164 ml');
    expect(row).toHaveTextContent('166 ml');
    // The total is shown once, from the preview, not as a row of the table.
    expect(within(table).queryByRole('row', { name: /^Total/ })).toBeNull();
    const total = within(card).getByLabelText('Total del presupuesto');
    expect(total).toHaveTextContent('$ 412.580.000');
    expect(total).toHaveTextContent('$ 412.651.000');
    expect(total).toHaveTextContent('Quedarían 2 bloqueos para cerrar la oferta');
    expect(card).toHaveTextContent('Presupuesto de trabajo');
  });

  it('keeps the Total row when there is no preview', () => {
    const { card } = renderCard({ proposal: proposal({ budget_preview: null }) });
    expect(within(card).getByRole('row', { name: /^Total/ })).toHaveClass('is-total');
  });

  it('asks for the name when there is none saved, and does not confirm without it', async () => {
    const user = userEvent.setup();
    const { card, onConfirm } = renderCard();
    await user.click(within(card).getByRole('button', { name: /Confirmar/ }));
    expect(onConfirm).not.toHaveBeenCalled();
    const name = within(card).getByRole('textbox', { name: 'Tu nombre (queda como revisor)' });
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(within(card).getByText('Escribe tu nombre: la decisión queda registrada a tu nombre.')).toBeInTheDocument();
    await user.type(name, '  Ana  ');
    await user.click(within(card).getByRole('button', { name: /Confirmar/ }));
    expect(onConfirm).toHaveBeenCalledWith('Ana');
  });

  it('confirms with the saved name, which can be changed', async () => {
    const user = userEvent.setup();
    const { card, onConfirm } = renderCard({ reviewer: 'M. Ramírez' });
    expect(within(card).queryByRole('textbox')).toBeNull();
    expect(card).toHaveTextContent('Se confirma a nombre de M. Ramírez');
    await user.click(within(card).getByRole('button', { name: /Confirmar/ }));
    expect(onConfirm).toHaveBeenCalledWith('M. Ramírez');
    await user.click(within(card).getByRole('button', { name: 'Cambiar' }));
    expect(within(card).getByRole('textbox', { name: 'Tu nombre (queda como revisor)' })).toHaveValue('M. Ramírez');
  });

  it('does not ask for a name for a browser proposal, and shows its payload', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <ProposalCard
        proposal={proposal({
          kind: 'feedback',
          confirm_via: 'browser',
          target: null,
          changes: [],
          budget_preview: null,
          summary: 'Corregir la 1.2',
          feedback: { target: { type: 'item', id: '1.2' }, action: 'edit_quantity', corrected_quantity: 166, corrected_unit: 'm', rationale: 'Dice 166 ml' } as never,
        })}
        busy={false}
        problem={null}
        reviewer=""
        onConfirm={onConfirm}
        onDismiss={() => {}}
      />,
    );
    const card = screen.getByRole('article', { name: 'Propuesta: Corrección' });
    expect(within(card).queryByRole('textbox')).toBeNull();
    expect(within(card).getByLabelText('Lo que se guarda')).toHaveTextContent('1.2');
    await user.click(within(card).getByRole('button', { name: /Confirmar/ }));
    expect(onConfirm).toHaveBeenCalledWith('');
  });

  it('closed proposals have no actions; a confirmed one says by whom', () => {
    renderCard({ proposal: proposal({ status: 'confirmed', confirmed_by: 'Ana' }) });
    expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull();
    expect(screen.getByText('Confirmada')).toBeInTheDocument();
    expect(screen.getByText('Confirmada por Ana')).toBeInTheDocument();
  });

  it('an incomplete server proposal cannot be confirmed', () => {
    renderCard({ proposal: proposal({ changes: [], budget_preview: null }), reviewer: 'Ana' });
    expect(screen.getByRole('button', { name: /Confirmar/ })).toBeDisabled();
    expect(screen.getByText('La propuesta llegó incompleta y no se puede confirmar.')).toBeInTheDocument();
  });

  it('shows the problem of the last action as an alert', () => {
    renderCard({ problem: 'Cambió mientras tanto; pídele una propuesta nueva.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Cambió mientras tanto; pídele una propuesta nueva.');
  });
});
