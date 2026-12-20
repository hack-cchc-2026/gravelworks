import { useContext, useEffect, useId, useRef, useState } from 'react';
import { errorMessage } from '../../api/errors';
import type { Page, ScaleRequest } from '../../api/types';
import { useLengthUnit } from '../../conditions/store';
import { useToolStore } from '../toolStore';
import { PlanViewContext } from '../viewContext';
import {
  calibratedRequest,
  calibrateScale,
  canCalibrate,
  type CalibrationUnit,
  distanceProblem,
  type KnownDistance,
  knownFeet,
} from './calibration';
import { paperOf } from './paper';
import { findPreset, PRESET_GROUP_LABEL, PRESET_GROUPS, PRESETS, ratioLabel } from './presets';
import { useSaveScale } from './queries';
import { type ScaleTab, useScaleStore } from './store';

type Props = {
  id: string;
  page: Page;
  /** Gives the focus back to the chip, when it was inside the popover as it closed. */
  onReturnFocus: () => void;
};

const TABS: { tab: ScaleTab; label: string }[] = [
  { tab: 'known', label: 'Conocida' },
  { tab: 'calibrate', label: 'Calibrar' },
];

/** Escape belongs to a field outside the popover (another form of the editor). */
function isOutsideField(target: EventTarget | null, popover: HTMLElement | null): boolean {
  if (!(target instanceof Element)) return false;
  if (popover?.contains(target)) return false;
  return target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null;
}

/**
 * Popover of the scale: a known scale from the list, or a calibration with two
 * clicks on the plan and a known distance. Clicks on the plan do not close it.
 */
