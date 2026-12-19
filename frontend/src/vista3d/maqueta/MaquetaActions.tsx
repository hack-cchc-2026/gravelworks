import { Box, Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { maquetaFileName } from '../../export/filenames';
import { ProjectActions } from '../../project/ProjectLayout';
import { OverflowMenu, type OverflowMenuItem } from '../../ui/OverflowMenu';
import type { Lift } from '../geometry';
import { downloadBlob } from '../recording';
import { prepareMaqueta, maquetaNotice, maquetaTitle, stlOfMaqueta, threeMfOfMaqueta, STL_MIME, THREE_MF_MIME } from './exportMaqueta';

export type MaquetaActionsProps = {
  /** The whole sheet, as `liftSheet` gave it. */
  lift: Lift | null;
  /** Partidas the person hid in the 3D view: they stay out of the model too. */
  hidden: ReadonlySet<string>;
  projectName: string | undefined;
  sheetName: string;
  /** Controls of the floating bar of the view that, on a phone, go into this same ⋮ before the two formats. */
  barItems?: readonly (OverflowMenuItem | false | null | undefined)[];
  /** The sheets of the view, at the end of that ⋮ (it does not scroll): many sheets never push the actions out. */
  sheetItems?: readonly OverflowMenuItem[];
  /** What to know before printing (no roof, a level that floats): a few words after the notice, the detail in the tooltip. */
  warning?: { short: string; detail: string } | null;
};

/**
 * "Maqueta imprimible" of the 3D view, in the head of the project: STL in the button, 3MF in the ⋮. The model is
 * built from the same solids the scene and the IFC export use, so it follows them when the modeling changes.
 */
export function MaquetaActions({ lift, hidden, projectName, sheetName, warning, barItems = [], sheetItems = [] }: MaquetaActionsProps) {
  const state = useMemo(() => prepareMaqueta(lift, (lift?.solids ?? []).filter((solid) => !hidden.has(solid.conditionId))), [lift, hidden]);
  const [notice, setNotice] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const { maqueta, reason } = state;
  const title = maqueta ? `Maqueta imprimible ${sheetName}` : sheetName;

  function download(format: 'stl' | '3mf') {
    if (!maqueta) return;
    setFailed(false);
    try {
      const name = maquetaFileName(projectName, sheetName, maqueta.denominator, format);
      const bytes = format === 'stl' ? stlOfMaqueta(maqueta, title) : threeMfOfMaqueta(maqueta, title, new Date());
      downloadBlob(new Blob([bytes], { type: format === 'stl' ? STL_MIME : THREE_MF_MIME }), name);
      setNotice(maquetaNotice(maqueta));
    } catch {
      setFailed(true);
    }
  }

  const hint = maqueta ? [maquetaTitle(maqueta), warning?.detail].filter(Boolean).join(' ') : (reason ?? '');
  const threeMf = {
    label: 'Maqueta imprimible (3MF)',
    icon: <Box aria-hidden="true" />,
    title: hint,
    disabled: maqueta === null,
    onSelect: () => download('3mf'),
  };
  return (
    // On a phone both formats go into the one ⋮ of the head, like the downloads of the other tabs.
    <ProjectActions
      compactItems={[
        ...barItems,
        { label: 'Maqueta imprimible (STL)', icon: <Printer aria-hidden="true" />, title: hint, disabled: maqueta === null, onSelect: () => download('stl') },
        threeMf,
        ...sheetItems,
      ]}
    >
      <button type="button" className="gw-btn" aria-disabled={maqueta === null} title={hint} onClick={() => download('stl')}>
        <Printer aria-hidden="true" />
        Maqueta imprimible (STL)
      </button>
      <OverflowMenu items={[threeMf]} />
      {notice && (
        <span className="gw-hint" role="status">
          {notice}
          {warning ? ` ${warning.short}` : ''}
        </span>
      )}
      {failed && (
        <span className="gw-hint" role="alert">
          No se pudo armar la maqueta. Intenta de nuevo.
        </span>
      )}
    </ProjectActions>
  );
}
