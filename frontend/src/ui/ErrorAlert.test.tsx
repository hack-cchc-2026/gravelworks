import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErrorAlert } from './ErrorAlert';

describe('ErrorAlert', () => {
  it('is an alert with the message and «Reintentar», which tries again', async () => {
    const retry = vi.fn();
    render(<ErrorAlert onRetry={retry}>No se pudo cargar el itemizado.</ErrorAlert>);
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar el itemizado.');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(retry).toHaveBeenCalledWith();
  });

  it('has no button when it cannot be tried again, and a small one inside a panel', () => {
    const { rerender } = render(<ErrorAlert>Sin conexión.</ErrorAlert>);
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<ErrorAlert small onRetry={() => undefined}>Sin conexión.</ErrorAlert>);
    expect(screen.getByRole('button', { name: 'Reintentar' })).toHaveClass('gw-btn', 'gw-btn--sm');
  });
});
