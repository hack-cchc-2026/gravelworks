import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paths } from '../app/paths';
import { addDays } from '../gestion/dates';
import { createLocalStorageGestionStore, setGestionStore } from '../gestion/store';
import { ejemplo } from '../gestion/testData';
import type { GestionState } from '../gestion/types';
import { PROJECT_ID, fixtureClient } from '../itemizado/testData';
import { setPendientesStore } from '../pendientes/store';
import { chooseFromMenu } from '../test/menus';
import { renderApp } from '../test/utils';

vi.setConfig({ testTimeout: 90_000 });

const HOY = '2026-12-18';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
  setPendientesStore(null);
  setGestionStore(createLocalStorageGestionStore(localStorage, null));
});
afterEach(() => {
  vi.useRealTimers();
  setGestionStore(null);
});

const saved = (): GestionState => JSON.parse(localStorage.getItem(`gw:gestion:${PROJECT_ID}`) ?? 'null') as GestionState;

function seed(change: (state: GestionState) => GestionState = (state) => state) {
  localStorage.setItem(`gw:gestion:${PROJECT_ID}`, JSON.stringify(change(ejemplo())));
}

async function open() {
  renderApp(paths.gestion(PROJECT_ID), { client: fixtureClient() });
  const section = await screen.findByRole('region', { name: 'Boletas de garantía' });
  return { section: within(section), user: userEvent.setup() };
}

const alertas = () => within(screen.getByRole('region', { name: 'Alertas' }));
const dialog = (name: string) => within(screen.getByRole('dialog', { name }));
const NOMBRE = 'Boleta de seriedad de la oferta N° BG-0041872 (Banco Estado)';

