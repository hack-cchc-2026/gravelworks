import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import viewerCss from './editor.css?raw';
import { ZoomControl } from './ZoomControl';

function setup(zoom: number) {
  const handlers = { onZoomIn: vi.fn(), onZoomOut: vi.fn(), onFit: vi.fn() };
  const view = render(<ZoomControl zoom={zoom} {...handlers} />);
  return { ...handlers, setZoom: (next: number) => view.rerender(<ZoomControl zoom={next} {...handlers} />) };
}

/** At a limit the button says so but stays a normal, focusable button. */
function expectUnavailable(button: HTMLElement) {
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).not.toHaveAttribute('disabled');
}

describe('ZoomControl', () => {
  it('shows the zoom as a percentage between + and −, then Ajustar', () => {
    setup(1.21);
    const group = screen.getByRole('group', { name: 'Zoom del plano' });
    expect(group).toHaveTextContent('121%');
    const order = Array.from(group.querySelectorAll('button, .gw-viewer__zoom-value')).map(
      (el) => el.getAttribute('aria-label') ?? el.textContent,
    );
    expect(order).toEqual(['Acercar', '121%', 'Alejar', 'Ajustar']);
    expect(screen.getByRole('button', { name: 'Ajustar' })).toHaveAttribute('title', 'Ajustar al contenido de la hoja');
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

  it('cannot zoom out at 100%', async () => {
    const user = userEvent.setup();
    const handlers = setup(1);
    expectUnavailable(screen.getByRole('button', { name: 'Alejar' }));
    expect(screen.getByRole('button', { name: 'Acercar' })).toHaveAttribute('aria-disabled', 'false');
    await user.click(screen.getByRole('button', { name: 'Alejar' }));
    expect(handlers.onZoomOut).not.toHaveBeenCalled();
  });

  it('cannot zoom in at the maximum', async () => {
    const user = userEvent.setup();
    const handlers = setup(20);
    expectUnavailable(screen.getByRole('button', { name: 'Acercar' }));
    expect(screen.getByRole('button', { name: 'Alejar' })).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByText('2000%')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(handlers.onZoomIn).not.toHaveBeenCalled();
  });

  it('keeps the focus on the button that reaches its limit from the keyboard', async () => {
    const user = userEvent.setup();
    const handlers = setup(1.1);
    await user.tab(); // the rail goes top to bottom: Acercar, then Alejar
    expect(screen.getByRole('button', { name: 'Acercar' })).toHaveFocus();
    await user.tab();
    const zoomOut = screen.getByRole('button', { name: 'Alejar' });
    expect(zoomOut).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(handlers.onZoomOut).toHaveBeenCalledTimes(1);

    handlers.setZoom(1);
    expectUnavailable(zoomOut);
    expect(zoomOut).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(handlers.onZoomOut).toHaveBeenCalledTimes(1);
  });

  it('keeps the percentage and the scale of the rail on one line, never wrapped', () => {
    setup(10);
    expect(screen.getByText('1000%')).toBeInTheDocument();
    const rule = viewerCss.match(/\.gw-viewer__zoom-value,\s*\.gw-viewer__tool\.gw-scale__chip \.gw-toolbar__label \{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/white-space:\s*nowrap/);
    expect(rule).toMatch(/font-size:\s*var\(--text-3xs\)/);
  });
});
