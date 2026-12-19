import { create } from 'zustand';

/**
 * The active tool of the plan. Later initiatives add theirs to this union
 * (scale calibration in FE-05, measuring tools in FE-07 and FE-08).
 */
export type Tool = 'select' | 'pan' | 'calibrate' | 'line' | 'count' | 'area' | 'backout';

export const DEFAULT_TOOL: Tool = 'select';

type ToolStore = {
  tool: Tool;
  setTool: (tool: Tool) => void;
};

export const useToolStore = create<ToolStore>((set) => ({
  tool: DEFAULT_TOOL,
  setTool: (tool) => set({ tool }),
}));
