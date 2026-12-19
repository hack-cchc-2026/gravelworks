import { useId, useState, type FormEvent } from 'react';
import { formatDay } from '../gestion/dates';
import { Modal } from '../gestion/Modal';
import {
  BOLETA_ESTADO_LABEL,
  BOLETA_ESTADOS,
  BOLETA_TIPO_LABEL,
  BOLETA_TIPOS,
  DOCUMENTO_TIPO_LABEL,
  DOCUMENTO_TIPOS,
  EXTENSION_ESTADO_LABEL,
  EXTENSION_ESTADOS,
  type Boleta,
  type Extension,
} from '../gestion/types';
import { AmountField, DateField, DaysField, SelectField, TextField } from './Fields';
import type { BoletaValues, DocumentoValues, ExtensionValues } from './model';
import { emptyBoleta } from './model';

const options = <T extends string>(values: readonly T[], labels: Record<T, string>) => values.map((value) => ({ value, label: labels[value] }));

type FormShellProps = { title: string; id: string; onClose: () => void; onSubmit: (event: FormEvent) => void; children: React.ReactNode };

function FormShell({ title, id, onClose, onSubmit, children }: FormShellProps) {
  return (
    <Modal
      title={title}
      wide
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form={id} className="gw-btn gw-btn--primary">
            Guardar
          </button>
        </>
      }
    >
      <form id={id} className="gw-gest__form" onSubmit={onSubmit} noValidate>
        {children}
      </form>
    </Modal>
  );
}