export function ScalePopover({ id, page, onReturnFocus }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const tab = useScaleStore((state) => state.tab);
  const setTab = useScaleStore((state) => state.setTab);
  const close = useScaleStore((state) => state.close);
  const save = useSaveScale(page.id);

  const [presetId, setPresetId] = useState<string | null>(() =>
    page.scale ? (findPreset(page.scale.value)?.id ?? null) : null,
  );
  const defaultUnit = useLengthUnit();
  const [unit, setUnit] = useState<CalibrationUnit>(defaultUnit);
  const [meters, setMeters] = useState('');
  const [feet, setFeet] = useState('');
  const [inches, setInches] = useState('');
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  // On a cropped plan a scale from the list is applied only on purpose, knowing it stays unverified (INI-108).
  const [checkedRealSize, setCheckedRealSize] = useState(false);

  const points = useScaleStore((state) => state.points);
  const outside = useScaleStore((state) => state.outside);
  const calibrating = useToolStore((state) => state.tool === 'calibrate');
  const viewReady = useContext(PlanViewContext) !== null;
  const calibrationAvailable = viewReady && canCalibrate(page);

  const distance: KnownDistance = unit === 'm' ? { unit, meters } : { unit, feet, inches };
  const calibrated = calibrationAvailable ? calibrateScale(points, page, knownFeet(distance)) : null;
  const problem = distanceProblem(distance);
  // Until the line has its two points, the popover shrinks to one line so the plan stays visible.
  const strip = tab === 'calibrate' && calibrationAvailable && points.length < 2;

  // Focus goes back to the chip only after a keyboard close: after a click it would light the
  // focus ring on a control the person did not reach with the keyboard.
  const byPointer = useRef(false);
  const trackInput = {
    onPointerDownCapture: () => {
      byPointer.current = true;
    },
    onKeyDownCapture: () => {
      byPointer.current = false;
    },
  };
  const focusInside = () => !byPointer.current && (ref.current?.contains(document.activeElement) ?? false);
  const latestReturnFocus = useRef(onReturnFocus);
  useEffect(() => {
    latestReturnFocus.current = onReturnFocus;
  });

  /** Closes; the focus goes back to the chip if it was in the popover (it would be lost otherwise). */
  function closeKeepingFocus(hadFocus: boolean) {
    close();
    if (hadFocus) latestReturnFocus.current();
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isOutsideField(event.target, ref.current)) return;
      const hadFocus = ref.current?.contains(document.activeElement) ?? false;
      useScaleStore.getState().close();
      if (hadFocus) latestReturnFocus.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function submit(request: ScaleRequest | null, note: string) {
    // Read now: the button is disabled while saving and may lose the focus by then.
    const hadFocus = focusInside();
    save.mutate(request, {
      onSuccess: () => {
        closeKeepingFocus(hadFocus);
        useScaleStore.getState().setNote(note);
      },
    });
  }

  const cancel = () => closeKeepingFocus(focusInside());

  // A plan exported cropped (not A0–A4, Carta, …): «1:100» on that paper gives wrong lengths.
  const paper = paperOf(page);
  const riskyPaper = paper !== null && paper.standard === null;

  function apply() {
    if (tab === 'known') {
      const preset = PRESETS.find((p) => p.id === presetId);
      if (preset) submit({ value: preset.value, custom_value: null, source: 'preset' }, riskyPaper ? 'Escala aplicada sin verificar. Compruébala midiendo una cota' : 'Escala aplicada');
    } else if (calibrated !== null) {
      submit(calibratedRequest(calibrated), 'Escala aplicada');
    }
  }

  const canApply = !save.isPending && (tab === 'known' ? presetId !== null && (!riskyPaper || checkedRealSize) : calibrated !== null);
  const calibratingAttr = tab === 'calibrate' && calibrating ? 'true' : undefined;
  const preset = calibrated !== null ? findPreset(calibrated) : null;

  if (strip) {
    return (
      <div
        ref={ref}
        {...trackInput}
        id={id}
        className="gw-menu gw-menu--end gw-scale__popover gw-scale__popover--strip"
        role="dialog"
        aria-label="Escala de la hoja"
        data-calibrating={calibratingAttr}
      >
        <CalibrationStatus
          count={points.length}
          outside={outside}
          paused={!calibrating}
          onResume={() => useToolStore.getState().setTool('calibrate')}
        />
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={cancel}>
          Cancelar
        </button>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      {...trackInput}
      id={id}
      className="gw-menu gw-menu--end gw-scale__popover"
      role="dialog"
      aria-label="Escala de la hoja"
      data-calibrating={calibratingAttr}
    >
      <div className="gw-segmented gw-scale__tabs" role="tablist" aria-label="Cómo fijar la escala">
        {TABS.map((item) => (
          <button
            key={item.tab}
            type="button"
            role="tab"
            id={`${baseId}-tab-${item.tab}`}
            aria-selected={tab === item.tab}
            aria-controls={`${baseId}-panel`}
            onClick={() => tab !== item.tab && setTab(item.tab)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${tab}`} className="gw-scale__panel">
        {tab === 'known' ? (
          <div className="gw-scale__presets">
            {riskyPaper && paper && (
              <div className="gw-alert gw-alert--warning gw-scale__paper" role="note">
                <span>
                  Este plano mide {paper.widthMm} × {paper.heightMm} mm, que no es un formato de papel estándar. Una escala como 1:100 solo
                  sirve si el PDF está a tamaño real: es más seguro calibrar con una cota del plano.
                </span>
                <button type="button" className="gw-btn gw-btn--sm" onClick={() => setTab('calibrate')}>
                  Calibrar con una cota
                </button>
                <label className="gw-scale__check">
                  <input type="checkbox" checked={checkedRealSize} onChange={(event) => setCheckedRealSize(event.target.checked)} />
                  Aplicarla igual, sin verificar: la compruebo midiendo una cota
                </label>
              </div>
            )}
            {PRESET_GROUPS.map((group) => (
              <fieldset key={group} className="gw-scale__group">
                <legend className="gw-menu__label">{PRESET_GROUP_LABEL[group]}</legend>
                {PRESETS.filter((preset) => preset.group === group).map((preset) => (
                  <label key={preset.id} className="gw-menu__item gw-scale__preset" data-selected={preset.id === presetId || undefined}>
                    <input
                      type="radio"
                      className="gw-sr-only"
                      name={`${baseId}-preset`}
                      value={preset.id}
                      checked={preset.id === presetId}
                      onChange={() => setPresetId(preset.id)}
                    />
                    <span className="gw-scale__preset-label">{preset.label}</span>
                    {group !== 'metric' && <span className="gw-scale__preset-ratio">{ratioLabel(preset.value)}</span>}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        ) : (
          <div className="gw-scale__calibrate">
            {!calibrationAvailable ? (
              <p className="gw-hint">El plano todavía no está listo para calibrar.</p>
            ) : (
              <CalibrationStatus
                count={points.length}
                outside={outside}
                paused={!calibrating}
                onResume={() => useToolStore.getState().setTool('calibrate')}
              />
            )}

            <fieldset className="gw-scale__measure">
              <legend className="gw-label">Medida conocida</legend>
              <div className="gw-segmented gw-scale__units" role="group" aria-label="Unidad de la medida">
                <button type="button" aria-pressed={unit === 'm'} onClick={() => setUnit('m')}>
                  Metros
                </button>
                <button type="button" aria-pressed={unit === 'ft'} onClick={() => setUnit('ft')}>
                  Pies y pulgadas
                </button>
              </div>
              {unit === 'm' ? (
                <div className="gw-scale__inputs">
                  <label className="gw-scale__unitbox">
                    <input
                      className="gw-input gw-input--sm gw-input--num"
                      inputMode="decimal"
                      aria-label="Metros"
                      aria-invalid={problem === 'invalid' || undefined}
                      value={meters}
                      onChange={(event) => setMeters(event.target.value)}
                    />
                    <span aria-hidden="true">m</span>
                  </label>
                </div>
              ) : (
                <div className="gw-scale__inputs">
                  <label className="gw-scale__unitbox">
                    <input
                      className="gw-input gw-input--sm gw-input--num"
                      inputMode="decimal"
                      aria-label="Pies"
                      aria-invalid={problem === 'invalid' || undefined}
                      value={feet}
                      onChange={(event) => setFeet(event.target.value)}
                    />
                    <span aria-hidden="true">pies</span>
                  </label>
                  <label className="gw-scale__unitbox">
                    <input
                      className="gw-input gw-input--sm gw-input--num"
                      inputMode="decimal"
                      aria-label="Pulgadas"
                      aria-invalid={problem !== null || undefined}
                      value={inches}
                      onChange={(event) => setInches(event.target.value)}
                    />
                    <span aria-hidden="true">pulg.</span>
                  </label>
                </div>
              )}
              {problem === 'inches' && <p className="gw-field-error">Las pulgadas tienen que ser menos de 12.</p>}
              {problem === 'invalid' && <p className="gw-field-error">Escribe una medida mayor que 0.</p>}
            </fieldset>

            <p className="gw-scale__result" aria-live="polite">
              {calibrated !== null && (
                <>
                  Escala resultante: <strong className="gw-num">≈ {ratioLabel(calibrated)}</strong>
                  {/* A metric preset label is the ratio itself: no need to repeat it. */}
                  {preset && preset.group !== 'metric' && ` (${preset.label})`}
                </>
              )}
            </p>
          </div>
        )}
      </div>

      {save.isError && (
        <p className="gw-alert gw-scale__error" role="alert">
          {errorMessage(save.error)}
        </p>
      )}

      <div className="gw-scale__footer">
        {confirmingRemoval ? (
          <>
            <span className="gw-scale__confirm">¿Quitar la escala? Longitudes y áreas quedarán sin medir.</span>
            <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => setConfirmingRemoval(false)}>
              No
            </button>
            <button
              type="button"
              className="gw-btn gw-btn--danger-solid gw-btn--sm"
              disabled={save.isPending}
              onClick={() => submit(null, 'Escala quitada')}
            >
              Sí, quitar
            </button>
          </>
        ) : (
          <>
            {page.scale && (
              <button
                type="button"
                className="gw-btn gw-btn--danger gw-btn--sm"
                disabled={save.isPending}
                onClick={() => setConfirmingRemoval(true)}
              >
                Quitar escala
              </button>
            )}
            <span className="gw-scale__spacer" />
            <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={cancel}>
              Cancelar
            </button>
            <button
              type="button"
              className="gw-btn gw-btn--primary gw-btn--sm"
              disabled={!canApply}
              aria-busy={save.isPending || undefined}
              onClick={apply}
            >
              {save.isPending && <span className="gw-spinner" aria-hidden="true" />}
              Aplicar escala
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function CalibrationStatus({
  count,
  outside,
  paused,
  onResume,
}: {
  count: number;
  outside: boolean;
  paused: boolean;
  onResume: () => void;
}) {
  if (paused) {
    return (
      <p className="gw-hint">
        La calibración está en pausa.{' '}
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={onResume}>
          Seguir calibrando
        </button>
      </p>
    );
  }
  const text = outside
    ? 'Ese clic quedó fuera de la hoja y no se cuenta.'
    : count === 0
      ? 'Marca el primer punto en el plano.'
      : count === 1
        ? 'Marca el segundo punto.'
        : 'Línea de calibración lista. Otro clic empieza una nueva.';
  return (
    <p className="gw-hint gw-scale__status" data-tone={outside ? 'warning' : count === 2 ? 'success' : undefined} aria-live="polite">
      {text}
    </p>
  );
}
