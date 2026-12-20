import { ROLE_LABEL } from './format';
import { CATEGORY_LABEL, packageVersion, type PlanEntry, STATE_LABEL, STATE_REASON, STATE_TONE } from './packagePlan';

const PLAN_FILE = /\.(pdf|jpe?g|png|dwg)$/i;

/** The file name without its folders, for a narrow row; the full path stays in the title. */
const baseName = (path: string) => path.split('/').filter(Boolean).pop() ?? path;

/**
 * Antecedents with their discipline, version and state. Anything that is not sent to the agent says why, so a
 * failed or doubtful document is never just missing.
 */
export function PlanEntryList({
  entries,
  label,
  packageVersions = true,
}: {
  entries: PlanEntry[];
  label: string;
  /** Off where the package already heads the list: then only a plan revision is shown. */
  packageVersions?: boolean;
}) {
  return (
    <ul className="gw-list gw-list--dense gw-cub__sources" aria-label={label}>
      {entries.map((entry) => {
        const kind = entry.role ? ROLE_LABEL[entry.role] : entry.category ? CATEGORY_LABEL[entry.category] : PLAN_FILE.test(entry.name) ? 'Plano' : 'Archivo';
        const version = entry.revision ? `Rev. ${entry.revision}` : entry.archive && packageVersions ? packageVersion(entry.archive.created_at) : null;
        const out = entry.state !== 'ready' && entry.state !== 'text';
        return (
          <li key={entry.key} className="gw-list__row gw-cub__entry">
            <span className="gw-list__title gw-wrap" title={entry.name}>
              {baseName(entry.name)}
            </span>
            <span className="gw-muted gw-cub__kind">{kind}</span>
            {version && <span className="gw-muted gw-cub__version">{version}</span>}
            <span className={`gw-badge gw-cub__state ${STATE_TONE[entry.state]}`}>{STATE_LABEL[entry.state]}</span>
            {out && <span className="gw-muted gw-cub__reason">{STATE_REASON[entry.state]}</span>}
          </li>
        );
      })}
    </ul>
  );
}
