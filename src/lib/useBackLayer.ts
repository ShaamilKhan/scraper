import { useEffect, useRef } from 'react';

/**
 * While an overlay is open, the phone's Back gesture closes it instead of leaving the page, and the
 * page behind stops scrolling. Opening adds one history entry; closing from the screen removes it
 * again. A ref (not effect cleanup) tracks whether the entry exists, so React's double-run of effects
 * in development cannot add or remove one by mistake.
 */
export function useBackLayer(open: boolean, close: () => void): void {
  const closeRef = useRef(close);
  const pushed = useRef(false);
  useEffect(() => { closeRef.current = close; });

  // Keep the history entry in step with `open`.
  useEffect(() => {
    if (open && !pushed.current) {
      history.pushState({ layer: true }, '');
      pushed.current = true;
    } else if (!open && pushed.current) {
      pushed.current = false;
      if ((history.state as { layer?: boolean } | null)?.layer) history.back();
    }
  }, [open]);

  // The Back gesture pops our entry: close the overlay. If the page unmounts while open, tidy up.
  useEffect(() => {
    const onPop = () => {
      if (!pushed.current) return;
      pushed.current = false;
      closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (pushed.current) {
        pushed.current = false;
        if ((history.state as { layer?: boolean } | null)?.layer) history.back();
      }
    };
  }, []);

  // Stop the page behind from scrolling.
  useEffect(() => {
    if (!open) return;
    document.documentElement.dataset.locked = '';
    return () => { delete document.documentElement.dataset.locked; };
  }, [open]);
}
