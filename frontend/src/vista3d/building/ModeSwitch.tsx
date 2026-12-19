export type ViewMode = 'hoja' | 'edificio';

/** «Hoja / Edificio»: one sheet, or every level of the building stacked. */
export function ModeSwitch({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
  return (
    <div className="gw-segmented" role="group" aria-label="Qué mostrar">
      <button type="button" aria-pressed={mode === 'hoja'} onClick={() => onChange('hoja')}>
        Hoja
      </button>
      <button type="button" aria-pressed={mode === 'edificio'} onClick={() => onChange('edificio')} title="Todos los niveles del edificio, apilados a su cota">
        Edificio
      </button>
    </div>
  );
}
