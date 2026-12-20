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

describe('FeedbackForm › falta un dato para calcular', () => {
  it('asks what data is missing and sends it as a request-evidence with where to look', async () => {
    const user = userEvent.setup();
    render(<FeedbackForm projectId="p" revisionId="r" item={ITEM} />);
    await act(() => user.click(screen.getByRole('button', { name: 'Corregir' })));
    await act(() => user.click(screen.getByRole('radio', { name: /Falta un dato para calcular/ })));

    await act(() => user.click(screen.getByRole('button', { name: 'Guardar' })));
    expect(screen.getByText('Escribe qué dato falta para calcular.')).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('¿Qué dato falta?'), 'espesor de la losa');
    await user.type(screen.getByLabelText(/¿Dónde podría estar/), 'planta tipo');
    await act(() => user.click(screen.getByRole('button', { name: 'Guardar' })));
    expect(mutateAsync).toHaveBeenCalledWith({
      target: { type: 'item', id: '4.16' },
      action: 'request_evidence',
      rationale: 'Falta: espesor de la losa. Podría estar en: planta tipo.',
    });
  });
});
