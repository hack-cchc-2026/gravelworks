import { create } from 'zustand';

/**
 * The company the person works in now. It travels as `x-gw-org` on every API call (spec 014); without it the backend
 * picks the person's oldest membership. Only the choice is kept in the browser (a preference, like the theme): the
 * companies and the roles always come from `GET /api/me`.
 */
export const ORG_HEADER = 'x-gw-org';

const STORAGE_KEY = 'gw:empresa-activa';

function readStored(): string | null {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

type ActiveOrgState = { orgId: string | null; setOrgId: (orgId: string | null) => void };

export const useActiveOrgId = create<ActiveOrgState>((set) => ({
  orgId: readStored(),
  setOrgId: (orgId) => {
    try {
      if (orgId === null) globalThis.localStorage?.removeItem(STORAGE_KEY);
      else globalThis.localStorage?.setItem(STORAGE_KEY, orgId);
    } catch {
      // A browser without storage still works for this tab.
    }
    set({ orgId });
  },
}));

/** Read outside React: the HTTP client asks it on every call. */
export const activeOrgId = (): string | null => useActiveOrgId.getState().orgId;
