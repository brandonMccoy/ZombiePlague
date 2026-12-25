const bar = document.getElementById('load-bar')!, fill = document.getElementById('load-fill')!;
const drips = [...document.querySelectorAll<HTMLElement>('#load-drips i')];
/** How far the style sheet has the blood seep in on its own, before the game's code runs. The steps below come on top of it. */
const SEEP = 0.19;
let reached = SEEP;

/** Lets the browser draw. A hidden tab draws nothing, so it does not wait for that. */
const drawn = (): Promise<void> => new Promise((done) => {
  const timer = setTimeout(done, document.hidden ? 0 : 1000);
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(timer); done(); }));
});

/**
 * Sends the blood on to `share` of the bar, 0 to 1, in about `ms`. The browser moves it on its own, so it keeps
 * flowing while the page is too busy to draw.
 */
export async function flowTo(share: number, ms: number): Promise<void> {
  if (share <= reached) return;
  reached = share;
  // After a busy spell the page still believes the blood is where it was before. Without a fresh frame it would jump back there.
  await drawn();
  fill.style.transition = `transform ${ms}ms cubic-bezier(.3, .3, .5, 1)`;
  fill.style.transform = `translateX(${(share - SEEP) * 100}%)`;
  bar.setAttribute('aria-valuenow', String(Math.round(share * 100)));
  for (const drip of drips) if (Number(drip.dataset.at) < share) drip.classList.add('on');
  await drawn();
}