describe('Boletas de garantía, in Gestión', () => {
  it('shows the sample boleta with its bank, amount, dates, extension and documents', async () => {
    seed();
    const { section } = await open();
    expect(section.getByRole('heading', { level: 3, name: NOMBRE })).toBeInTheDocument();
    expect(section.getByRole('combobox', { name: `Estado de ${NOMBRE}` })).toHaveValue('emitida');
    expect(section.getByText('$4.200.000')).toBeInTheDocument();
    expect(section.getByText('Mandante de Edificio Las Araucarias')).toBeInTheDocument();
    expect(section.getByText('Postergación del cierre por aclaración N°3')).toBeInTheDocument();
    expect(section.getByRole('combobox', { name: 'Estado de la extensión Postergación del cierre por aclaración N°3' })).toHaveValue('solicitada');
    expect(section.getByText('Carta de extensión al banco.pdf')).toBeInTheDocument();
    expect(section.getByText(/comisión \$38\.000/)).toBeInTheDocument();
    expect(section.getByText(/No alcanza: vence 5 días antes de la vigencia mínima/)).toBeInTheDocument();
  });

  it('adds its alert to the ones of Gestión', async () => {
    seed();
    await open();
    expect(alertas().getByText(/vence el .* 5 días antes de la vigencia mínima .* La extensión pedida el 17-12-2026 lo corrige cuando el banco la apruebe/)).toBeInTheDocument();
  });

  it('invites to register the boleta while there is none', async () => {
    const { section } = await open();
    expect(section.getByText(/Todavía no hay boletas/)).toBeInTheDocument();
    expect(section.getByRole('button', { name: 'Nueva boleta' })).toBeInTheDocument();
  });

  it('registers a boleta and keeps it, with its state, in the state of Gestión', async () => {
    const { section, user } = await open();
    await user.click(section.getByRole('button', { name: 'Nueva boleta' }));
    const form = dialog('Nueva boleta de garantía');
    await user.selectOptions(form.getByLabelText('Tipo'), 'cumplimiento');
    await user.type(form.getByLabelText('Banco'), 'Banco de Chile');
    await user.type(form.getByLabelText('Número'), '555');
    await user.type(form.getByLabelText('Beneficiario'), 'Mandante');
    await user.selectOptions(form.getByLabelText('Moneda'), 'UF');
    const monto = form.getByLabelText('Monto');
    await user.type(monto, '1.200,5');
    fireEvent.blur(monto);
    fireEvent.change(form.getByLabelText('Vencimiento'), { target: { value: '2027-06-30' } });
    await user.click(form.getByRole('button', { name: 'Guardar' }));

    const [boleta] = saved().boletas;
    expect(boleta).toMatchObject({ tipo: 'cumplimiento', banco: 'Banco de Chile', numero: '555', moneda: 'UF', monto: 1200.5, vencimiento: '2027-06-30', estado: 'por-pedir' });
    expect(section.getByRole('heading', { level: 3, name: 'Boleta de fiel cumplimiento N° 555 (Banco de Chile)' })).toBeInTheDocument();
    expect(section.getByText('UF 1.200,50')).toBeInTheDocument();
  });

  it('asks the amount in a valid way', async () => {
    const { section, user } = await open();
    await user.click(section.getByRole('button', { name: 'Nueva boleta' }));
    const form = dialog('Nueva boleta de garantía');
    const monto = form.getByLabelText('Monto');
    await user.type(monto, 'mucho');
    fireEvent.blur(monto);
    expect(form.getByText('Escribe solo el monto, por ejemplo 4.200.000.')).toBeInTheDocument();
    expect(monto).toHaveAttribute('aria-invalid', 'true');
  });

  it('changes the state of the boleta', async () => {
    seed();
    const { section, user } = await open();
    await user.selectOptions(section.getByRole('combobox', { name: `Estado de ${NOMBRE}` }), 'entregada');
    expect(saved().boletas[0].estado).toBe('entregada');
  });

  it('an approved extension corrects the expiry, and the alert about the validity goes away', async () => {
    seed();
    const { section, user } = await open();
    await user.selectOptions(section.getByRole('combobox', { name: 'Estado de la extensión Postergación del cierre por aclaración N°3' }), 'aprobada');
    expect(saved().boletas[0].extensiones[0].estado).toBe('aprobada');
    expect(section.getByText(/\(extendido, antes /)).toBeInTheDocument();
    expect(section.getByText(/Cumple: vence/)).toBeInTheDocument();
    // The sample has other alerts; none of them is about the boleta any more.
    expect(alertas().queryByText(/vigencia mínima|carta registrada/)).not.toBeInTheDocument();
  });

  it('warns about an approved extension without its letter, and the letter clears it', async () => {
    seed((state) => ({ ...state, boletas: state.boletas.map((boleta) => ({ ...boleta, documentos: boleta.documentos.filter((doc) => doc.tipo !== 'extension'), extensiones: boleta.extensiones.map((item) => ({ ...item, estado: 'aprobada' as const })) })) }));
    const { section, user } = await open();
    expect(alertas().getByText(/no tiene su carta registrada/)).toBeInTheDocument();

    await user.click(section.getByRole('button', { name: 'Registrar documento' }));
    const form = dialog('Registrar documento');
    await user.type(form.getByLabelText('Nombre del archivo'), 'Carta de extensión firmada.pdf');
    await user.selectOptions(form.getByLabelText('Tipo'), 'extension');
    await user.click(form.getByRole('button', { name: 'Guardar' }));
    expect(form.getByText('Elige la extensión a la que pertenece.')).toBeInTheDocument();
    await user.selectOptions(form.getByLabelText('Extensión'), saved().boletas[0].extensiones[0].id);
    await user.click(form.getByRole('button', { name: 'Guardar' }));

    expect(alertas().queryByText(/no tiene su carta registrada/)).not.toBeInTheDocument();
    expect(saved().boletas[0].documentos.at(-1)).toMatchObject({ nombre: 'Carta de extensión firmada.pdf', tipo: 'extension', extensionId: saved().boletas[0].extensiones[0].id });
  });

  it('asks an extension, whose new expiry has to go further than the current one', async () => {
    seed();
    const { section, user } = await open();
    await user.click(section.getByRole('button', { name: 'Pedir extensión' }));
    const form = dialog('Pedir una extensión');
    fireEvent.change(form.getByLabelText('Nuevo vencimiento'), { target: { value: addDays(HOY, 10) } });
    await user.click(form.getByRole('button', { name: 'Guardar' }));
    expect(form.getByText(/Debe ser posterior al vencimiento actual/)).toBeInTheDocument();
    expect(form.getByText(/Escribe el motivo/)).toBeInTheDocument();

    fireEvent.change(form.getByLabelText('Nuevo vencimiento'), { target: { value: addDays(HOY, 120) } });
    await user.type(form.getByLabelText('Motivo'), 'Segunda postergación del cierre');
    const comision = form.getByLabelText('Comisión del banco ($)');
    await user.type(comision, '45.000');
    fireEvent.blur(comision);
    await user.click(form.getByRole('button', { name: 'Guardar' }));

    expect(saved().boletas[0].extensiones).toHaveLength(2);
    expect(saved().boletas[0].extensiones[1]).toMatchObject({ motivo: 'Segunda postergación del cierre', estado: 'solicitada', comision: 45_000, solicitud: HOY, nuevoVencimiento: addDays(HOY, 120) });
  });

  it('alerts a boleta that expires in 15 days or fewer with no extension asked', async () => {
    seed((state) => ({ ...state, boletas: state.boletas.map((boleta) => ({ ...boleta, vigenciaExigida: null, vencimiento: addDays(HOY, 9), extensiones: [], documentos: [] })) }));
    await open();
    expect(alertas().getByText(/vence en 9 días .* y no hay una extensión pedida/)).toBeInTheDocument();
  });

  it('asks before deleting a boleta, an extension or a document, and keeps them when cancelled', async () => {
    seed();
    const { section, user } = await open();

    await chooseFromMenu(user, `Más acciones de ${NOMBRE}`, 'Borrar');
    const confirm = within(screen.getByRole('alertdialog', { name: 'Borrar boleta' }));
    expect(confirm.getByText(/Se borran también sus extensiones/)).toBeInTheDocument();
    await user.click(confirm.getByRole('button', { name: 'Cancelar' }));
    expect(saved()?.boletas ?? ejemplo().boletas).toHaveLength(1);

    await user.click(section.getByRole('button', { name: 'Borrar el documento Boleta BG-0041872 escaneada.pdf' }));
    await user.click(within(screen.getByRole('alertdialog', { name: 'Borrar documento' })).getByRole('button', { name: 'Borrar documento' }));
    expect(saved().boletas[0].documentos.map((doc) => doc.tipo)).toEqual(['solicitud', 'extension']);

    await chooseFromMenu(user, 'Más acciones de la extensión Postergación del cierre por aclaración N°3', 'Borrar');
    await user.click(within(screen.getByRole('alertdialog', { name: 'Borrar extensión' })).getByRole('button', { name: 'Borrar extensión' }));
    // Its letter goes with it.
    expect(saved().boletas[0].extensiones).toEqual([]);
    expect(saved().boletas[0].documentos.map((doc) => doc.tipo)).toEqual(['solicitud']);

    await chooseFromMenu(user, `Más acciones de ${NOMBRE}`, 'Borrar');
    await user.click(within(screen.getByRole('alertdialog', { name: 'Borrar boleta' })).getByRole('button', { name: 'Borrar boleta' }));
    expect(saved().boletas).toEqual([]);
  });
});
