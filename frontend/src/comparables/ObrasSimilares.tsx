import { formatAmount } from '../itemizado/money';
import { PROJECT_TYPE_LABEL, SAMPLE_LABEL } from './base';
import type { SimilarProject } from './similar';

type Props = { items: readonly SimilarProject[]; minScore: number };

/** The works of the base with their score and, for each factor, one line that says why. */
export function ObrasSimilares({ items, minScore }: Props) {
  return (
    <ol className="gw-comp__works">
      {items.map(({ project, score, factors }) => {
        const used = score >= minScore;
        return (
          <li key={project.id} className={used ? 'gw-comp__work' : 'gw-comp__work is-unused'}>
            <div className="gw-comp__work-head">
              <span className="gw-badge gw-badge--outline">{project.code}</span>
              <strong>{project.name}</strong>
              <span className="gw-comp__score gw-num" aria-label={`Puntaje ${score} de 100`}>
                {score} <span className="gw-muted">/ 100</span>
              </span>
            </div>
            <div className="gw-comp__bar" aria-hidden="true">
              <span style={{ width: `${score}%` }} />
            </div>
            <p className="gw-muted gw-comp__small">
              {PROJECT_TYPE_LABEL[project.type]} · {project.region} · {formatAmount(project.areaM2, 'CLP')} m² · {project.floors} pisos · cerró en {project.closeYear} · {project.months} meses ·{' '}
              {SAMPLE_LABEL.toLowerCase()}
              {used ? '' : ` · No se usa: menos de ${minScore} puntos`}
            </p>
            <details>
              <summary>Por qué este puntaje</summary>
              <ul className="gw-comp__why">
                {factors.map((factor) => (
                  <li key={factor.key}>
                    <span>
                      <strong>{factor.label}:</strong> {factor.text}
                    </span>
                    <span className="gw-num gw-muted">{factor.max === 0 ? '—' : `${factor.points} de ${factor.max}`}</span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
