import { ArrowUpFromLine, Bird, Box, Columns2, File as FileIcon, Focus, Layers, PenLine, Trees, Video, X } from 'lucide-react';
import { useCallback, useMemo, useState, type CSSProperties } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useApi } from '../api/context';
import { useProject } from '../api/queries';
import type { Condition, Measurement, Page } from '../api/types';
import { paths } from '../app/paths';
import { useCompactBar } from '../app/useMediaQuery';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { plural } from '../lib/format';
import { NOT_MEASURED, formatQuantityValue } from '../lib/quantities';
import type { OverflowMenuItem } from '../ui/OverflowMenu';
import { isMeasuredPiece } from './closure';
import { COMPARE_BIRD_REASON, COMPARE_RECORD_REASON, compareBlocker, type PixelRect } from './compare';
import { DEFAULT_THICKNESS_M, SHEET_REASONS, type Pending, type PendingReason, type Solid, type SolidFlag } from './geometry';
import { canRecordCanvas, downloadBlob, recordingFileName, RECORD_SECONDS } from './recording';
import { PlanCompare } from './PlanCompare';
import { classifyStages, LAST_STAGE, STAGE_LABEL, STAGES, type Stage } from './stages';
import { StageBar } from './StageBar';
import { useVista3D } from './useVista3D';
import { MaquetaActions } from './maqueta/MaquetaActions';
import { buildingWarnings, maquetaLiftOf, shortWarning } from './building/buildingMaqueta';
import { LevelsPanel } from './building/LevelsPanel';
import { ModeSwitch, type ViewMode } from './building/ModeSwitch';
import { useLevels } from './building/store';
import { buildingMeasurements, useBuilding } from './building/useBuilding';
import { Vista3DScene } from './Vista3DScene';
import './vista3d.css';

/** The stage state is kept per sheet; the building is one more key. */
const BUILDING_STAGE_KEY = 'edificio';

const REASON_TEXT: Record<PendingReason, string> = {
  missing_scale: 'La hoja no tiene escala.',
  invalid_scale: 'La escala de la hoja no es válida.',
  invalid_dpi: 'La resolución de la hoja no es válida.',
  missing_size: 'No se conoce el tamaño de la hoja.',
  missing_height: 'Falta el alto de la partida: se dibuja plana.',
  missing_thickness: 'Falta el espesor de la partida: se dibuja plana.',
  invalid_geometry: 'Hay formas medidas que no se pueden levantar.',
};

const FLAG_TEXT: Record<SolidFlag, string> = {
  default_thickness: `Espesor supuesto de ${Math.round(DEFAULT_THICKNESS_M * 100)} cm.`,
  marker: 'Marcador sin medidas.',
  flat: 'Dibujada plana.',
  slope_ignored: 'Su pendiente no se dibuja.',
};

const PIECE_WORD = {
  wall: ['tramo', 'tramos'],
  slab: ['losa', 'losas'],
  box: ['pieza', 'piezas'],
} as const;

/**
 * What a partida lifted on this sheet: how many pieces and which flags they carry. Only measured pieces are counted:
 * the glass and lintels the closed model adds to a window or a door are not pieces of the partida.
 */
function describeSolids(solids: Solid[]): string {
  const pieces = solids.filter(isMeasuredPiece);
  // A door is a count item, even when it is drawn as a leaf.
  const [singular, pluralForm] = PIECE_WORD[pieces[0].role === 'door' ? 'box' : pieces[0].kind];
  const flags = new Set(solids.flatMap((solid) => solid.flags));
  return [plural(pieces.length, singular, pluralForm) + '.', ...[...flags].map((flag) => FLAG_TEXT[flag])].join(' ');
}

/** The first quantity of the partida, as the backend measured it on this sheet. */
function totalOf(condition: Condition, measurements: Measurement[]): { value: string; unit: string | null } | null {
  const spec = condition.quantities[0];
  if (!spec) return null;
  const found = measurements.find((m) => m.condition_id === condition.id && m.qkey === `${spec.type}.${spec.uom}`);
  if (!found || found.value === null) return { value: NOT_MEASURED, unit: null };
  return { value: formatQuantityValue(found.value, spec.uom), unit: UOM_LABEL[spec.uom] ?? spec.uom };
}

