import type * as THREE from 'three';
import picture from '../assets/title.webp?inline';

/** The film stays out of the repository with the other models. Without it there are still the sound and the title. */
const films = import.meta.glob<string>('../assets/models/splash.mp4', { query: '?inline', import: 'default', eager: true });
const files = import.meta.glob<string>('../assets/sounds/splash/*.ogg', { query: '?inline', import: 'default', eager: true });

// Seconds. The film goes dark over its last second and a half, and tools/splash/sound.py puts the final chord where the title comes.
const TITLE = 8.85, FILM = 8.8, END = 11;

export interface SplashHost { renderer: THREE.WebGLRenderer; audio: { ctx: AudioContext; sfx: AudioNode; music: AudioNode } | null }

function bytes(url: string): Uint8Array<ArrayBuffer> {
  const text = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

/** Decoded while the game loads, so nothing has to wait after the first press. */
const tracks = Promise.all((['music', 'sfx'] as const).map(async (name) => {
  const file = files[`../assets/sounds/splash/${name}.ogg`];
  return file ? { name, buffer: await new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes(file).buffer) } : null;
})).catch(() => []);

const film = Object.values(films)[0];
let ready: HTMLVideoElement | null = null;
if (film) {
  ready = document.createElement('video');
  ready.muted = ready.playsInline = true;
  ready.preload = 'auto';
  ready.src = URL.createObjectURL(new Blob([bytes(film)], { type: 'video/mp4' }));
}

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export function playSplash({ audio }: SplashHost): { done: Promise<void>; skip(): void } {
  const cover = document.createElement('div'), title = new Image();
  cover.style.cssText = 'position:fixed;inset:0;z-index:5;background:#000;overflow:hidden;pointer-events:none;display:grid;place-items:center';
  title.src = picture;
  title.alt = 'Zombie Plague';
  title.style.cssText = 'position:relative;opacity:0;max-width:78vw;max-height:66vh;filter:drop-shadow(0 0 5vmin rgba(255,84,20,.4))';
  const video = ready;
  if (video) {
    video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover';
    cover.append(video);
  }
  cover.append(title);
  document.body.append(cover);

  const playing: { source: AudioBufferSourceNode; gain: GainNode }[] = [];
  let over = false, finish = (): void => {};
  const done = new Promise<void>((resolve) => { finish = resolve; });

  /** Uncovers the menu. After a skip the sound goes with it, otherwise the last chord rings on under the menu. */
  function end(skipped: boolean): void {
    if (over) return;
    over = true;
    const seconds = skipped ? 0.25 : 0.7;
    if (skipped && audio) for (const { source, gain } of playing) {
      const now = audio.ctx.currentTime;
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + seconds);
      source.stop(now + seconds + 0.05);
    }
    cover.style.transition = `opacity ${seconds}s`;
    cover.style.opacity = '0';
    setTimeout(() => {
      cover.remove();
      if (!video) return;
      // The film is not shown again, so its memory goes back.
      video.pause();
      URL.revokeObjectURL(video.src);
      video.removeAttribute('src');
      video.load();
      ready = null;
    }, seconds * 1000 + 50);
    finish();
  }

  async function run(): Promise<void> {
    const sounds = await Promise.race([tracks, wait(1500).then(() => [])]);
    // A film that will not start must not hold up the game.
    const moving = video ? await Promise.race([video.play().then(() => true, () => false), wait(2000).then(() => false)]) : false;
    if (over) return;
    if (video && !moving) video.style.display = 'none';
    const from = moving && video ? video.currentTime : 0;
    if (audio) for (const track of sounds) if (track) {
      const source = audio.ctx.createBufferSource(), gain = audio.ctx.createGain();
      source.buffer = track.buffer;
      source.connect(gain).connect(track.name === 'music' ? audio.music : audio.sfx);
      source.onended = () => gain.disconnect();
      source.start(0, from);
      playing.push({ source, gain });
    }
    const began = performance.now() - from * 1000;
    // Frames stop while the tab is hidden, timers do not.
    setTimeout(() => end(false), (END - from) * 1000);

    const frame = (): void => {
      if (over && !cover.isConnected) return;
      const t = (performance.now() - began) / 1000, since = t - TITLE;
      if (video && moving) {
        if (t < FILM && Math.abs(video.currentTime - t) > 0.2) video.currentTime = t;
        if (t >= FILM) video.style.display = 'none';
      }
      if (since >= 0) {
        title.style.opacity = String(Math.min(1, since / 0.8));
        // It keeps creeping closer.
        title.style.transform = `scale(${1 + since * 0.025})`;
      }
      requestAnimationFrame(frame);
    };
    frame();
  }
  run().catch((error) => { console.error('The splash film failed', error); end(true); });
  return { done, skip: () => end(true) };
}
