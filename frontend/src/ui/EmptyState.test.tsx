import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmptyState } from './EmptyState';
import css from './empty-state.css?raw';

describe('EmptyState', () => {
  it('is one line of text, with its icon before it and its action after it', () => {
    const { container } = render(
      <EmptyState icon={<svg aria-hidden="true" />} action={<button type="button">Nueva partida</button>}>
        Todavía no hay partidas.
      </EmptyState>,
    );
    const box = container.firstElementChild!;
    expect(box).toHaveClass('gw-card', 'gw-empty-state');
    expect([...box.children].map((child) => child.tagName)).toEqual(['svg', 'P', 'BUTTON']);
    expect(screen.getByText('Todavía no hay partidas.').tagName).toBe('P');
    expect(box.querySelector('h1, h2, h3')).toBeNull();
  });

  it('has no card of its own inside a panel, and is a status when asked', () => {
    const { container } = render(
      <EmptyState plain className="gw-inm__empty" role="status">
        Todo está enlazado.
      </EmptyState>,
    );
    expect(container.firstElementChild).not.toHaveClass('gw-card');
    expect(container.firstElementChild).toHaveClass('gw-empty-state', 'gw-inm__empty');
    expect(screen.getByRole('status')).toHaveTextContent('Todo está enlazado.');
  });

  it('never cuts the line: it wraps', () => {
    expect(css).not.toMatch(/ellipsis|nowrap|line-clamp/);
  });
});
