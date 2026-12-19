import { Hand, MousePointer2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { keepFocus } from './keepFocus';
import { useToolStore, type Tool } from './toolStore';

const TOOLS: { tool: Tool; label: string; hint: string; Icon: LucideIcon }[] = [
  { tool: 'select', label: 'Seleccionar', hint: 'Seleccionar (Esc)', Icon: MousePointer2 },
  { tool: 'pan', label: 'Mover', hint: 'Mover la vista (también con la barra espaciadora apretada)', Icon: Hand },
];

/**
 * Floating toolbar of the plan, top centre. `tools` go right after Seleccionar and Mover
 * (FE-07's measure button); `children` go after them, behind a separator: undo and redo,
 * then the scale button of FE-05. The zoom is not here: it is the rail on the right (ZoomControl).
 */
export function Toolbar({ tools, children }: { tools?: ReactNode; children?: ReactNode }) {
  const active = useToolStore((state) => state.tool);
  const setTool = useToolStore((state) => state.setTool);

  return (
    <div className="gw-viewer__toolbar" role="toolbar" aria-label="Herramientas del plano">
      {TOOLS.map(({ tool, label, hint, Icon }) => (
        <button
          key={tool}
          type="button"
          className="gw-viewer__tool"
          aria-pressed={active === tool}
          title={hint}
          onMouseDown={keepFocus}
          onClick={() => setTool(tool)}
        >
          <Icon aria-hidden="true" />
          {label}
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
  );
}
