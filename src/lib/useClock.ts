import { useEffect, useReducer } from 'react';

/** Renders again every minute, and when the page is shown again, so "5 min ago" stays true on a page left open. */
export function useClock(): void {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const onShow = () => {
      if (!document.hidden) tick();
    };
    const timer = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);
}
