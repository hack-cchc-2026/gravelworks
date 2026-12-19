import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PageHeader } from './PageHeader';
import css from './page-header.css?raw';

function renderHeader(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('PageHeader', () => {
  it('shows only the title when nothing else is given', () => {
    const { container } = renderHeader(<PageHeader title="Tablero" />);
    const head = container.firstElementChild!;
    expect(head).toHaveClass('gw-page-header');
    expect(screen.getByRole('heading', { level: 1, name: 'Tablero' })).toHaveClass('gw-page-header__title');
    // No empty part: nothing takes a row or a gap it does not use.
    expect(head.children).toHaveLength(1);
  });

  it('puts the back button on the line of the title', () => {
    renderHeader(<PageHeader title="Edificio" back={{ to: '/projects', label: 'Volver a proyectos' }} />);
    const heading = screen.getByRole('heading', { level: 1, name: 'Edificio' });
    const title = heading.parentElement!;
    expect(title).toHaveClass('gw-backnav', 'gw-page-header__title');
    expect(title.parentElement).toHaveClass('gw-page-header');
    expect(screen.getByRole('link', { name: 'Volver a proyectos' })).toHaveAttribute('href', '/projects');
  });

  it('keeps its parts as direct children, in the order title, navigation, summary, actions', () => {
    const { container } = renderHeader(
      <PageHeader
        title="Proyectos"
        summary="3 proyectos"
        actions={<button type="button">Nuevo proyecto</button>}
        nav={<nav aria-label="Vistas">Mis proyectos</nav>}
        parts={{ nav: { className: 'gw-viewbar', testId: 'nav' }, actions: { testId: 'actions' } }}
      />,
    );
    const head = container.firstElementChild!;
    expect([...head.children].map((child) => child.className)).toEqual([
      'gw-page-header__title',
      'gw-page-header__nav gw-viewbar',
      'gw-page-header__summary gw-muted',
      'gw-page-header__actions',
    ]);
    expect(screen.getByTestId('actions')).toContainElement(screen.getByRole('button', { name: 'Nuevo proyecto' }));
    expect(screen.getByTestId('nav')).toContainElement(screen.getByRole('navigation', { name: 'Vistas' }));
  });

  it('renders empty slots that a layout fills through portals', () => {
    let summary: HTMLDivElement | null = null;
    let actions: HTMLDivElement | null = null;
    renderHeader(
      <PageHeader
        title="Edificio"
        summarySlot={(element) => {
          summary = element;
        }}
        actionsSlot={(element) => {
          actions = element;
        }}
      />,
    );
    expect(summary).toBeInstanceOf(HTMLDivElement);
    expect(summary!).toBeEmptyDOMElement();
    expect(summary!).toHaveAttribute('aria-live', 'polite');
    expect(actions).toBeInstanceOf(HTMLDivElement);
    expect(actions!).toHaveClass('gw-page-header__actions');
  });

  it('puts the aside slot between the summary and the actions, only when it is given', () => {
    let aside: HTMLDivElement | null = null;
    const { container, unmount } = renderHeader(
      <PageHeader
        title="Edificio"
        summary="3 hojas"
        actions={<button type="button">Exportar</button>}
        asideSlot={(element) => {
          aside = element;
        }}
        parts={{ aside: { testId: 'aside' } }}
      />,
    );
    const head = container.querySelector('.gw-page-header')!;
    expect([...head.children].map((child) => child.className)).toEqual([
      'gw-page-header__title',
      'gw-page-header__summary gw-muted',
      'gw-page-header__aside',
      'gw-page-header__actions',
    ]);
    expect(aside).toBe(screen.getByTestId('aside'));
    expect(aside!).toBeEmptyDOMElement();
    unmount();

    const without = renderHeader(<PageHeader title="Edificio" summary="3 hojas" />);
    expect(without.container.querySelector('.gw-page-header__aside')).toBeNull();
  });

  it('never cuts the title or the summary', () => {
    const rule = (selector: string) => css.split('}').find((block) => block.replace(/\/\*[\s\S]*?\*\//g, '').trim().startsWith(`${selector} {`)) ?? '';
    expect(rule('.gw-page-header h1')).toMatch(/white-space:\s*normal/);
    expect(rule('.gw-page-header h1')).not.toMatch(/line-clamp|text-overflow:\s*ellipsis/);
    expect(rule('.gw-page-header__summary')).not.toMatch(/ellipsis|nowrap/);
    // The title track is never narrower than its longest word.
    expect(rule('.gw-page-header')).toMatch(/grid-template-columns: minmax\(min-content, max-content\)/);
  });
});
