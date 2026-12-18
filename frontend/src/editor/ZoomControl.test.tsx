import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ZoomControl } from './ZoomControl';

function setup(zoom: number) {
  const handlers = { onZoomIn: vi.fn(), onZoomOut: vi.fn(), onFit: vi.fn() };
  render(<ZoomControl zoom={zoom} {...handlers} />);
  return handlers;
}

describe('ZoomControl', () => {
  it('shows the zoom as a percentage', () => {
    setup(1.21);
    expect(screen.getByText('121 %')).toBeInTheDocument();
  });

  it('zooms in, zooms out and fits', async () => {
    const user = userEvent.setup();
    const handlers = setup(2);
    await user.click(screen.getByRole('button', { name: 'Acercar' }));
    await user.click(screen.getByRole('button', { name: 'Alejar' }));
    await user.click(screen.getByRole('button', { name: 'Ajustar' }));
    expect(handlers.onZoomIn).toHaveBeenCalledTimes(1);
    expect(handlers.onZoomOut).toHaveBeenCalledTimes(1);
    expect(handlers.onFit).toHaveBeenCalledTimes(1);
  });

  it('cannot zoom out at 100 %', () => {
    setup(1);
    expect(screen.getByRole('button', { name: 'Alejar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Acercar' })).toBeEnabled();
  });

  it('cannot zoom in at the maximum', () => {
    setup(20);
    expect(screen.getByRole('button', { name: 'Acercar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Alejar' })).toBeEnabled();
    expect(screen.getByText('2000 %')).toBeInTheDocument();
  });
});
