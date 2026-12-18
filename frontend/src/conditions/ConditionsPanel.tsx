import './conditions.css';

/**
 * Left panel of the editor: the conditions ("partidas") of the project with
 * the totals of the open sheet. FE-06 builds it; the props are the contract
 * with the editor screen.
 */
export function ConditionsPanel(_props: { projectId: string; pageId: string }) {
  return <div className="gw-conditions" />;
}
