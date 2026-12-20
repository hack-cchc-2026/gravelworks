import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CubicacionRevisionDocument } from '../api/cubicacion';
import { AgentNotes } from './AgentNotes';

function docWith(patch: Partial<CubicacionRevisionDocument>): CubicacionRevisionDocument {
  return {
    schema_version: '1.1',
    project: { id: 'p', name: 'P' },
    sources: [],
    summary: { counts: { measured: 0, calculated: 0, estimated: 0, partial: 0, pending: 0 }, limitations: [] },
    items: [],
    evidence: [],
    checks: [],
    open_questions: [],
    feedback_outcomes: [],
    item_list_origin: 'provided_list',
    ...patch,
  };
}

describe('AgentNotes', () => {
  it('says so when the agent left no notes', () => {
    render(<AgentNotes doc={docWith({})} />);
    expect(screen.getByText('Sin observaciones')).toBeInTheDocument();
  });

  it('shows questions, checks, limitations and item-free quality notes', () => {
    render(
      <AgentNotes
        doc={docWith({
          open_questions: ['Confirmar estacionamientos por nivel'],
          checks: ['La ficha indica 108 departamentos'],
          summary: { counts: { measured: 0, calculated: 0, estimated: 0, partial: 0, pending: 0 }, limitations: ['Sin escala calibrada'] },
          sources: [
            { source_id: 's', status: 'partial', path: 'antecedentes/ficha.pdf', revision: null, role: 'supporting_document', limitations: ['Página 3 ilegible'] },
          ],
          quality: { checks: [{ rule: 'R3', severity: 'aviso', message: 'Cobertura incompleta' }] },
        })}
      />,
    );
    expect(screen.getByText('5 observaciones')).toBeInTheDocument();
    expect(screen.getByText('Confirmar estacionamientos por nivel')).toBeInTheDocument();
    expect(screen.getByText('La ficha indica 108 departamentos')).toBeInTheDocument();
    expect(screen.getByText('Sin escala calibrada')).toBeInTheDocument();
    expect(screen.getByText('Página 3 ilegible', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('R3')).toBeInTheDocument();
  });
});
