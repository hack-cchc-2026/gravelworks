import './capas.css';
import { DISCIPLINE_LABEL, type DisciplineId } from './disciplines';

export type DisciplineChoice = DisciplineId | 'todas';

/** «Especialidad»: Todas and the specialties that have something. Only shown with two or more. */
export function DisciplineFilter({ options, value, onChange }: { options: readonly DisciplineId[]; value: DisciplineChoice; onChange: (next: DisciplineChoice) => void }) {
  if (options.length < 2) return null;
  const choices: DisciplineChoice[] = ['todas', ...options];
  return (
    <div className="gw-segmented gw-especialidad" role="group" aria-label="Especialidad">
      {choices.map((choice) => (
        <button key={choice} type="button" aria-pressed={choice === value} onClick={() => onChange(choice)}>
          {choice === 'todas' ? 'Todas' : DISCIPLINE_LABEL[choice]}
        </button>
      ))}
    </div>
  );
}
