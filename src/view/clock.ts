import { readable } from "svelte/store";

/** The current moment, renewed twice a minute while a card shows it; one timer for all of them. */
export const now = readable(new Date(), (set) => {
  set(new Date());
  const handle = setInterval(() => set(new Date()), 30_000);
  return () => clearInterval(handle);
});
