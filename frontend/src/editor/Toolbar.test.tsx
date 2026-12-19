import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { Toolbar } from './Toolbar';
import { DEFAULT_TOOL, useToolStore } from './toolStore';

beforeEach(() => useToolStore.setState({ tool: DEFAULT_TOOL }));

describe('Toolbar', () => {
  it('offers Seleccionar, active at first, and no hand: the plan pans by dragging', () => {
    render(<Toolbar />);
    const toolbar = screen.getByRole('toolbar', { name: 'Herramientas del plano' });
    expect(within(toolbar).getByRole('button', { name: 'Seleccionar' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(toolbar).queryByRole('button', { name: 'Mover' })).not.toBeInTheDocument();
  });

  it('goes back to Seleccionar, and follows the store when the tool changes elsewhere', async () => {
    const user = userEvent.setup();
    render(<Toolbar />);
    act(() => useToolStore.getState().setTool('line'));
    expect(await screen.findByRole('button', { name: 'Seleccionar', pressed: false })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Seleccionar' }));
    expect(useToolStore.getState().tool).toBe('select');
    expect(screen.getByRole('button', { name: 'Seleccionar' })).toHaveAttribute('aria-pressed', 'true');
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
