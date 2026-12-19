import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { paths } from '../../app/paths';
import { CambioPorAclaracion } from './CambioPorAclaracion';
import { aclaracionesKey, setAclaracionesStore, type Aclaracion } from './store';

const snapshot = (at: string) => ({ at, from: 6, rows: [] });

const aclaracion = (id: string, reference: string, applied: ReturnType<typeof snapshot> | null): Aclaracion => ({
  id,
  reference,
  date: '2026-12-10',
  text: 't',
  origin: 'otro',
  queryId: null,
  queryLabel: null,
  stillOpen: false,
  links: [{ conditionId: 'c-losa', conditionName: 'Losa', cambio: { kind: 'dimension', column: 'height_in', to: 7.2 }, applied }],
  createdAt: '2026-12-10T00:00:00Z',
});

function show(items: Aclaracion[], conditionId = 'c-losa') {
  localStorage.setItem(aclaracionesKey('p-1'), JSON.stringify({ items }));
  return render(
    <MemoryRouter>
      <CambioPorAclaracion projectId="p-1" conditionId={conditionId} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  setAclaracionesStore(null);
});

describe('CambioPorAclaracion', () => {
  it('says which aclaración changed the partida and links to it', () => {
    show([aclaracion('acl:1', '14', snapshot('2026-12-18T10:00:00Z'))]);
    const link = screen.getByRole('link', { name: 'Cambió por la aclaración N.º 14' });
    expect(link).toHaveAttribute('href', paths.aclaracion('p-1', 'acl:1'));
  });

  it('shows the latest one when several changed it', () => {
    show([aclaracion('acl:1', '14', snapshot('2026-12-18T10:00:00Z')), aclaracion('acl:2', '20', snapshot('2026-12-19T10:00:00Z'))]);
    expect(screen.getByRole('link', { name: 'Cambió por la aclaración N.º 20' })).toBeInTheDocument();
  });

  it('shows nothing for a partida no aclaración changed, or one not applied yet', () => {
    const { container } = show([aclaracion('acl:1', '14', null)]);
    expect(container).toBeEmptyDOMElement();
    const other = show([aclaracion('acl:1', '14', snapshot('2026-12-18T10:00:00Z'))], 'c-otra');
    expect(other.container).toBeEmptyDOMElement();
  });
});
