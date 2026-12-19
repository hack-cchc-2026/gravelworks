import { FilePlus, FileText } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { errorMessage } from '../../api';
import { useLengthUnit } from '../../conditions/store';
import { usePrices } from '../../itemizado/prices';
import { plural } from '../../lib/format';
import { ProjectActions, ProjectNote } from '../../project/ProjectLayout';
import type { Consulta } from '../list';
import { AclaracionCard } from './AclaracionCard';
import { AclaracionForm } from './AclaracionForm';
import { enlaceEffect, sumCost } from './effect';
import { formatSignedMoney } from './format';
import { useAclaraciones } from './store';
import { useAclaracionesData } from './useAclaracionesData';
import './aclaraciones.css';

type Props = {
  projectId: string;
  /** Every consulta of the list, open or resolved: the ones an aclaración can answer. */
  consultas: readonly Consulta[];
};

/**
 * The aclaraciones of the mandante: what each answer changes in the quantities and the cost, with the way back to
 * the answer that caused it. Nothing is applied to a partida without a confirmation.
 */
export function AclaracionesView({ projectId, consultas }: Props) {
  const store = useAclaraciones(projectId);
  const data = useAclaracionesData(projectId);
  const { prices, currency } = usePrices(projectId);
  const unit = useLengthUnit();
  const [params] = useSearchParams();
  const focusId = params.get('aclaracion');
  const [registering, setRegistering] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // The newest answer first.
  const items = [...store.items].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const effects = new Map(items.map((item) => [item.id, item.links.map((link) => enlaceEffect(link, data.conditions, data.totals, prices))]));
  const total = data.ready ? sumCost([...effects.values()].flat()) : null;

  return (
    <>
      <ProjectActions
        compactItems={[{ label: 'Registrar aclaración', icon: <FilePlus aria-hidden="true" />, disabled: registering, onSelect: () => setRegistering(true) }]}
      >
        <button type="button" className="gw-btn gw-btn--primary" onClick={() => setRegistering(true)} disabled={registering}>
          <FilePlus aria-hidden="true" />
          Registrar aclaración
        </button>
      </ProjectActions>

      <ProjectNote>
        <span className="gw-pend__summary">
          {items.length === 0 ? 'No hay aclaraciones.' : plural(items.length, 'aclaración', 'aclaraciones')}
          {items.length > 0 && total !== null && `, ${formatSignedMoney(total, currency)}`}
          {notice && (
            <span role="status" className="gw-pend__notice">
              {' '}
              {notice}
            </span>
          )}
        </span>
      </ProjectNote>

      {data.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(data.error)}</span>
          <button type="button" className="gw-btn" onClick={data.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {registering && (
        <AclaracionForm
          conditions={data.conditions}
          loading={data.isLoading}
          consultas={consultas}
          references={store.items.map((item) => item.reference)}
          unit={unit}
          onCancel={() => setRegistering(false)}
          onSave={(input) => {
            const saved = store.add(input);
            setRegistering(false);
            setNotice(`Aclaración ${saved.reference} registrada.`);
          }}
        />
      )}

      {items.length === 0 && !registering && (
        <div className="gw-card gw-empty">
          <FileText aria-hidden="true" />
          <div>
            <h2>Todavía no hay aclaraciones</h2>
            <p className="gw-muted">
              Cuando el mandante publique una respuesta oficial, regístrala aquí para ver qué cambia en las cantidades y en el costo.
            </p>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <ol className="gw-acl__list" aria-label="Aclaraciones">
          {items.map((item) => (
            <AclaracionCard
              key={item.id}
              projectId={projectId}
              aclaracion={item}
              effects={effects.get(item.id) ?? []}
              currency={currency}
              unit={unit}
              ready={data.ready}
              focused={item.id === focusId}
              onApplied={(id, index, snapshot) => {
                store.markApplied(id, index, snapshot);
                setNotice('Cambio aplicado.');
              }}
              onDelete={(id) => {
                store.remove(id);
                setNotice('Aclaración borrada.');
              }}
            />
          ))}
        </ol>
      )}
    </>
  );
}
