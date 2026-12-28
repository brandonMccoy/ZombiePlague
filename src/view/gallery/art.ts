import { open } from '../../assets/packs';
import { titleOf } from '../../data/gallery';

const files = import.meta.glob<string>('../../assets/concept-art/*.{png,jpg,jpeg,webp,avif,PNG,JPG,JPEG,WEBP,AVIF}', { query: '?url&pack', import: 'default', eager: true });

export interface Picture { title: string; note: string }
/** By name, with 2 before 10. */
export const hang = (found: Record<string, string>): Picture[] =>
  Object.entries(found).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })).map(([path, note]) => ({ title: titleOf(path), note }));
export const PICTURES = hang(files);

/** Shows one picture at a time. Each is read when it is looked at, and the last one is let go. */
export class Easel {
  private url = '';
  private job = 0;
  constructor(private readonly img: HTMLImageElement) {}

  async show({ note, title }: Picture): Promise<void> {
    const job = ++this.job;
    this.img.classList.remove('on');
    // While developing, a name may have signs in it that mean something in an address.
    const bytes = await open(note.startsWith('/') ? note.split('/').map(encodeURIComponent).join('/') : note);
    if (job !== this.job) return;
    const url = URL.createObjectURL(new Blob([bytes]));
    this.img.src = url; this.img.alt = title;
    try { await this.img.decode(); } catch { /* It shows as a broken picture, with its title. */ }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = url;
    if (job === this.job) this.img.classList.add('on');
  }
  clear(): void { this.job++; this.img.classList.remove('on'); this.img.removeAttribute('src'); if (this.url) URL.revokeObjectURL(this.url); this.url = ''; }
}
