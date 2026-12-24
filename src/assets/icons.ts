/** Upgrade pictures, rendered in Blender by art/icons.py. The file name is the upgrade id. */
const files = import.meta.glob<string>('./icons/*.webp', { query: '?inline', import: 'default', eager: true });

export const ICONS: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ''), url]),
);

/** Kept, so that the browser holds on to the decoded pictures and the cards never pop in half drawn. */
const ready: HTMLImageElement[] = [];
export function preloadIcons(): void {
  for (const url of Object.values(ICONS)) {
    const image = new Image();
    image.src = url;
    image.decode().catch(() => {});
    ready.push(image);
  }
}