/** Creates or edits a boleta. The dates can be written as the bases and the bank write them (a day, or days from a date). */
export function BoletaForm({ inicial, onSave, onClose }: { inicial: Boleta | null; onSave: (values: BoletaValues) => void; onClose: () => void }) {
  const id = useId();
  const [values, setValues] = useState<BoletaValues>(() => {
    const { id: _id, extensiones: _e, documentos: _d, ...rest } = inicial ?? { id: '', ...emptyBoleta(), extensiones: [], documentos: [] };
    return rest;
  });
  const set = <K extends keyof BoletaValues>(key: K, value: BoletaValues[K]) => setValues((current) => ({ ...current, [key]: value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave({ ...values, banco: values.banco.trim(), numero: values.numero.trim(), beneficiario: values.beneficiario.trim() });
  }

  return (
    <FormShell title={inicial ? 'Editar boleta' : 'Nueva boleta de garantía'} id={id} onClose={onClose} onSubmit={submit}>
      <div className="gw-gest__form-row">
        <SelectField label="Tipo" value={values.tipo} options={options(BOLETA_TIPOS, BOLETA_TIPO_LABEL)} onChange={(tipo) => set('tipo', tipo)} />
        <SelectField label="Estado" value={values.estado} options={options(BOLETA_ESTADOS, BOLETA_ESTADO_LABEL)} onChange={(estado) => set('estado', estado)} />
      </div>
      <div className="gw-gest__form-row">
        <TextField label="Banco" value={values.banco} onChange={(banco) => set('banco', banco)} />
        <TextField label="Número" value={values.numero} onChange={(numero) => set('numero', numero)} />
      </div>
      <TextField label="Beneficiario" value={values.beneficiario} onChange={(beneficiario) => set('beneficiario', beneficiario)} hint="Quien recibe la boleta: el mandante de la obra." />
      <div className="gw-gest__form-row">
        <AmountField label="Monto" value={values.monto} currency={values.moneda} onChange={(monto) => set('monto', monto)} />
        <SelectField label="Moneda" value={values.moneda} options={[{ value: 'CLP', label: 'Pesos ($)' }, { value: 'UF', label: 'UF' }]} onChange={(moneda) => set('moneda', moneda)} />
      </div>
      <div className="gw-gest__form-row">
        <DateField label="Fecha de emisión" value={values.emision} onChange={(emision) => set('emision', emision)} />
        <DateField label="Vencimiento" value={values.vencimiento} onChange={(vencimiento) => set('vencimiento', vencimiento)} hint="O deja vacío y escribe la duración." />
        <DaysField label="Duración (días desde la emisión)" value={values.duracion} onChange={(duracion) => set('duracion', duracion)} />
      </div>
      <div className="gw-gest__form-row">
        <DateField label="Vigencia mínima exigida" value={values.vigenciaMinima} onChange={(vigenciaMinima) => set('vigenciaMinima', vigenciaMinima)} hint="Fecha hasta la que las bases piden que esté vigente." />
        <DaysField label="O días después del cierre" value={values.vigenciaExigida} onChange={(vigenciaExigida) => set('vigenciaExigida', vigenciaExigida)} hint="Se usa si no escribes la fecha." />
      </div>
    </FormShell>
  );
}

/** Asks the bank to move the expiry. The new expiry must be after the current one. */
export function ExtensionForm({
  inicial,
  vencimientoActual,
  onSave,
  onClose,
  hoy,
}: {
  inicial: Extension | null;
  /** The expiry before this extension, to check the new one goes further. */
  vencimientoActual: string | null;
  hoy: string;
  onSave: (values: ExtensionValues) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [values, setValues] = useState<ExtensionValues>({
    solicitud: inicial?.solicitud ?? hoy,
    nuevoVencimiento: inicial?.nuevoVencimiento ?? null,
    motivo: inicial?.motivo ?? '',
    estado: inicial?.estado ?? 'solicitada',
    comision: inicial?.comision ?? null,
  });
  const [tried, setTried] = useState(false);
  const set = <K extends keyof ExtensionValues>(key: K, value: ExtensionValues[K]) => setValues((current) => ({ ...current, [key]: value }));

  const errors = {
    nuevoVencimiento:
      values.nuevoVencimiento === null
        ? 'Falta el nuevo vencimiento.'
        : vencimientoActual !== null && values.nuevoVencimiento <= vencimientoActual
          ? `Debe ser posterior al vencimiento actual (${formatDay(vencimientoActual)}).`
          : '',
    motivo: values.motivo.trim() === '' ? 'Escribe el motivo, por ejemplo «Postergación del cierre por aclaración N°3».' : '',
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (Object.values(errors).some((error) => error !== '')) return;
    onSave({ ...values, motivo: values.motivo.trim() });
  }

  return (
    <FormShell title={inicial ? 'Editar extensión' : 'Pedir una extensión'} id={id} onClose={onClose} onSubmit={submit}>
      <div className="gw-gest__form-row">
        <DateField label="Fecha de solicitud" value={values.solicitud} onChange={(solicitud) => set('solicitud', solicitud)} />
        <DateField label="Nuevo vencimiento" value={values.nuevoVencimiento} onChange={(day) => set('nuevoVencimiento', day)} error={tried ? errors.nuevoVencimiento : undefined} />
      </div>
      <TextField label="Motivo" value={values.motivo} onChange={(motivo) => set('motivo', motivo)} error={tried ? errors.motivo : undefined} />
      <div className="gw-gest__form-row">
        <SelectField label="Estado" value={values.estado} options={options(EXTENSION_ESTADOS, EXTENSION_ESTADO_LABEL)} onChange={(estado) => set('estado', estado)} />
        <AmountField label="Comisión del banco ($)" value={values.comision} currency="CLP" onChange={(comision) => set('comision', comision)} />
      </div>
    </FormShell>
  );
}

/** Records a supporting file: its name, what it is and its date. Nothing is uploaded. */
export function DocumentoForm({
  extensiones,
  hoy,
  onSave,
  onClose,
}: {
  extensiones: readonly Extension[];
  hoy: string;
  onSave: (values: DocumentoValues) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [values, setValues] = useState<DocumentoValues>({ nombre: '', tipo: 'solicitud', fecha: hoy, extensionId: null });
  const [tried, setTried] = useState(false);
  const set = <K extends keyof DocumentoValues>(key: K, value: DocumentoValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const conExtension = values.tipo === 'extension';

  const errors = {
    nombre: values.nombre.trim() === '' ? 'Escribe el nombre del archivo.' : '',
    extensionId: conExtension && values.extensionId === null ? 'Elige la extensión a la que pertenece.' : '',
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (Object.values(errors).some((error) => error !== '')) return;
    onSave({ ...values, nombre: values.nombre.trim(), extensionId: conExtension ? values.extensionId : null });
  }

  const extensionOptions = [{ value: '', label: 'Elige una extensión' }, ...extensiones.map((item) => ({ value: item.id, label: `${formatDay(item.nuevoVencimiento) || 'Sin fecha'}: ${item.motivo}` }))];

  return (
    <FormShell title="Registrar documento" id={id} onClose={onClose} onSubmit={submit}>
      <TextField label="Nombre del archivo" value={values.nombre} onChange={(nombre) => set('nombre', nombre)} error={tried ? errors.nombre : undefined} hint="Solo se registra el nombre: el archivo no se sube." />
      <div className="gw-gest__form-row">
        <SelectField label="Tipo" value={values.tipo} options={options(DOCUMENTO_TIPOS, DOCUMENTO_TIPO_LABEL)} onChange={(tipo) => set('tipo', tipo)} />
        <DateField label="Fecha" value={values.fecha} onChange={(fecha) => set('fecha', fecha)} />
      </div>
      {conExtension && (
        <SelectField
          label="Extensión"
          value={values.extensionId ?? ''}
          options={extensionOptions}
          onChange={(extensionId) => set('extensionId', extensionId === '' ? null : extensionId)}
          error={tried ? errors.extensionId : undefined}
        />
      )}
    </FormShell>
  );
}

