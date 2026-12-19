import { paths } from '../../app/paths';
import { diffDays, formatDay, todayDay, type Day } from '../../gestion/dates';
import { millones, percentText } from '../../inmobiliaria/format';
import {
  avanceFinanciero,
  avanceFisico,
  garantias,
  indicadores,
  leerHito,
  ordenesPendientes,
  resumirPagos,
  resumirVentas,
} from '../../inmobiliaria/model';
import { useCadena } from '../../inmobiliaria/store';
import { ETAPA_LABEL, type Cadena } from '../../inmobiliaria/types';
import type { ViewAgentContext } from '../viewAgent/types';
import { bullets, link, plural, say } from './shared';

export type InmobiliariaData = { projectId: string; cadena: Cadena | null; today: Day };

const decimal = (value: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(value);

export function buildInmobiliariaView({ projectId, cadena, today }: InmobiliariaData): ViewAgentContext {
  const here = link('Ir a Cadena de valor', paths.inmobiliaria(projectId));
  const empty = () => say('Este proyecto todavía no tiene una cadena de valor. Créala desde el estudio adjudicado y respondo con sus datos.', here);
  return {
    id: 'inmobiliaria',
    name: 'Cadena de valor',
    projectId,
    questions: [
      {
        id: 'hitos-atrasados',
        label: '¿Qué hitos están atrasados?',
        match: [['hitos', 'atrasados'], ['hito', 'atrasado'], ['atrasos'], ['atrasado'], ['que', 'esta', 'atrasado']],
        answer: () => {
          if (cadena === null) return empty();
          const late = cadena.hitos.flatMap((hito) => {
            const reading = leerHito(hito, today);
            return reading.vista === 'atrasado' ? [{ hito, days: reading.atrasoDias }] : [];
          });
          if (late.length === 0) return say(`Ningún hito está atrasado a hoy: ${cadena.hitos.filter((hito) => hito.estado === 'cumplido').length} de ${cadena.hitos.length} están cumplidos.`, here);
          late.sort((a, b) => b.days - a.days);
          return say(
            `**${plural(late.length, 'hito atrasado', 'hitos atrasados')}**, el más antiguo primero:\n\n${bullets(
              late.map(({ hito, days }) => `${hito.titulo} (${ETAPA_LABEL[hito.etapa]}): ${plural(days, 'día', 'días')} de atraso, plan ${formatDay(hito.plan)}${hito.responsable ? `, responsable ${hito.responsable}` : ''}`),
            )}`,
            here,
          );
        },
      },
      {
        id: 'costo-plazo',
        label: '¿Cómo van el costo, el plazo y el margen?',
        match: [['costo', 'plazo'], ['desviacion'], ['margen'], ['presupuestado'], ['cuanto', 'cuesta'], ['como', 'va']],
        answer: () => {
          if (cadena === null) return empty();
          const data = indicadores(cadena, today);
          const cost = data.costo;
          const costText =
            cost.porcentaje === null
              ? 'Todavía no hay presupuesto por etapa para comparar el costo.'
              : `El costo proyectado es ${millones(cost.proyectado)} contra ${millones(cost.presupuestado)} presupuestados: ${cost.diferencia > 0 ? `${millones(cost.diferencia)} sobre el presupuesto` : cost.diferencia < 0 ? `${millones(-cost.diferencia)} bajo el presupuesto` : 'justo en el presupuesto'} (${percentText(cost.porcentaje, 1)}).`;
          const termText = data.plazo.atrasoDias > 0 ? `El plazo lleva ${plural(data.plazo.atrasoDias, 'día', 'días')} de atraso; el término contractual es ${formatDay(data.plazo.finContractual)}.` : `El plazo va sin atraso; el término contractual es ${formatDay(data.plazo.finContractual)}.`;
          const marginText = data.margen
            ? `El margen proyectado es ${millones(data.margen.margen)}, ${percentText(data.margen.porcentaje, 1)} de ${millones(data.margen.ingresos)} de ingresos.`
            : 'No calculo el margen porque faltan las unidades en Ventas.';
          return say(`${costText}\n\n${termText}\n\n${marginText}`, here);
        },
      },
      {
        id: 'estados-de-pago',
        label: '¿Qué pagos y órdenes de cambio esperan respuesta?',
        match: [['estados', 'pago'], ['estado', 'pago'], ['ordenes', 'cambio'], ['orden', 'cambio'], ['pagos', 'pendientes'], ['retencion'], ['anticipo']],
        answer: () => {
          if (cadena === null) return empty();
          const to = link('Ir a Pagos', paths.inmobiliaria(projectId, 'pagos'));
          const pending = ordenesPendientes(cadena);
          const unpaid = resumirPagos(cadena).lineas.filter((line) => line.pago.estado === 'aprobado');
          const lines = [
            ...pending.map((orden) => `Orden de cambio N° ${orden.numero}: ${orden.descripcion || 'sin descripción'}, ${millones(orden.monto)} y ${plural(orden.plazoDias, 'día', 'días')} de plazo`),
            ...unpaid.map((line) => `Estado de pago N° ${line.pago.numero} aprobado y sin pagar, ${millones(line.neto)} netos, desde el ${formatDay(line.pago.fecha)}${diffDays(line.pago.fecha, today) > 30 ? ' (más de 30 días)' : ''}`),
          ];
          const physical = avanceFisico(cadena);
          const financial = avanceFinanciero(cadena);
          const gap = financial - physical > 5 ? `\n\nCuidado: se ha certificado el ${decimal(financial)} % del contrato y la obra avanza el ${decimal(physical)} %.` : '';
          if (lines.length === 0) return say(`No hay órdenes de cambio ni estados de pago aprobados esperando.${gap}`, to);
          return say(`**${plural(lines.length, 'cosa espera', 'cosas esperan')} tu respuesta**:\n\n${bullets(lines)}${gap}`, to);
        },
      },
      {
        id: 'unidades-por-vender',
        label: '¿Cuántas unidades faltan por vender?',
        match: [['unidades', 'vender'], ['unidades', 'disponibles'], ['cuantas', 'unidades'], ['ventas'], ['promesadas'], ['por', 'vender']],
        answer: () => {
          if (cadena === null) return empty();
          const to = link('Ir a Ventas', paths.inmobiliaria(projectId, 'ventas'));
          if (cadena.unidades.length === 0) return say('Todavía no hay unidades cargadas. Agrégalas en Ventas para saber cuántas faltan por vender.', to);
          const sales = resumirVentas(cadena);
          const available = sales.unidades - sales.promesadas - sales.escrituradas - sales.entregadas;
          return say(
            `Quedan **${plural(available, 'unidad disponible', 'unidades disponibles')}** de ${sales.unidades}. Hay ${sales.promesadas} promesadas, ${sales.escrituradas} escrituradas y ${sales.entregadas} entregadas: ${percentText(sales.porcentajePromesado)} de las unidades ya tiene promesa o más.`,
            to,
          );
        },
      },
      {
        id: 'garantias',
        label: '¿Cuándo vencen las garantías legales?',
        match: [['garantias'], ['garantia'], ['postventa'], ['reclamos'], ['cuando', 'vencen']],
        answer: () => {
          if (cadena === null) return empty();
          const to = link('Ir a Postventa', paths.inmobiliaria(projectId, 'postventa'));
          const list = garantias(cadena, today);
          const text = list.map((item) => {
            if (item.vence === null) return `${item.label}: ${plural(item.anos, 'año', 'años')} desde ${item.desde}, que todavía no tiene fecha`;
            const state = item.estado === 'vencida' ? 'venció' : item.estado === 'por-vencer' ? 'está por vencer, el' : 'vence el';
            return `${item.label}: ${state} ${formatDay(item.vence)}`;
          });
          const open = cadena.reclamos.filter((reclamo) => !reclamo.cierre).length;
          const claims = open > 0 ? `\n\nHay ${plural(open, 'reclamo abierto', 'reclamos abiertos')}.` : '';
          return say(`${bullets(text)}${claims}`, to);
        },
      },
    ],
  };
}

export function useInmobiliariaView(projectId: string): ViewAgentContext {
  const { cadena } = useCadena(projectId);
  return buildInmobiliariaView({ projectId, cadena, today: todayDay() });
}
