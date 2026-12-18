import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { Toolbar } from './Toolbar';
import { DEFAULT_TOOL, useToolStore } from './toolStore';

beforeEach(() => useToolStore.setState({ tool: DEFAULT_TOOL }));

describe('Toolbar', () => {
  it('offers Seleccionar and Mover, with Seleccionar active at first', () => {
    render(<Toolbar />);
    const toolbar = screen.getByRole('toolbar', { name: 'Herramientas del plano' });
    expect(within(toolbar).getByRole('button', { name: 'Seleccionar' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(toolbar).getByRole('button', { name: 'Mover' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('changes the active tool', async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    await user.click(screen.getByRole('button', { name: 'Mover' }));
    expect(useToolStore.getState().tool).toBe('pan');
    expect(screen.getByRole('button', { name: 'Mover' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Seleccionar' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('follows the store when the tool changes elsewhere, as with Escape', async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    await user.click(screen.getByRole('button', { name: 'Mover' }));
    useToolStore.getState().setTool('select');
    expect(await screen.findByRole('button', { name: 'Seleccionar', pressed: true })).toBeInTheDocument();
  });

  it('leaves room for more controls after the tools', () => {
    render(
      <Toolbar>
        <button type="button">Escala</button>
      </Toolbar>,
    );
    const toolbar = screen.getByRole('toolbar');
    expect(within(toolbar).getByRole('button', { name: 'Escala' })).toBeInTheDocument();
  });
});
