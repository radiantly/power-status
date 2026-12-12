import { useSyncExternalStore } from "react";

const subscribe = (onChange) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

/**
 * The page address's fragment, without its `#`, following it as it changes --
 * by a link, by the back button, or by hand.
 */
export const useHash = () => useSyncExternalStore(subscribe, () => window.location.hash.slice(1));
