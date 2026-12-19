import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api/client';
import { createMockClient, MOCK_SEED } from '../api/mock';
import { paths } from '../app/paths';
import { renderApp } from '../test/utils';

const readBlob = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });

async function openEditor(wrap: (client: ApiClient) => ApiClient = (client) => client) {
  const client = wrap(createMockClient({ seed: true }));
  const user = userEvent.setup();
  const view = renderApp(paths.page(MOCK_SEED.buildingProjectId, MOCK_SEED.buildingPageIds[0]), { client });
  await screen.findByRole('button', { name: (name) => name.startsWith('A-101 Planta piso tipo (rev. A)') });
  await user.click(screen.getByRole('button', { name: 'Exportar' }));
  return { ...view, user };
}

const ifcItem = () => screen.getByRole('menuitem', { name: 'Modelo 3D (IFC)' });

afterEach(() => vi.restoreAllMocks());

describe('Modelo 3D (IFC) in the export menu', () => {
  it('is only offered in the editor', async () => {
    const user = userEvent.setup();
    renderApp(paths.project(MOCK_SEED.buildingProjectId));
    await screen.findByRole('list', { name: 'Hojas' });
    // The sheets keep their exports in the ⋮ of the head: Excel and CSV, no IFC.
    await user.click(within(screen.getByTestId('project-actions')).getByRole('button', { name: 'Más acciones' }));
    expect(screen.getByRole('menuitem', { name: 'Exportar a Excel' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /IFC/ })).not.toBeInTheDocument();
  });

  it('downloads the sheet as <project>-<sheet>.ifc, with the walls, the slab and the columns', async () => {
    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((made: Blob) => {
      blob = made;
      return 'blob:ifc';
    });
    URL.revokeObjectURL = vi.fn();
    let fileName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      fileName = this.download;
    });

    const { user } = await openEditor();
    await waitFor(() => expect(ifcItem()).toHaveAttribute('aria-disabled', 'false'));
    expect(ifcItem()).toHaveAttribute('title', expect.stringContaining('Revit'));
    await user.click(ifcItem());

    await waitFor(() => expect(blob).toBeDefined());
    expect(fileName).toBe('edificio-las-araucarias-a-101-planta-piso-tipo-rev-a.ifc');
    const text = await readBlob(blob as Blob);
    expect(text.startsWith('ISO-10303-21;')).toBe(true);
    expect(text).toContain("FILE_SCHEMA(('IFC4'));");
    expect(text).toContain('=IFCWALL(');
    expect(text).toContain('=IFCSLAB(');
    expect(text).toContain('=IFCCOLUMN(');
    expect(text).toContain("'Edificio Las Araucarias'");
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:ifc'));
  });

  it('is disabled, with the reason, when the sheet has no scale', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { user } = await openEditor((client) => ({
      ...client,
      getTakeoff: async (pageId) => {
        const takeoff = await client.getTakeoff(pageId);
        return { ...takeoff, page: { ...takeoff.page, scale: null } };
      },
    }));
    await waitFor(() => expect(ifcItem()).toHaveAttribute('title', expect.stringContaining('no tiene escala')));
    expect(ifcItem()).toHaveAttribute('aria-disabled', 'true');
    await user.click(ifcItem());
    expect(click).not.toHaveBeenCalled();
  });

  it('is disabled when nothing can be lifted', async () => {
    await openEditor((client) => ({
      ...client,
      getTakeoff: async (pageId) => ({ ...(await client.getTakeoff(pageId)), shapes: [] }),
    }));
    await waitFor(() => expect(ifcItem()).toHaveAttribute('title', 'La hoja no tiene mediciones todavía.'));
    expect(ifcItem()).toHaveAttribute('aria-disabled', 'true');
  });
});
