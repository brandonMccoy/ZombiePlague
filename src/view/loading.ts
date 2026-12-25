const bar = document.getElementById('load-bar')!, fill = document.getElementById('load-fill')!;
const drips = [...document.querySelectorAll<HTMLElement>('#load-drips i')];
let reached = 0;

/** Lets the browser draw. A hidden tab draws nothing, so it does not wait for that. */
const drawn = (): Promise<void> => new Promise((done) => {
  const timer = setTimeout(done, 120);
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(timer); done(); }));
});

/**
 * Sends the blood on to `share` of the bar, 0 to 1, in about `ms`. The browser moves it on its own, so it keeps
 * flowing while the page is too busy to draw. Before the game's code runs, the style sheet has it creep in.
 */
export async function flowTo(share: number, ms: number): Promise<void> {
  if (share <= reached) return;
  if (!reached) {
    fill.style.transform = getComputedStyle(fill).transform;
    fill.style.animation = 'none';
    fill.getBoundingClientRect(); // Has the browser take note of where it starts.
  }
  reached = share;
  fill.style.transition = `transform ${ms}ms cubic-bezier(.3, .3, .5, 1)`;
  fill.style.transform = `translateX(${(share - 1) * 100}%)`;
  bar.setAttribute('aria-valuenow', String(Math.round(share * 100)));
  for (const drip of drips) if (Number(drip.dataset.at) < share) drip.classList.add('on');
  await drawn();
}
