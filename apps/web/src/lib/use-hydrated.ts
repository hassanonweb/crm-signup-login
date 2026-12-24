import { useSyncExternalStore } from 'react';

const subscribe = () => () => undefined;

/** False in server-rendered HTML, true once React is running in the browser. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
