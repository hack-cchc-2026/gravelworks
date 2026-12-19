import { Building2, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useInmobiliariaView } from '../assistant/views/inmobiliaria';
import { useCartera, ESTADO_LABEL } from '../cartera/store';
import { flujoContractOf } from '../flujo/contract';
import { useFlujoParams } from '../flujo/store';
import { useBudgetTotal } from '../flujo/useContract';
import { formatDay, todayDay } from '../gestion/dates';
import { ConfirmDelete } from '../gestion/Modal';
import { ProjectActions, ProjectFilters, ProjectNote } from '../project/ProjectLayout';
import { OverflowMenu, type OverflowMenuItem } from '../ui/OverflowMenu';
import { CadenaView } from './CadenaView';
import { editarSupuestos } from './acciones';
import { Figure } from './common';
import { millones, percentText } from './format';
import { CrearCadenaDialog, SupuestosDialog } from './dialogos';
import { indicadores } from './model';
import { PagosView } from './PagosView';
import { PostventaView } from './PostventaView';
import { useCadena } from './store';
import { isVista, VISTAS, type Vista } from './vistas';
import { VentasView } from './VentasView';
import './inmobiliaria.css';

/**
 * The project in «modo inmobiliaria»: the value chain of the mandante from the award of the construction to the after-sale.
 * Four views in one tab, chosen with `?vista=`. The chain is kept in the browser, per project, and is created from the study
 * that was awarded.
 */
