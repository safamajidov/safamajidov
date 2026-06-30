import { useEffect, useState } from 'react';

/**
 * Returns the debounced value (`value` after `delay` ms of no change).
 * Use in search inputs to avoid hammering the backend on every keystroke.
 */
export function useDebounce(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}
