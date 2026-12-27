import { openImage } from './packs';

/** The pictures of level selection, made by tools/posters.js: one named after each level, and one with `-boss` behind it for its boss. */
const FILES = import.meta.glob<string>('./posters/*.webp', { query: '?url&pack', import: 'default', eager: true });

const read = new Map<string, Promise<ImageBitmap | null>>();
/** Null for a level that has no picture yet. */
export function poster(name: string): Promise<ImageBitmap | null> {
  const file = FILES[`./posters/${name}.webp`];
  let picture = read.get(name);
  if (!picture) read.set(name, (picture = file ? openImage(file).catch((error: unknown) => { console.error(`The picture ${name} could not be read`, error); return null; }) : Promise.resolve(null)));
  return picture;
}