export function InmobiliariaScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useInmobiliariaView(projectId));
  const { cadena, set, update, remove } = useCadena(projectId);
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<'crear' | 'supuestos' | 'quitar' | null>(null);
  const today = todayDay();
  const vista = isVista(params.get('vista')) ? (params.get('vista') as Vista) : 'cadena';

  const menu: OverflowMenuItem[] = [
    { label: 'Supuestos', icon: <SlidersHorizontal aria-hidden="true" />, title: 'Valor de la UF, anticipo, retención y años de garantía', onSelect: () => setDialog('supuestos') },
    { label: 'Quitar la cadena', icon: <Trash2 aria-hidden="true" />, title: 'Borra la cadena de este proyecto', danger: true, onSelect: () => setDialog('quitar') },
  ];

  if (cadena === null) {
    return (
      <div className="gw-inm">
        <SinCadena projectId={projectId} onCrear={() => setDialog('crear')} />
        {dialog === 'crear' && <CrearDesdeEstudio projectId={projectId} onCreate={(next) => { set(next); setDialog(null); }} onClose={() => setDialog(null)} />}
      </div>
    );
  }

  const datos = indicadores(cadena, today);
  const costoPct = datos.costo.porcentaje;
  return (
    <div className="gw-inm">
      <ProjectActions compactItems={menu}>
        <OverflowMenu items={menu} />
      </ProjectActions>
      <ProjectNote>
        Adjudicada el {formatDay(cadena.adjudicacion.fecha)} a {cadena.adjudicacion.contratista}
      </ProjectNote>

      <div className="gw-inm__figures" aria-label="Indicadores de la cadena">
        <Figure label="Avance de la cadena" value={percentText(datos.cadena.porcentaje)} note={`${datos.cadena.hechos} de ${datos.cadena.total} hitos`} />
        <Figure
          label="Desviación de costo"
          value={costoPct === null ? 'Sin presupuesto' : `${costoPct > 0 ? '+' : ''}${percentText(costoPct, 1)}`}
          bar={
            datos.costo.presupuestado > 0
              ? {
                  share: (datos.costo.proyectado / datos.costo.presupuestado) * 100,
                  label: 'Costo proyectado sobre el presupuestado',
                  left: { label: 'Proyectado', value: millones(datos.costo.proyectado) },
                  right: { label: 'Presupuestado', value: millones(datos.costo.presupuestado) },
                }
              : undefined
          }
          note={datos.costo.presupuestado > 0 ? undefined : 'Carga el presupuesto de cada etapa'}
          tone={costoPct !== null && costoPct > 5 ? 'danger' : undefined}
        />
        <Figure
          label="Desviación de plazo"
          value={datos.plazo.atrasoDias > 0 ? `${datos.plazo.atrasoDias} días de atraso` : 'En plazo'}
          note={`Término contractual ${formatDay(datos.plazo.finContractual)}`}
          tone={datos.plazo.atrasoDias > 0 ? 'warning' : 'success'}
        />
        <Figure
          label="Margen proyectado"
          value={datos.margen ? percentText(datos.margen.porcentaje, 1) : 'Faltan las unidades'}
          note={datos.margen ? `${millones(datos.margen.margen)} sobre ${millones(datos.margen.ingresos)}` : 'Agrégalas en Ventas'}
          tone={datos.margen && datos.margen.margen < 0 ? 'danger' : undefined}
        />
      </div>

      <ProjectFilters>
        <div className="gw-segmented gw-inm__views" role="group" aria-label="Vistas de la cadena de valor">
          {VISTAS.map((item) => (
            <button key={item.id} type="button" aria-pressed={item.id === vista} onClick={() => setParams(item.id === 'cadena' ? {} : { vista: item.id }, { replace: true })}>
              {item.label}
            </button>
          ))}
        </div>
      </ProjectFilters>

      {vista === 'cadena' && <CadenaView cadena={cadena} today={today} change={update} />}
      {vista === 'pagos' && <PagosView cadena={cadena} today={today} change={update} />}
      {vista === 'ventas' && <VentasView cadena={cadena} today={today} change={update} />}
      {vista === 'postventa' && <PostventaView cadena={cadena} today={today} change={update} />}

      {dialog === 'supuestos' && (
        <SupuestosDialog
          supuestos={cadena.supuestos}
          onClose={() => setDialog(null)}
          onSave={(next) => {
            update((current) => editarSupuestos(current, next));
            setDialog(null);
          }}
        />
      )}
      {dialog === 'quitar' && (
        <ConfirmDelete
          title="Quitar la cadena"
          message="Se borran los hitos, los estados de pago, las unidades y los reclamos de este proyecto. El estudio de la constructora no cambia."
          action="Quitar cadena"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            remove();
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}

/** The dialog of creation with what the study of the constructora already has. */
function CrearDesdeEstudio({ projectId, onCreate, onClose }: { projectId: string; onCreate: Parameters<typeof CrearCadenaDialog>[0]['onCreate']; onClose: () => void }) {
  const { offer, currency } = useBudgetTotal(projectId);
  const { params } = useFlujoParams(projectId);
  const { projects } = useCartera();
  const contract = flujoContractOf(offer, params);
  return <CrearCadenaDialog estudio={{ monto: contract.amount, currency: contract.fromBudget ? currency : 'CLP', fromBudget: contract.fromBudget, plazoMeses: params.months, adjudicada: projects[projectId]?.estado === 'adjudicada' }} onCreate={onCreate} onClose={onClose} />;
}

function SinCadena({ projectId, onCrear }: { projectId: string; onCrear: () => void }) {
  const { projects } = useCartera();
  const estado = projects[projectId]?.estado;
  return (
    <div className="gw-card gw-empty">
      <Building2 aria-hidden="true" />
      <div>
        <h2>Esta obra aún no tiene cadena de valor</h2>
        <p className="gw-muted">
          La cadena sigue el proyecto desde que se adjudica la construcción hasta la postventa: contrato y garantías, inicio de obra, estados de pago, ventas, recepción, escrituras y garantías legales. Parte con el presupuesto y el
          plazo que ya estudió la constructora.
        </p>
        <p className="gw-muted">{estado === 'adjudicada' ? 'El estudio figura como Adjudicada.' : `El estudio figura como ${ESTADO_LABEL[estado ?? 'estudio']}.`}</p>
      </div>
      <button type="button" className="gw-btn gw-btn--primary" onClick={onCrear}>
        Crear cadena desde la adjudicación
      </button>
    </div>
  );
}
