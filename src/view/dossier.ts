import { poster } from '../assets/posters';
import { clock } from './scores';

/** A line under the picture. A null value was never done. */
export interface Best { label: string; value: string | null }

export const timeOf = (seconds: number | null): string | null => (seconds === null ? null : clock(seconds));

/** The picture beside level selection, with the records under it. */
export class Dossier {
  private readonly root = document.getElementById('dossier')!;
  private readonly canvas = this.root.querySelector('canvas')!;
  private name = '';

  show(name: string, title: string, bests: readonly Best[]): void {
    this.root.hidden = false;
    this.root.querySelector('h3')!.textContent = title;
    this.root.querySelector('dl')!.replaceChildren(...bests.map(({ label, value }) => {
      const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = label; dd.textContent = value ?? 'None yet';
      row.classList.toggle('none', value === null);
      row.append(dt, dd);
      return row;
    }));
    if (name === this.name) return;
    this.name = name;
    this.canvas.classList.remove('on');
    void poster(name).then((picture) => {
      // Another one may have been chosen meanwhile.
      if (!picture || this.name !== name) return;
      this.canvas.width = picture.width; this.canvas.height = picture.height;
      this.canvas.getContext('2d')!.drawImage(picture, 0, 0);
      this.canvas.classList.add('on');
    });
  }

  hide(): void { this.root.hidden = true; this.name = ''; }
}
