import { CircleAlert, Info } from 'lucide-react';
import { useEffect } from 'react';
import { keepFocus } from '../keepFocus';
import { dismissNotice, useTakeoffStore } from './takeoffStore';

/** How long a message stays, in ms. Errors, and messages with a button, stay longer. */
export const NOTICE_MS = 3000;
export const ERROR_NOTICE_MS = 6000;
export const ACTION_NOTICE_MS = 6000;

/** The brief, non-blocking message of the measuring tools; the design places the region over the plan. */
export function TakeoffNotice() {
  const notice = useTakeoffStore((state) => state.notice);

  useEffect(() => {
    if (!notice) return undefined;
    const ms = notice.tone === 'error' ? ERROR_NOTICE_MS : notice.action ? ACTION_NOTICE_MS : NOTICE_MS;
    const timer = setTimeout(() => dismissNotice(notice.id), ms);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!notice) return null;
  const error = notice.tone === 'error';
  return (
    <div className="gw-toast-region">
      <div className={error ? 'gw-toast gw-toast--danger' : 'gw-toast'} role={error ? 'alert' : 'status'}>
        {error ? <CircleAlert aria-hidden="true" /> : <Info aria-hidden="true" />}
        {notice.text}
        {notice.action && (
          <button
            type="button"
            className="gw-toast__action"
            onMouseDown={keepFocus}
            onClick={() => {
              dismissNotice(notice.id);
              notice.action?.run();
            }}
          >
            {notice.action.label}
          </button>
        )}
      </div>
    </div>
  );
}
