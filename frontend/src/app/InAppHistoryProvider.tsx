import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { InAppHistory, InAppHistoryContext } from './inAppHistory';

/** Follows the history of the app for the back buttons below it. Mounted once, in the shell. */
export function InAppHistoryProvider({ children }: { children: ReactNode }) {
  const [history] = useState(() => new InAppHistory());
  const location = useLocation();
  const type = useNavigationType();
  useEffect(() => history.visit(location.key, type), [history, location.key, type]);
  return <InAppHistoryContext.Provider value={history}>{children}</InAppHistoryContext.Provider>;
}
