import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Page } from '../api/types';
import { resetScaleStore, useScaleStore } from '../editor/scale/store';
import { SheetChip, sheetNameParts } from './SheetChip';

function page(overrides: Partial<Page> = {}): Page {
  return {
    id: 'p1',
    project_id: 'pr1',
    page_number: 1,
    name: 'A-101 Planta piso tipo (rev. B)',
    status: 'ready',
    width_px: 7200,
    height_px: 4800,
    dpi: 150,
    scale: { value: 12 / 100, custom_value: null, source: 'preset' },
    image_url: '/api/pages/p1/image',
    ...overrides,
  };
}

beforeEach(() => resetScaleStore());

describe('sheetNameParts', () => {
  it('reads the code at the start of the name and the revision in brackets', () => {
    expect(sheetNameParts('A-101 Planta piso tipo (rev. B)')).toEqual({ code: 'A-101', revision: 'rev. B' });
    expect(sheetNameParts('E-201 Planta de fundaciones')).toEqual({ code: 'E-201', revision: null });
  });

  it('uses the whole name when it does not start with a code', () => {
    expect(sheetNameParts('Planta general')).toEqual({ code: 'Planta general', revision: null });
  });
});

describe('SheetChip', () => {
  it('shows the code and the scale, and opens the details of the sheet', async () => {
    const user = userEvent.setup();
    render(<SheetChip page={page()} />);
    const chip = screen.getByRole('button', { name: 'A-101 Planta piso tipo (rev. B) · 1:100' });
    expect(chip).toHaveTextContent('A-101 · 1:100');
    expect(chip).toHaveAttribute('aria-expanded', 'false');

    await user.click(chip);
    expect(chip).toHaveAttribute('aria-expanded', 'true');
    const details = screen.getByRole('dialog', { name: 'Datos de la hoja' });
    expect(chip).toHaveAttribute('aria-controls', details.id);
    expect(details).toHaveTextContent('A-101 Planta piso tipo (rev. B)');
    expect(details).toHaveTextContent('Revisiónrev. B');
    expect(details).toHaveTextContent('Escala1:100');
    expect(details).toHaveTextContent('EstadoLista');
  });

  it('closes with Esc and gives the focus back to the chip', async () => {
    const user = userEvent.setup();
    render(<SheetChip page={page()} />);
    const chip = screen.getByRole('button', { name: /^A-101/ });
    await user.click(chip);
    await user.tab();
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cambiar escala' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(chip).toHaveFocus();
  });

  it('closes on a click outside', async () => {
    const user = userEvent.setup();
    render(
      <>
        <SheetChip page={page()} />
        <p>fuera</p>
      </>,
    );
    await user.click(screen.getByRole('button', { name: /^A-101/ }));
    await user.click(screen.getByText('fuera'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says «sin escala» without one, and its action opens the scale of the plan', async () => {
    const user = userEvent.setup();
    render(<SheetChip page={page({ name: 'A-102 Planta de techumbre', scale: null, status: 'pending' })} />);
    const chip = screen.getByRole('button', { name: 'A-102 Planta de techumbre · sin escala' });
    expect(chip).toHaveTextContent('A-102 · sin escala');
    await user.click(chip);
    const details = screen.getByRole('dialog');
    expect(details).not.toHaveTextContent('Revisión');
    expect(details).toHaveTextContent('EscalaSin escala');
    expect(details).toHaveTextContent('EstadoProcesando');
    await user.click(within(details).getByRole('button', { name: 'Fijar escala' }));
    expect(useScaleStore.getState().open).toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
