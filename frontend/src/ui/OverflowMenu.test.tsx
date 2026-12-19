import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { OverflowMenu, type OverflowMenuItem } from './OverflowMenu';
import { placeMenu } from './placeMenu';

function setup(items: (OverflowMenuItem | false)[], label?: string) {
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <p>Fuera</p>
      <OverflowMenu items={items} label={label} />
    </MemoryRouter>,
  );
  return { user, button: () => screen.getByRole('button', { name: label ?? 'Más acciones' }) };
}

const actions = () => {
  const calls = { rename: vi.fn(), copy: vi.fn(), remove: vi.fn(), off: vi.fn() };
  const items: OverflowMenuItem[] = [
    { label: 'Renombrar', onSelect: calls.rename },
    { label: 'Duplicar', onSelect: calls.copy },
    { label: 'Sin uso', onSelect: calls.off, disabled: true },
    { label: 'Borrar', onSelect: calls.remove, danger: true },
  ];
  return { calls, items };
};

describe('OverflowMenu', () => {
  it('is a ⋮ button that opens a menu and moves the focus to the first option', async () => {
    const { items } = actions();
    const { user, button } = setup(items);
    expect(button()).toHaveAttribute('aria-haspopup', 'menu');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(button());
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu', { name: 'Más acciones' });
    expect(button()).toHaveAttribute('aria-controls', menu.id);
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Renombrar', 'Duplicar', 'Sin uso', 'Borrar']);
    expect(screen.getByRole('menuitem', { name: 'Renombrar' })).toHaveFocus();
  });

  it('takes its accessible name from the label', async () => {
    const { items } = actions();
    const { user, button } = setup(items, 'Más acciones de A-101');
    await user.click(button());
    expect(screen.getByRole('menu', { name: 'Más acciones de A-101' })).toBeInTheDocument();
  });

  it('moves with the arrows, Home and End, wraps around and skips a disabled option', async () => {
    const { items } = actions();
    const { user, button } = setup(items);
    await user.click(button());
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Duplicar' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Borrar' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Renombrar' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Borrar' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('menuitem', { name: 'Renombrar' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Borrar' })).toHaveFocus();
  });

  it('opens from the keyboard: down on the first option, up on the last one', async () => {
    const { items } = actions();
    const { user, button } = setup(items);
    button().focus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Borrar' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Renombrar' })).toHaveFocus();
  });

  it('runs the option with Enter or Space, closes and gives the focus back to the button', async () => {
    const { calls, items } = actions();
    const { user, button } = setup(items);
    await user.click(button());
    await user.keyboard('{ArrowDown}{Enter}');
    expect(calls.copy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button()).toHaveFocus();

    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(calls.rename).toHaveBeenCalledTimes(1);
    expect(button()).toHaveFocus();
  });

  it('closes with Escape and gives the focus back to the button', async () => {
    const { calls, items } = actions();
    const { user, button } = setup(items);
    await user.click(button());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(button()).toHaveFocus();
    expect(Object.values(calls).every((call) => call.mock.calls.length === 0)).toBe(true);
  });

  it('closes with a click outside, and with a second click on the button', async () => {
    const { items } = actions();
    const { user, button } = setup(items);
    await user.click(button());
    await user.click(screen.getByText('Fuera'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(button());
    await user.click(button());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('marks a danger option in red, not in amber', async () => {
    const { items } = actions();
    const { user, button } = setup(items);
    await user.click(button());
    expect(screen.getByRole('menuitem', { name: 'Borrar' })).toHaveClass('gw-menu__item--danger');
    expect(screen.getByRole('menuitem', { name: 'Renombrar' })).not.toHaveClass('gw-menu__item--danger');
  });

  it('shows a disabled option that does nothing and keeps the menu open', async () => {
    const { calls, items } = actions();
    const { user, button } = setup(items);
    await user.click(button());
    const off = screen.getByRole('menuitem', { name: 'Sin uso' });
    expect(off).toHaveAttribute('aria-disabled', 'true');
    await user.click(off);
    expect(calls.off).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  it('offers links: a route of the app and a file to download', async () => {
    const { user, button } = setup([
      { label: 'Abrir plano', to: '/projects/p1/pages/pg1' },
      { label: 'Excel', href: '/api/export.xlsx', download: 'cantidades.xlsx' },
      { label: 'Sin hojas', to: '/x', disabled: true },
    ]);
    await user.click(button());
    expect(screen.getByRole('menuitem', { name: 'Abrir plano' })).toHaveAttribute('href', '/projects/p1/pages/pg1');
    const excel = screen.getByRole('menuitem', { name: 'Excel' });
    expect(excel).toHaveAttribute('href', '/api/export.xlsx');
    expect(excel).toHaveAttribute('download', 'cantidades.xlsx');
    // A disabled link is not a link.
    expect(screen.getByRole('menuitem', { name: 'Sin hojas' })).not.toHaveAttribute('href');
  });

  it('keeps its keys from the shortcuts of the page', async () => {
    const { items } = actions();
    const { user, button } = setup(items);
    const pageKeys = vi.fn();
    window.addEventListener('keydown', pageKeys);
    await user.click(button());
    await user.keyboard('{ArrowDown}{Delete}{Backspace}{Home}{Escape}');
    window.removeEventListener('keydown', pageKeys);
    expect(pageKeys).not.toHaveBeenCalled();
  });

  it('closes with Escape from the button when every option is disabled', async () => {
    const { user, button } = setup([{ label: 'Descargar CSV', disabled: true, onSelect: vi.fn() }]);
    await user.click(button());
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(button()).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button()).toHaveFocus();
  });

  it('renders nothing when there is no option', () => {
    setup([false]);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('placeMenu', () => {
  const view = { width: 1000, height: 800 };
  const spacing = { gap: 6, edge: 8 };
  const menu = { width: 220, height: 120 };

  it('opens below the button, aligned with its right edge', () => {
    expect(placeMenu({ top: 100, bottom: 132, left: 500, right: 532 }, menu, view, spacing)).toEqual({ top: 138, left: 312 });
  });

  it('opens upward when there is no room below', () => {
    expect(placeMenu({ top: 700, bottom: 732, left: 500, right: 532 }, menu, view, spacing)).toEqual({ top: 574, left: 312 });
  });

  it('opens to the right of the button when there is no room on the left', () => {
    expect(placeMenu({ top: 100, bottom: 132, left: 20, right: 52 }, menu, view, spacing)).toEqual({ top: 138, left: 20 });
  });

  it('stays inside the window when neither side fits', () => {
    const tall = { width: 220, height: 790 };
    const place = placeMenu({ top: 400, bottom: 432, left: 500, right: 532 }, tall, view, spacing);
    expect(place.top).toBe(8);
  });
});
