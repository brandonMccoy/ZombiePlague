import * as THREE from 'three';

/**
 * Reads the files that a level needs, when it needs them. An import with `?url&pack` gives a short note of where a file is instead of
 * the file. In a build they lie in dist/packs, made by tools/packs.ts: scripts that hand over text, because a page opened from disk
 * may not fetch files, but may run scripts. `npm run dev` fetches each file by itself.
 */
const FILES = '__PACK_FILES__' as unknown as Record<string, string>;
type Pack = Record<string, string>;
const packs = new Map<string, { text: Promise<Pack>; reading: number; timer?: ReturnType<typeof setTimeout> }>();
const arrived = new Map<string, Pack>();
/** Seconds a pack is kept after its last file was read. What was made of it stays, and it can always be read again. */
const KEEP = 3;

function fetchPack(name: string): Promise<Pack> {
  Object.assign(globalThis, { ZP: (pack: string, files: Pack) => { arrived.set(pack, files); } });
  return new Promise((done, fail) => {
    const script = document.createElement('script');
    script.src = `packs/${FILES[name]}`;
    const end = () => {
      script.remove();
      const files = arrived.get(name);
      arrived.delete(name);
      if (files) done(files); else fail(new Error(`The file packs/${FILES[name]} could not be read`));
    };
    script.onload = script.onerror = end;
    document.head.append(script);
  });
}

function decode(text: string): Uint8Array<ArrayBuffer> {
  const quick = (Uint8Array as unknown as { fromBase64?: (text: string) => Uint8Array<ArrayBuffer> }).fromBase64;
  if (quick) return quick.call(Uint8Array, text);
  const raw = atob(text), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** The bytes of a file. */
export async function open(note: string): Promise<Uint8Array<ArrayBuffer>> {
  if (note.startsWith('data:')) return decode(note.slice(note.indexOf(',') + 1)); // In tests.
  if (note.startsWith('/')) {
    const answer = await fetch(note);
    if (!answer.ok) throw new Error(`The file ${note} could not be read`);
    return new Uint8Array(await answer.arrayBuffer());
  }
  const at = note.indexOf(':'), name = note.slice(0, at);
  let pack = packs.get(name);
  if (!pack) packs.set(name, (pack = { text: fetchPack(name), reading: 0 }));
  clearTimeout(pack.timer);
  pack.reading++;
  try { return decode((await pack.text)[note.slice(at + 1)]); }
  catch (error) { packs.delete(name); throw error; }
  finally { if (!--pack.reading) pack.timer = setTimeout(() => { if (packs.get(name) === pack) packs.delete(name); }, KEEP * 1000); }
}

export const openText = async (note: string): Promise<string> => new TextDecoder().decode(await open(note));

export const openImage = async (note: string): Promise<ImageBitmap> => createImageBitmap(new Blob([await open(note)], { type: 'image/webp' }));

/** Every picture that went to the graphics card by itself, by the body it belongs to, such as `boss` for all heads of one. */
const shown = new Map<string, THREE.Texture[]>();
/** Remembers a picture, so that putAway() finds it. */
export function keep<T extends THREE.Texture>(note: string, t: T): T {
  const body = /models\/([a-z]+)/.exec(note)?.[1] ?? '';
  shown.set(body, [...(shown.get(body) ?? []), t]);
  return t;
}
/** Takes the pictures of a body off the graphics card. They go back up by themselves if it is seen again. */
export const putAway = (body: string): void => { for (const t of shown.get(body) ?? []) t.dispose(); };

export async function openTexture(note: string): Promise<THREE.Texture> {
  const url = URL.createObjectURL(new Blob([await open(note)], { type: 'image/webp' }));
  try { return keep(note, await new THREE.TextureLoader().loadAsync(url)); } finally { URL.revokeObjectURL(url); }
}

const jobs = new Map<string, Promise<void>>();
/** Does something once, however often it is asked for. If it fails, the next one to ask tries again. */
export function once(name: string, work: () => Promise<unknown>): Promise<void> {
  let job = jobs.get(name);
  if (!job) jobs.set(name, (job = work().then(() => {}, (error) => { jobs.delete(name); throw error; })));
  return job;
}
