import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '../../api/client';
import { createMockClient } from '../../api/mock';
import type { Page, Shape } from '../../api/types';
import { paths } from '../../app/paths';
import { renderApp } from '../../test/utils';
import { CONDITIONS, MURO_SHAPE, PILAR_SHAPE, PROJECT_ID, RADIER_SHAPE, makePage } from '../fixtures';
import type { Solid } from '../geometry';

// jsdom has no WebGL: the scene is replaced by an empty div.
vi.mock('../Vista3DScene', () => ({ Vista3DScene: (props: { solids: Solid[] }) => <div data-testid="escena" data-solids={props.solids.length} /> }));

const downloads = vi.hoisted(() => ({ files: [] as { name: string; blob: Blob }[] }));
vi.mock('../recording', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../recording')>()),
  downloadBlob: (blob: Blob, name: string) => {
    downloads.files.push({ name, blob });
  },
}));

const OK = makePage({ id: 'pg-ok', name: 'A-101', page_number: 1 });
const NO_SCALE = makePage({ id: 'pg-sin-escala', name: 'A-102', page_number: 2, scale: null });
const PAGES: Page[] = [OK, NO_SCALE];
const shapes = (page: Page): Shape[] => [MURO_SHAPE, RADIER_SHAPE, PILAR_SHAPE].map((shape) => ({ ...shape, page_id: page.id }));

function client(): ApiClient {
  return {
    ...createMockClient(),
    getProject: async () => ({ id: PROJECT_ID, name: 'Edificio Pudahuel', created_at: '2026-12-18T15:00:00Z' }),
    listPages: async () => structuredClone(PAGES),
    listConditions: async () => structuredClone(CONDITIONS),
    getTakeoff: async (pageId) => {
      const page = PAGES.find((item) => item.id === pageId) as Page;
      return { page, shapes: shapes(page), measurements: [] };
    },
  };
}

const bytesOf = (blob: Blob) =>
  new Promise<Uint8Array>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(blob);
  });

afterEach(() => {
  downloads.files.length = 0;
});

describe('Maqueta imprimible in the 3D view', () => {
  it('downloads the STL from the button and the 3MF from the ⋮, named with the scale', async () => {
    const user = userEvent.setup();
    renderApp(paths.vista3d(PROJECT_ID), { client: client() });
    const head = await screen.findByTestId('project-actions');
    const stl = await within(head).findByRole('button', { name: 'Maqueta imprimible (STL)' });
    await waitFor(() => expect(stl).toHaveAttribute('aria-disabled', 'false'));
    expect(stl).toHaveAttribute('title', expect.stringContaining('1:'));

    await user.click(stl);
    expect(downloads.files).toHaveLength(1);
    expect(downloads.files[0].name).toMatch(/^edificio-pudahuel-a-101-maqueta-1-\d+\.stl$/);
    const bytes = await bytesOf(downloads.files[0].blob);
    const triangles = new DataView(bytes.buffer).getUint32(80, true);
    expect(bytes.byteLength).toBe(84 + 50 * triangles);
    expect((await within(head).findByRole('status')).textContent?.length).toBeLessThanOrEqual(45);

    await user.click(within(head).getByRole('button', { name: 'Más acciones' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Maqueta imprimible (3MF)' }));
    expect(downloads.files[1].name).toMatch(/-maqueta-1-\d+\.3mf$/);
    const zip = await bytesOf(downloads.files[1].blob);
    expect([...zip.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });

  it('is disabled with its reason when the sheet has no scale, and downloads nothing', async () => {
    const user = userEvent.setup();
    renderApp(paths.vista3d(PROJECT_ID), { client: client() });
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Hoja' }), 'pg-sin-escala');
    const stl = await within(await screen.findByTestId('project-actions')).findByRole('button', { name: 'Maqueta imprimible (STL)' });
    await waitFor(() => expect(stl).toHaveAttribute('title', expect.stringContaining('no tiene escala')));
    expect(stl).toHaveAttribute('aria-disabled', 'true');
    await user.click(stl);
    expect(downloads.files).toEqual([]);
  });
});
