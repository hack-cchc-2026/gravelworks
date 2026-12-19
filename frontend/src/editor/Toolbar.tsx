import { Hand, MousePointer2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { keepFocus } from './keepFocus';
import { useToolStore, type Tool } from './toolStore';

const TOOLS: { tool: Tool; label: string; hint: string; Icon: LucideIcon }[] = [
  { tool: 'select', label: 'Seleccionar', hint: 'Seleccionar (Esc)', Icon: MousePointer2 },
  { tool: 'pan', label: 'Mover', hint: 'Mover la vista (también con la barra espaciadora apretada)', Icon: Hand },
];

type Props = {
  /** Right after Seleccionar and Mover: FE-07's measure button. */
  tools?: ReactNode;
  /** After the tools, behind a separator: undo and redo, then the scale button of FE-05. */
  children?: ReactNode;
  /** A second pill under the first one, joined to it: the zoom and full screen (ToolbarZoom). */
  after?: ReactNode;
};

/**
 * Toolbar of the plan: a vertical rail on the right edge of the canvas, vertically centred,
 * with icon-only buttons (the name in aria-label, the name and shortcut in title).
 */
export function Toolbar({ tools, children, after }: Props) {
  const active = useToolStore((state) => state.tool);
  const setTool = useToolStore((state) => state.setTool);

  return (
    <div className="gw-viewer__rail" role="toolbar" aria-label="Herramientas del plano" aria-orientation="vertical">
      <div className="gw-viewer__pill">
        {TOOLS.map(({ tool, label, hint, Icon }) => (
          <button
            key={tool}
            type="button"
            className="gw-viewer__tool gw-viewer__tool--icon"
            aria-label={label}
            aria-pressed={active === tool}
            title={hint}
            onMouseDown={keepFocus}
            onClick={() => setTool(tool)}
          >
            <Icon aria-hidden="true" />
          </button>
        ))}
        {tools}
        {children != null && children !== false && (
          <>
            <span className="gw-viewer__sep" aria-hidden="true" />
            {children}
          </>
        )}
      </div>
      {after}
    </div>
  );
}
