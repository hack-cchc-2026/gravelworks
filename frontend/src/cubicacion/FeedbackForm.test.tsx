import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CubicacionItem } from '../api/cubicacion';
import { FeedbackForm } from './FeedbackForm';

const mutateAsync = vi.fn();
vi.mock('./queries', () => ({
  useCreateFeedback: () => ({ mutateAsync, isPending: false }),
}));

const ITEM = { id: '4.16', code: '4.16', description: 'Hormigón de fundaciones', unit: 'm3', scope: 'Fundaciones' } as unknown as CubicacionItem;

beforeEach(() => {
  mutateAsync.mockReset();
  mutateAsync.mockResolvedValue({});
});

describe('FeedbackForm › pedir evidencia (nudge)', () => {
  it('offers request-evidence and sends it as an item feedback with the text', async () => {
    const user = userEvent.setup();
    render(<FeedbackForm projectId="p" revisionId="r" item={ITEM} />);
    await user.selectOptions(screen.getByLabelText('Acción'), 'request_evidence');
    expect(screen.getByLabelText('Evidencia que hace falta')).toBeInTheDocument();

    await act(() => user.click(screen.getByRole('button', { name: 'Guardar' })));
    expect(screen.getByText('Escribe qué evidencia pedir y dónde buscarla.')).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Evidencia que hace falta'), 'Busca el espesor en la sección de fundaciones');
    await act(() => user.click(screen.getByRole('button', { name: 'Guardar' })));
    expect(mutateAsync).toHaveBeenCalledWith({
      target: { type: 'item', id: '4.16' },
      action: 'request_evidence',
      rationale: 'Busca el espesor en la sección de fundaciones',
    });
  });
});