/**
 * 3D view of one sheet: what was measured, standing at the height or thickness of its partida. It is not a model
 * generated from the plan. A partida without a dimension is never invented: it is drawn flat or left out, and listed.
 */
export function Vista3DScreen() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const api = useApi();
  const view = useVista3D(projectId);
  const compact = useCompactBar();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [showFloor, setShowFloor] = useState(true);
  const [recenter, setRecenter] = useState(0);
  const [rise, setRise] = useState(0);
  const [stageState, setStageState] = useState<{ pageId: string; stage: Stage }>({ pageId: '', stage: LAST_STAGE });
  const [bird, setBird] = useState(false);
  const [diorama, setDiorama] = useState(false);
  const [compare, setCompare] = useState(false);
  const [planRect, setPlanRect] = useState<PixelRect | null>(null);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);
  // «?vista=edificio» opens the building, so a link can show it.
  const [search, setSearch] = useSearchParams();
  const mode: ViewMode = search.get('vista') === 'edificio' ? 'edificio' : 'hoja';
  const levelsApi = useLevels(projectId);
  const isBuilding = mode === 'edificio';
  const building = useBuilding(levelsApi.levels, view.conditions, isBuilding);
  const { page } = view;
  // What the scene shows: the chosen sheet, or every level of the building.
  const lift = isBuilding ? building.lift : view.lift;
  // The maqueta reads the building without the levels left out; kept between renders so it is built once per change.
  const maquetaLift = useMemo(() => building.lift && maquetaLiftOf(building.lift), [building.lift]);
  const warnings = isBuilding && building.lift ? buildingWarnings(building.lift) : [];
  const measurements = isBuilding ? buildingMeasurements(view.conditions, levelsApi.levels, building.takeoffs) : view.measurements;
  // Every sheet, and the building, opens on the last stage, with the whole model standing.
  const stageKey = isBuilding ? BUILDING_STAGE_KEY : (page?.id ?? '');
  const stage = stageKey && stageState.pageId === stageKey ? stageState.stage : LAST_STAGE;
  const stageOfCondition = useMemo(() => classifyStages(view.conditions), [view.conditions]);
  const chooseStage = useCallback((next: Stage) => setStageState({ pageId: stageKey, stage: next }), [stageKey]);
  const canRecord = canRecordCanvas();
  const projectName = project.data?.name;
  // The scene is gone when the sheet has nothing to lift: so is any recording of it.
  const isRecording = recording && !!lift && lift.solids.length > 0;
  // The plan can be laid over the model only when the sheet has an image and a scale (that is, a size in meters).
  const planImage = page ? api.pageImageUrl(page) : null;
  const compareReason = isBuilding
    ? 'En el modo Edificio no hay una sola hoja con la que comparar.'
    : compareBlocker(planImage, lift?.sheet ?? null, failedImage !== null && failedImage === planImage);
  const comparing = compare && compareReason === null;

  if (recording && !isRecording) setRecording(false);

  const startRecording = () => {
    setCompare(false);
    setRecordError(null);
    setElapsed(0);
    setRecording(true);
  };
  const onRecorded = useCallback(
    (video: Blob) => {
      downloadBlob(video, recordingFileName(projectName));
      setRecording(false);
    },
    [projectName],
  );
  const onRecordError = useCallback((message: string) => {
    setRecordError(message);
    setRecording(false);
  }, []);
  const selectPage = (pageId: string) => {
    setRecording(false);
    setCompare(false);
    setPlanRect(null);
    view.selectPage(pageId);
  };
  const changeMode = (next: ViewMode) => {
    setRecording(false);
    setSearch(next === 'edificio' ? { vista: 'edificio' } : {}, { replace: true });
  };

  const conditionById = new Map(view.conditions.map((condition) => [condition.id, condition]));
  const colors = Object.fromEntries(view.conditions.map((condition) => [condition.id, condition.color]));
  const solidsByCondition = new Map<string, Solid[]>();
  for (const solid of lift?.solids ?? []) {
    solidsByCondition.set(solid.conditionId, [...(solidsByCondition.get(solid.conditionId) ?? []), solid]);
  }
  const rows = view.conditions.filter((condition) => solidsByCondition.has(condition.id));
  const stageCounts = Object.fromEntries(STAGES.map((candidate) => [candidate, rows.filter((condition) => stageOfCondition[condition.id] === candidate).length])) as Record<Stage, number>;
  const visibleSolids = (lift?.solids ?? []).filter((solid) => !hidden.has(solid.conditionId));

  function toggle(conditionId: string) {
    setHidden((current) => {
      const next = new Set(current);
      if (!next.delete(conditionId)) next.add(conditionId);
      return next;
    });
  }

  const centre = () => {
    setBird(false);
    setRecenter((count) => count + 1);
  };
  const recordTitle = comparing
    ? COMPARE_RECORD_REASON
    : canRecord
    ? `Gira la cámara alrededor del modelo durante ${RECORD_SECONDS} segundos y descarga el video`
    : 'Este navegador no puede grabar video del lienzo. Prueba con Chrome, Edge o Firefox.';
  // On a phone the floating bar keeps one row of icons; the rest of its controls go into the ⋮ of the project head:
  // these before the printable model, the sheets after it (the shown one disabled), so many sheets push nothing out.
  const barItems: OverflowMenuItem[] =
    page && lift && lift.solids.length > 0
      ? [
          { label: 'Abrir en el editor', icon: <PenLine aria-hidden="true" />, title: `Medir ${page.name} en el editor`, to: paths.page(projectId, page.id) },
          {
            label: showFloor ? 'Ocultar el plano de piso' : 'Mostrar el plano de piso',
            icon: <Layers aria-hidden="true" />,
            title: diorama ? 'En el modo maqueta el terreno reemplaza al plano de piso' : undefined,
            disabled: diorama,
            onSelect: () => setShowFloor((on) => !on),
          },
          {
            label: diorama ? 'Apagar el modo maqueta' : 'Activar el modo maqueta',
            icon: <Trees aria-hidden="true" />,
            title: 'Agrega terreno, veredas, calle, árboles y sombras de sol, con colores de maqueta',
            disabled: isRecording,
            onSelect: () => setDiorama((on) => !on),
          },
          ...(isRecording
            ? []
            : [{ label: 'Grabar recorrido', icon: <Video aria-hidden="true" />, title: recordTitle, disabled: !canRecord || comparing, onSelect: startRecording }]),
        ]
      : [];
  const sheetItems: OverflowMenuItem[] =
    page && lift && lift.solids.length > 0
      ? view.pages.map((sheet) => ({
          key: sheet.id,
          label: `Hoja ${sheet.name}`,
          icon: <FileIcon aria-hidden="true" />,
          title: sheet.id === page.id ? 'Es la hoja que estás viendo' : `Ver la hoja ${sheet.name} en 3D`,
          disabled: sheet.id === page.id,
          onSelect: () => selectPage(sheet.id),
        }))
      : [];

  if (project.isError) {
    return (
      <div className="gw-page">
        <div className="gw-alert" role="alert">
          <span>{errorMessage(project.error)}</span>
          <Link to={paths.projects()} className="gw-btn">
            Volver a proyectos
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="gw-vista3d">
      {page && (
        <MaquetaActions
          lift={isBuilding ? maquetaLift : lift}
          hidden={hidden}
          projectName={projectName}
          sheetName={isBuilding ? 'Edificio' : page.name}
          warning={warnings.length > 0 ? { short: shortWarning(building.lift), detail: warnings.join(' ') } : null}
          barItems={barItems}
          sheetItems={sheetItems}
        />
      )}
      {(view.error ?? (isBuilding ? building.error : null)) !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(view.error ?? building.error)}</span>
          <button
            type="button"
            className="gw-btn"
            onClick={() => {
              view.refetch();
              building.refetch();
            }}
          >
            Reintentar
          </button>
        </div>
      )}

      {view.isLoading && (
        <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando la vista 3D">
          <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
        </div>
      )}

      {!view.isLoading && view.error === null && view.pages.length === 0 && (
        <div className="gw-card gw-empty">
          <Box aria-hidden="true" />
          <div>
            <h2>Todavía no hay hojas para ver en 3D</h2>
            <p className="gw-muted">Sube un plano y mide en él: aquí aparece lo medido en volumen.</p>
          </div>
          <Link to={paths.project(projectId)} className="gw-btn">
            Ver las hojas
          </Link>
        </div>
      )}

      {page && (
        <>
          {!isBuilding && lift && lift.solids.length === 0 && !view.isLoading && (
            <>
              <div className="gw-vista3d__bar">
                <ModeSwitch mode={mode} onChange={changeMode} />
                <span className="gw-vista3d__sep" aria-hidden="true" />
                <SheetSelect pages={view.pages} pageId={page.id} onSelect={selectPage} />
              </div>
              <NothingToLift page={page} projectId={projectId} pending={lift.pending} shapeCount={view.shapeCount} />
            </>
          )}

          {(isBuilding || (lift && lift.solids.length > 0)) && (
            <div className="gw-vista3d__layout">
              <div className="gw-card gw-vista3d__stage">
                <div className="gw-vista3d__view">
                {lift && lift.solids.length > 0 ? (
                <div className="gw-vista3d__canvas" role="img" aria-label={isBuilding ? 'Vista 3D del edificio' : `Vista 3D de la hoja ${page.name}`}>
                  <Vista3DScene
                    solids={visibleSolids}
                    colors={colors}
                    sheet={lift.sheet}
                    bounds={lift.bounds}
                    showFloor={showFloor && !isBuilding}
                    floorImage={isBuilding ? null : api.pageImageUrl(page)}
                    recenter={recenter}
                    riseKey={`${page.id}:${rise}`}
                    stage={stage}
                    stages={stageOfCondition}
                    onStage={chooseStage}
                    still={comparing}
                    bird={bird}
                    diorama={diorama}
                    compare={comparing}
                    onCompareRect={setPlanRect}
                    recording={isRecording}
                    onElapsed={setElapsed}
                    onRecorded={onRecorded}
                    onRecordError={onRecordError}
                  />
                </div>
                ) : (
                  <div className="gw-vista3d__canvas gw-vista3d__canvas--empty" role="status">
                    <p className="gw-muted">
                      {building.isLoading
                        ? 'Cargando los niveles.'
                        : levelsApi.levels.length === 0
                          ? 'Arma los niveles del edificio en el panel «Niveles»: una hoja de planta por nivel, con su cota.'
                          : 'Los niveles no tienen nada medido que levantar. Revisa sus hojas y zonas en el panel «Niveles».'}
                    </p>
                  </div>
                )}
                {comparing && planImage && <PlanCompare image={planImage} rect={planRect} onImageError={() => setFailedImage(planImage)} />}
                </div>
                <div className="gw-vista3d__float">
                  {compact ? (
                  <div className="gw-vista3d__float-row gw-vista3d__float-row--compact">
                    <button type="button" className="gw-icon-btn gw-icon-btn--sm" onClick={centre} aria-label="Centrar" title="Volver al encuadre inicial">
                      <Focus aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="gw-icon-btn gw-icon-btn--sm"
                      aria-label="Vista de pájaro"
                      aria-pressed={bird}
                      disabled={isRecording || comparing}
                      onClick={() => setBird((on) => !on)}
                      title={comparing ? COMPARE_BIRD_REASON : 'Vista aérea en tres cuartos, con fondo liso, para tomar la captura'}
                    >
                      <Bird aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="gw-icon-btn gw-icon-btn--sm"
                      aria-label="Comparar con el plano"
                      aria-pressed={comparing}
                      disabled={compareReason !== null || isRecording}
                      onClick={() => setCompare((on) => !on)}
                      title={compareReason ?? (isRecording ? 'No se puede comparar mientras se graba el recorrido' : 'Pone la cámara sobre la hoja y superpone el plano al modelo, con un divisor que arrastras')}
                    >
                      <Columns2 aria-hidden="true" />
                    </button>
                    {isRecording && (
                      <>
                        <span className="gw-vista3d__sep" aria-hidden="true" />
                        <span className="gw-vista3d__rec" role="status">
                          <span className="gw-vista3d__rec-dot" aria-hidden="true" />
                          <span className="gw-sr-only">Grabando, {RECORD_SECONDS} s</span>
                          <span className="gw-vista3d__rec-count">
                            {elapsed} / {RECORD_SECONDS} s
                          </span>
                        </span>
                        <button
                          type="button"
                          className="gw-icon-btn gw-icon-btn--sm"
                          onClick={() => setRecording(false)}
                          aria-label="Cancelar"
                          title="Cortar la grabación y no descargar nada"
                        >
                          <X aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                  ) : (
                  <>
                  <div className="gw-vista3d__float-row">
                    <ModeSwitch mode={mode} onChange={changeMode} />
                    <span className="gw-vista3d__sep" aria-hidden="true" />
                    {!isBuilding && (
                      <>
                        <SheetSelect pages={view.pages} pageId={page.id} onSelect={selectPage} />
                        <Link to={paths.page(projectId, page.id)} className="gw-btn gw-btn--sm" title={`Medir ${page.name} en el editor`}>
                          <PenLine aria-hidden="true" />
                          <span className="gw-vista3d__wide-label">Abrir en el editor</span>
                        </Link>
                        <span className="gw-vista3d__sep" aria-hidden="true" />
                      </>
                    )}
                    <label className="gw-vista3d__check">
                      <input
                        type="checkbox"
                        checked={showFloor && !isBuilding}
                        disabled={diorama || isBuilding}
                        title={
                          isBuilding
                            ? 'En el modo Edificio no hay una sola hoja bajo el modelo'
                            : diorama
                              ? 'En el modo maqueta el terreno reemplaza al plano de piso'
                              : undefined
                        }
                        onChange={(event) => setShowFloor(event.target.checked)}
                      />
                      Plano de piso
                    </label>
                    <span className="gw-vista3d__sep" aria-hidden="true" />
                    <button
                      type="button"
                      className="gw-btn gw-btn--sm"
                      onClick={() => {
                        setBird(false);
                        setRecenter((count) => count + 1);
                      }}
                      title="Volver al encuadre inicial"
                    >
                      <Focus aria-hidden="true" />
                      Centrar
                    </button>
                    <button
                      type="button"
                      className="gw-btn gw-btn--sm"
                      disabled={isRecording || comparing}
                      onClick={() => {
                        setBird(false);
                        chooseStage(LAST_STAGE);
                        setRise((count) => count + 1);
                      }}
                      title={
                        comparing
                          ? 'No se puede levantar mientras comparas con el plano. Apaga la comparación.'
                          : 'Vuelve a levantar el modelo desde el plano: primero las losas, luego los muros y al final las piezas'
                      }
                    >
                      <ArrowUpFromLine aria-hidden="true" />
                      Levantar desde el plano
                    </button>
                  </div>
                  <div className="gw-vista3d__float-row">
                    <button
                      type="button"
                      className="gw-btn gw-btn--sm"
                      aria-pressed={bird}
                      disabled={isRecording || comparing}
                      onClick={() => setBird((on) => !on)}
                      title={comparing ? COMPARE_BIRD_REASON : 'Vista aérea en tres cuartos, con fondo liso, para tomar la captura'}
                    >
                      <Bird aria-hidden="true" />
                      Vista de pájaro
                    </button>
                    <span className="gw-vista3d__sep" aria-hidden="true" />
                    <label className="gw-vista3d__check" title="Agrega terreno, veredas, calle, árboles y sombras de sol, con colores de maqueta">
                      <input type="checkbox" role="switch" checked={diorama} disabled={isRecording} onChange={(event) => setDiorama(event.target.checked)} />
                      Modo maqueta
                    </label>
                    <span className="gw-vista3d__sep" aria-hidden="true" />
                    <label
                      className="gw-vista3d__check"
                      title={
                        compareReason ??
                        (isRecording
                          ? 'No se puede comparar mientras se graba el recorrido'
                          : 'Pone la cámara sobre la hoja y superpone el plano al modelo, con un divisor que arrastras')
                      }
                    >
                      <input
                        type="checkbox"
                        role="switch"
                        checked={comparing}
                        disabled={compareReason !== null || isRecording}
                        onChange={(event) => {
                          // The plan is compared with the whole model: the stage goes back to the last one.
                          if (event.target.checked) chooseStage(LAST_STAGE);
                          setCompare(event.target.checked);
                        }}
                      />
                      Comparar con el plano
                    </label>
                    <span className="gw-vista3d__sep" aria-hidden="true" />
                    {isRecording ? (
                      <>
                        <span className="gw-vista3d__rec" role="status">
                          <span className="gw-vista3d__rec-dot" aria-hidden="true" />
                          Grabando, {RECORD_SECONDS} s
                          <span className="gw-vista3d__rec-count">
                            {elapsed} / {RECORD_SECONDS} s
                          </span>
                        </span>
                        <button type="button" className="gw-btn gw-btn--sm" onClick={() => setRecording(false)} title="Cortar la grabación y no descargar nada">
                          <X aria-hidden="true" />
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="gw-btn gw-btn--sm"
                        disabled={!canRecord || comparing}
                        onClick={startRecording}
                        title={
                          comparing
                            ? COMPARE_RECORD_REASON
                            : canRecord
                            ? `Gira la cámara alrededor del modelo durante ${RECORD_SECONDS} segundos y descarga el video`
                            : 'Este navegador no puede grabar video del lienzo. Prueba con Chrome, Edge o Firefox.'
                        }
                      >
                        <Video aria-hidden="true" />
                        Grabar recorrido
                      </button>
                    )}
                  </div>
                  </>
                  )}
                </div>
                <StageBar
                  stage={stage}
                  onSelect={chooseStage}
                  counts={stageCounts}
                  disabledReason={
                    isRecording
                      ? 'No se puede cambiar de etapa mientras se graba el recorrido.'
                      : comparing
                        ? 'No se puede cambiar de etapa mientras se compara con el plano.'
                        : null
                  }
                />
                {comparing && (
                  <p className="gw-hint gw-vista3d__help" role="status">
                    Arrastra el divisor: plano a la izquierda, modelo a la derecha. Para grabar, levantar o usar la vista de pájaro, apaga la comparación.
                  </p>
                )}
                {compareReason !== null && !isBuilding && (
                  <p className="gw-hint gw-vista3d__help">No se puede comparar con el plano: {compareReason}</p>
                )}
                {recordError && (
                  <p className="gw-hint gw-vista3d__help" role="alert">
                    {recordError}
                  </p>
                )}
                {!comparing && (
                <p className="gw-hint gw-vista3d__help">
                  {isBuilding
                    ? 'Muestra lo que mediste en cada nivel, apilado a su cota. No es un modelo generado a partir de los planos.'
                    : 'Muestra lo que mediste en el plano, a su escala. No es un modelo generado a partir del plano.'}{' '}
                  Arrastra para girar, rueda para acercar, botón derecho para desplazar.
                </p>
                )}
              </div>

              <aside className="gw-card gw-vista3d__side" aria-label={isBuilding ? 'Niveles y partidas del edificio' : 'Partidas de la hoja'}>
                {isBuilding && <LevelsPanel levelsApi={levelsApi} pages={view.pages} conditions={view.conditions} building={building.lift} warnings={warnings} />}
                <div className="gw-card__head">
                  <h2>Partidas</h2>
                </div>
                <ul className="gw-list gw-list--dense">
                  {rows.map((condition) => {
                    const total = totalOf(condition, measurements);
                    const solids = solidsByCondition.get(condition.id) ?? [];
                    return (
                      <li key={condition.id}>
                        <label className="gw-list__row gw-vista3d__row gw-vista3d__item">
                          <input
                            type="checkbox"
                            checked={!hidden.has(condition.id)}
                            onChange={() => toggle(condition.id)}
                            aria-label={`Mostrar ${condition.name}`}
                          />
                          <span className="gw-swatch" style={{ '--swatch': condition.color } as CSSProperties} />
                          <span className="gw-list__title">{condition.name}</span>
                          {total && (
                            <span className="gw-chip">
                              <span className="gw-chip__value">{total.value}</span>
                              {total.unit && <span className="gw-chip__unit">{total.unit}</span>}
                            </span>
                          )}
                          <span className="gw-hint gw-vista3d__detail">
                            {describeSolids(solids)}
                            <span className="gw-vista3d__stage-tag"> Etapa: {STAGE_LABEL[stageOfCondition[condition.id] ?? LAST_STAGE]}.</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>

                {isBuilding && rows.length > 0 && (
                  <p className="gw-hint gw-vista3d__detail">
                    Totales del backend por hoja. Una hoja repetida en varios niveles se suma una vez por nivel; una hoja partida en zonas, una sola vez.
                  </p>
                )}
                {lift && lift.pending.length > 0 && (
                  <PendingList pending={lift.pending} conditionById={conditionById} projectId={projectId} pageId={isBuilding ? undefined : page.id} />
                )}
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SheetSelect({ pages, pageId, onSelect }: { pages: Page[]; pageId: string; onSelect: (pageId: string) => void }) {
  return (
    <select className="gw-select gw-vista3d__select" aria-label="Hoja" title="Hoja" value={pageId} onChange={(event) => onSelect(event.target.value)}>
      {pages.map((sheet) => (
        <option key={sheet.id} value={sheet.id}>
          {sheet.name}
        </option>
      ))}
    </select>
  );
}

function PendingList({
  pending,
  conditionById,
  projectId,
  pageId,
}: {
  pending: Pending[];
  conditionById: Map<string, Condition>;
  projectId: string;
  /** The sheet to open; none in the building, whose partidas come from several. */
  pageId?: string;
}) {
  return (
    <div className="gw-vista3d__pending">
      <div className="gw-group-title">No se pudo levantar</div>
      <ul className="gw-list gw-list--dense">
        {pending.map((item) => (
          <li key={`${item.conditionId}|${item.reason}`}>
            <div className="gw-list__row gw-vista3d__row gw-vista3d__item gw-vista3d__item--pending">
              <span className="gw-swatch" style={{ '--swatch': conditionById.get(item.conditionId)?.color } as CSSProperties} />
              <span className="gw-list__title">{item.name}</span>
              <p className="gw-hint gw-vista3d__detail">{REASON_TEXT[item.reason]}</p>
            </div>
          </li>
        ))}
      </ul>
      {pageId && (
        <Link to={paths.page(projectId, pageId)} className="gw-btn gw-btn--sm">
          Abrir la hoja
        </Link>
      )}
    </div>
  );
}

/** Nothing of this sheet can be shown: say what is missing and where to fix it. */
function NothingToLift({ page, projectId, pending, shapeCount }: { page: Page; projectId: string; pending: Pending[]; shapeCount: number }) {
  const sheetReason = pending.find((item) => SHEET_REASONS.includes(item.reason))?.reason;
  const reasons = [...new Set(pending.map((item) => item.reason))];
  const names = [...new Set(pending.map((item) => item.name))];
  return (
    <div className="gw-card gw-empty" role="status">
      <Box aria-hidden="true" />
      <div>
        <h2>Esta hoja no tiene nada que mostrar en 3D</h2>
        {shapeCount === 0 ? (
          <p className="gw-muted">Todavía no mediste nada en {page.name}. Mide en el plano y vuelve aquí.</p>
        ) : (
          <p className="gw-muted">
            {sheetReason ? REASON_TEXT[sheetReason] : reasons.map((reason) => REASON_TEXT[reason]).join(' ')}{' '}
            {sheetReason ? `Sin ella no se pueden poner a medida ${names.join(', ')}.` : `Partidas: ${names.join(', ')}.`}
          </p>
        )}
      </div>
      <Link to={paths.page(projectId, page.id)} className="gw-btn">
        {sheetReason === 'missing_scale' || sheetReason === 'invalid_scale' ? 'Abrir la hoja y fijar la escala' : 'Abrir la hoja'}
      </Link>
    </div>
  );
}
