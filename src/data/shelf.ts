/**
 * Where the browser keeps what the game remembers. All copies of the game that are opened from this computer share one memory, so a copy
 * for trying something out, one with `trial` in its package.json, has a shelf of its own. It starts with what the real game had on its shelf.
 */
export function shelf(name: string): string {
  const real = `zombieplague.${name}`;
  if (!__TRIAL__) return real;
  const own = `zombieplague-trial.${name}`;
  try {
    const before = localStorage.getItem(real);
    if (before !== null && localStorage.getItem(own) === null) localStorage.setItem(own, before);
  } catch { /* No memory at all, then. */ }
  return own;
}
