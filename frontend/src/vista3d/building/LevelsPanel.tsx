import { ArrowDown, ArrowUp, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Condition, Page } from '../../api/types';
import type { PendingReason } from '../geometry';
import { LevelEditor } from './LevelEditor';
import type { BuildingLift, LevelLift } from './liftBuilding';
import { isPlanSheet, levelName, newLevelId, suggestLevels, SUGGESTED_STOREY_M, type UseLevels } from './store';
import type { Level } from './types';
import './building.css';
import { EmptyState } from '../../ui/EmptyState';

const formatM = (value: number) => value.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const PROBLEM_TEXT: Partial<Record<PendingReason, string>> = {
  missing_scale: 'Su hoja no tiene escala: no se levanta.',
  invalid_scale: 'La escala de su hoja no es válida: no se levanta.',
  invalid_dpi: 'La resolución de su hoja no es válida: no se levanta.',
  missing_size: 'No se conoce el tamaño de su hoja: no se levanta.',
};

/** One line about how the level sits in the building. */
/** The partidas of a level, when it does not take them all. */
function partidasText(level: Level, conditions: Condition[]): string {
  if (!level.conditionIds) return '';
  const names = level.conditionIds.map((id) => conditions.find((condition) => condition.id === id)?.name ?? 'una partida borrada');
  return `, solo ${names.join(', ')}`;
}

function statusOf(result: LevelLift | undefined, index: number): string {
  if (!result) return '';
  if (result.missing) return 'Su hoja no está disponible.';
  if (result.problem) return PROBLEM_TEXT[result.problem] ?? 'No se puede levantar.';
  if (result.solids === 0) return 'No tiene nada medido en su zona.';
  if (result.alignment === 'points') return index === 0 ? 'Define el sistema del edificio, con 2 puntos.' : 'Alineado por 2 puntos.';
  if (result.alignment === 'invalid_points') return 'Sus 2 puntos coinciden: queda donde está en su hoja.';
  return index === 0 ? 'Define el sistema del edificio.' : 'Sin 2 puntos: queda donde está en su hoja.';
}

type Props = {
  levelsApi: UseLevels;
  pages: Page[];
  conditions: Condition[];
  building: BuildingLift | null;
  /** Warnings of the model of the building (no roof, a level that floats). */
  warnings: string[];
};

/** «Niveles»: the list of levels of the building, to add, edit, order and suggest. */
export function LevelsPanel({ levelsApi, pages, conditions, building, warnings }: Props) {
  const { levels, update } = levelsApi;
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const pageName = new Map(pages.map((page) => [page.id, page.name]));
  const resultOf = new Map((building?.levels ?? []).map((result) => [result.levelId, result]));
  const suggestion = pages.filter(isPlanSheet);
  const editingIndex = levels.findIndex((level) => level.id === editing);

  function suggest() {
    setConfirming(false);
    update(() => suggestLevels(pages));
  }

  function add() {
    const last = levels[levels.length - 1];
    const level: Level = {
      id: newLevelId(),
      name: levelName(levels.length),
      pageId: last?.pageId ?? suggestion[0]?.id ?? pages[0]?.id ?? '',
      zone: null,
      refs: [],
      elevation: last ? Math.round((last.elevation + SUGGESTED_STOREY_M) * 100) / 100 : 0,
      conditionIds: null,
    };
    update((current) => [...current, level]);
    setEditing(level.id);
  }

  function move(index: number, by: -1 | 1) {
    update((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item);
      return next;
    });
  }

  return (
    <section className="gw-niveles" aria-label="Niveles">
      <div className="gw-card__head gw-niveles__head">
        <h2>Niveles</h2>
        <div className="gw-niveles__actions">
          <button
            type="button"
            className="gw-btn gw-btn--sm"
            disabled={suggestion.length === 0}
            title={suggestion.length === 0 ? 'Ninguna hoja dice «Planta» o «nivel» en su nombre' : `Un nivel por hoja de planta, cada ${formatM(SUGGESTED_STOREY_M)} m`}
            onClick={() => (levels.length > 0 ? setConfirming(true) : suggest())}
          >
            <Sparkles aria-hidden="true" />
            Sugerir niveles
          </button>
          <button type="button" className="gw-btn gw-btn--sm" disabled={pages.length === 0} onClick={add}>
            <Plus aria-hidden="true" />
            Agregar
          </button>
        </div>
      </div>

      {confirming && (
        <div className="gw-niveles__confirm" role="alertdialog" aria-label="Reemplazar los niveles">
          <p className="gw-hint">Los niveles sugeridos reemplazan los {levels.length} que tienes, con sus zonas y puntos.</p>
          <div className="gw-niveles__inline">
            <button type="button" className="gw-btn gw-btn--sm gw-btn--text" onClick={() => setConfirming(false)}>
              Cancelar
            </button>
            <button type="button" className="gw-btn gw-btn--sm" onClick={suggest}>
              Reemplazar
            </button>
          </div>
        </div>
      )}

      {levels.length === 0 ? (
        <EmptyState plain className="gw-niveles__empty">Todavía no hay niveles: sugiere uno por hoja de planta o agrega uno.</EmptyState>
      ) : (
        <ol className="gw-list gw-list--dense gw-niveles__list">
          {levels.map((level, index) => (
            <li key={level.id} className="gw-niveles__item">
              <div className="gw-niveles__row">
                <div className="gw-niveles__text">
                  <span className="gw-list__title">{level.name || 'Sin nombre'}</span>
                  <span className="gw-hint">
                    {pageName.get(level.pageId) ?? 'Hoja que ya no está'}
                    {level.zone ? ', una zona' : ''}
                    {partidasText(level, conditions)} · cota {formatM(level.elevation)} m
                  </span>
                </div>
                <div className="gw-niveles__buttons">
                  <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Subir ${level.name} en la lista`} title="Subir en la lista" disabled={index === 0} onClick={() => move(index, -1)}>
                    <ArrowUp aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="gw-icon-btn gw-icon-btn--sm"
                    aria-label={`Bajar ${level.name} en la lista`}
                    title="Bajar en la lista"
                    disabled={index === levels.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown aria-hidden="true" />
                  </button>
                  <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Editar ${level.name}`} title="Editar: hoja, zona, puntos y cota" onClick={() => setEditing(level.id)}>
                    <Pencil aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="gw-icon-btn gw-icon-btn--sm"
                    aria-label={`Quitar ${level.name}`}
                    title="Quitar el nivel"
                    onClick={() => update((current) => current.filter((item) => item.id !== level.id))}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </div>
              </div>
              <p className="gw-hint gw-vista3d__detail">{statusOf(resultOf.get(level.id), index)}</p>
            </li>
          ))}
        </ol>
      )}

      {warnings.length > 0 && (
        <div className="gw-niveles__warnings" role="note">
          <div className="gw-group-title">Antes de imprimir</div>
          {warnings.map((warning) => (
            <p key={warning} className="gw-hint">
              {warning}
            </p>
          ))}
        </div>
      )}

      {editing && editingIndex >= 0 && (
        <LevelEditor
          level={levels[editingIndex]}
          index={editingIndex}
          levels={levels}
          pages={pages}
          conditions={conditions}
          onClose={() => setEditing(null)}
          onSave={(saved) => {
            update((current) => current.map((item) => (item.id === saved.id ? saved : item)));
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}
