import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider } from '../../api/ApiProvider';
import { createMockClient, MOCK_SEED } from '../../api/mock';
import type { Page } from '../../api/types';
import { RoomsButtons } from './RoomsButtons';
import { RoomsPanel } from './RoomsPanel';
import { resetRoomsUi, useRoomsUi } from './uiStore';

async function setup(override: Partial<Page> = {}) {
  const client = createMockClient({ seed: true });
  const page: Page = { ...(await client.getPage(MOCK_SEED.buildingPageIds[0])), ...override };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiProvider client={client}>
        <RoomsButtons />
        <RoomsPanel page={page} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { page, user: userEvent.setup() };
}

beforeEach(() => {
  localStorage.clear();
  resetRoomsUi();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the rooms buttons', () => {
  it('«Rótulos» starts on and turns the labels off and on', async () => {
    const { user } = await setup();
    const button = screen.getByRole('button', { name: 'Rótulos' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    await user.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(useRoomsUi.getState().labelsOn).toBe(false);
  });

  it('opens and closes the table', async () => {
    const { user } = await setup();
    expect(screen.queryByRole('complementary', { name: 'Cuadro de superficies' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cuadro de superficies' }));
    expect(screen.getByRole('complementary', { name: 'Cuadro de superficies' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cerrar el cuadro' }));
    expect(screen.queryByRole('complementary', { name: 'Cuadro de superficies' })).toBeNull();
  });
});

describe('the table', () => {
  async function open() {
    const result = await setup();
    await result.user.click(screen.getByRole('button', { name: 'Cuadro de superficies' }));
    const panel = screen.getByRole('complementary', { name: 'Cuadro de superficies' });
    // The shapes load from the simulation.
    await waitFor(() => expect(within(panel).getAllByRole('textbox').length).toBeGreaterThan(0));
    return { ...result, panel };
  }

  it('lists the rooms with their area and the total, the doors and the total built', async () => {
    const { panel } = await open();
    const rooms = within(panel).getByRole('region', { name: 'Recintos' });
    expect(within(rooms).getAllByRole('row').length).toBeGreaterThanOrEqual(3);
    expect(within(rooms).getByRole('row', { name: /^Total/ })).toBeInTheDocument();
    const openings = within(panel).getByRole('region', { name: 'Puertas y ventanas' });
    expect(within(openings).getAllByRole('row', { name: /^Puertas/ }).length).toBeGreaterThanOrEqual(1);
    expect(within(panel).getByRole('region', { name: 'Total construido' })).toHaveTextContent(/\d,\d\d\s*m²/);
  });

  it('reads the rooms from the walls and shows the slab apart, without adding it to them', async () => {
    const { panel } = await open();
    expect(within(panel).getByText(/Recintos calculados desde los muros/)).toBeInTheDocument();
    const rooms = within(panel).getByRole('region', { name: 'Recintos' });
    const slab = within(rooms).getByRole('row', { name: /^Superficie de losa/ });
    expect(slab).toHaveTextContent('379,16');
    // The total of the rooms is the inside: it is not the slab's 379,16.
    expect(within(rooms).getByRole('row', { name: /^Total/ })).not.toHaveTextContent('379,16');
    expect(within(panel).getByRole('region', { name: 'Total construido' })).toHaveTextContent('379,16');
  });

  it('says there are no windows instead of leaving the section blank', async () => {
    const { panel } = await open();
    expect(within(panel).getByText('Ninguna ventana marcada en esta hoja.')).toBeInTheDocument();
  });

  it('saves a name when the field loses focus, under gw:recintos:<pageId>', async () => {
    const { panel, page, user } = await open();
    const [field] = within(panel).getAllByRole('textbox');
    await user.click(field);
    await user.type(field, 'Estar comedor');
    // Still being typed: nothing is saved yet.
    expect(localStorage.getItem(`gw:recintos:${page.id}`)).toBeNull();
    await user.tab();
    const saved = JSON.parse(localStorage.getItem(`gw:recintos:${page.id}`) as string) as Record<string, string>;
    expect(Object.values(saved)).toEqual(['Estar comedor']);
    expect(within(panel).getAllByRole('textbox')[0]).toHaveValue('Estar comedor');
  });

  it('gives the name back with Esc', async () => {
    const { panel, page, user } = await open();
    const [field] = within(panel).getAllByRole('textbox');
    await user.click(field);
    await user.type(field, 'Bodega{Escape}');
    expect(localStorage.getItem(`gw:recintos:${page.id}`)).toBeNull();
    expect(within(panel).getAllByRole('textbox')[0]).toHaveValue('');
  });

  it('«Sugerir nombres» numbers the rooms that have none and then rests', async () => {
    const { panel, user } = await open();
    const suggest = within(panel).getByRole('button', { name: 'Sugerir nombres' });
    await user.click(suggest);
    expect(within(panel).getAllByRole('textbox')[0]).toHaveValue('Recinto 1');
    expect(suggest).toBeDisabled();
  });

  it('points at the room of a row on the plan, and again to let go', async () => {
    const { panel, user } = await open();
    const rooms = within(panel).getByRole('region', { name: 'Recintos' });
    const row = within(rooms).getAllByRole('row')[1];
    await user.click(row);
    const id = useRoomsUi.getState().highlightId;
    expect(id).not.toBeNull();
    expect(row).toHaveAttribute('data-selected');
    await user.click(row);
    expect(useRoomsUi.getState().highlightId).toBeNull();
  });

  it('copies the table as text', async () => {
    const { panel, user } = await open();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await user.click(within(panel).getByRole('button', { name: 'Copiar' }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('Cuadro de superficies\t');
    expect(await within(panel).findByText('Cuadro copiado.')).toBeInTheDocument();
  });

  it('says so when the browser does not let it copy', async () => {
    const { panel, user } = await open();
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    await user.click(within(panel).getByRole('button', { name: 'Copiar' }));
    expect(await within(panel).findByText('No se pudo copiar el cuadro.')).toBeInTheDocument();
  });

  it('downloads the CSV', async () => {
    const { panel, user } = await open();
    const create = vi.fn(() => 'blob:cuadro');
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await user.click(within(panel).getByRole('button', { name: 'Descargar CSV' }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('shows «—» and says why when the sheet has no scale', async () => {
    const result = await setup({ scale: null });
    await result.user.click(screen.getByRole('button', { name: 'Cuadro de superficies' }));
    expect(await screen.findByText(/La hoja no tiene escala/)).toBeInTheDocument();
    const total = screen.getByRole('region', { name: 'Total construido' });
    expect(total).toHaveTextContent('—');
  });
});
