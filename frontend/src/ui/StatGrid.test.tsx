import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatCard, StatGrid } from './StatGrid';
import css from './stat.css?raw';

describe('StatGrid', () => {
  it('is a named list with one item per figure, the number before what it counts', () => {
    render(
      <StatGrid label="Cifras del día">
        <StatCard label="urgentes" value={3} tone="danger" />
        <StatCard label="por aprobar" value={12} />
      </StatGrid>,
    );
    const list = screen.getByRole('list', { name: 'Cifras del día' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['3urgentes', '12por aprobar']);
    expect(items[0]).toHaveClass('gw-stat', 'gw-stat--danger');
    expect(items[1]).not.toHaveClass('gw-stat--danger');
    expect(within(items[1]).getByText('12')).toHaveClass('gw-num');
  });

  it('a figure that filters is a toggle button inside its item, pressed while its filter is on', () => {
    const clicks: string[] = [];
    render(
      <StatGrid label="Cifras de la cartera">
        <StatCard label="En estudio" value={4} pressed onClick={() => clicks.push('estudio')} />
        <StatCard label="Alertas abiertas" value={2} onClick={() => clicks.push('alertas')} />
      </StatGrid>,
    );
    const pressed = screen.getByRole('button', { name: '4En estudio' });
    expect(pressed).toHaveAttribute('aria-pressed', 'true');
    expect(pressed).toHaveClass('gw-card', 'gw-stat');
    expect(pressed.closest('li')).not.toHaveClass('gw-card');
    const off = screen.getByRole('button', { name: '2Alertas abiertas' });
    expect(off).toHaveAttribute('aria-pressed', 'false');
    off.click();
    expect(clicks).toEqual(['alertas']);
  });

  it('shows the pressed figure on a phone too, over the rule that drops the boxes of cards', () => {
    // `.gw-shell__main .gw-card:not(…)` (0,3,0) makes cards transparent on a phone; the pressed figure has to outrank it.
    const phone = css.slice(css.indexOf('@media (width < 720px)'));
    expect(phone).toMatch(/\.gw-shell__main \.gw-card\.gw-stat--button\[aria-pressed='true'\] \{[^}]*background: var\(--color-selected\)/);
  });

  it('never cuts a label: it wraps beside the number', () => {
    const rule = (selector: string) => css.split('}').find((block) => block.replace(/\/\*[\s\S]*?\*\//g, '').trim().startsWith(`${selector} {`)) ?? '';
    expect(rule('.gw-stat__label')).not.toMatch(/ellipsis|nowrap|line-clamp/);
    expect(rule('.gw-stat')).not.toMatch(/flex-wrap:\s*wrap/);
  });
});
