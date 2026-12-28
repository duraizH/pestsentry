import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** List filters live in the URL, so back, refresh and sharing keep them. */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const setParam = useCallback((k, v) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    return next;
  }, { replace: k === 'q' }), [setParams]);
  return [params, setParam];
}
