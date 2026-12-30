import type { PlayerInput } from '../systems/PlayerInput';
import { COUNT } from '../systems/Rap';
import { holdButton } from './SparPanel';

/**
 * El remate del corro de rimas (systems/Rap): el tanteo contra la marca, los cuatro pulsos y, tras el toque, qué se ha
 * sumado y cómo responde el corro. Todo se lee sin sonido. El botón es la E (con ratón); con el dedo está el botón de
 * acción de siempre (ui/MobileControls). No decide nada: WorldScene le dice cada fotograma cuántos pulsos han caído.
 */
export class RapPanel {
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly score: HTMLElement;
  private readonly pulses: HTMLElement;
  private readonly dots: HTMLElement[];
  private readonly said: HTMLElement;
  private readonly tap: HTMLElement;
  private lit = -1;

  constructor(root: HTMLElement, input: PlayerInput) {
    this.root = root;
    root.innerHTML = `
      <div class="kick__title"></div>
      <div class="spar__score"></div>
      <div class="rap__pulses" aria-hidden="true">${Array.from({ length: COUNT.pulses }, (_, i) => `<span class="rap__pulse">${i + 1}</span>`).join('')}</div>
      <div class="kick__said" aria-live="polite"></div>
      <button type="button" class="kick__btn rap__tap" data-key="interact" aria-label="Rematar (E)"><span class="kick__k">E</span>Rematar</button>
    `;
    const pick = (s: string): HTMLElement => root.querySelector<HTMLElement>(s)!;
    this.title = pick('.kick__title');
    this.score = pick('.spar__score');
    this.pulses = pick('.rap__pulses');
    this.dots = [...root.querySelectorAll<HTMLElement>('.rap__pulse')];
    this.said = pick('.kick__said');
    this.tap = pick('.rap__tap');
    holdButton(this.tap as HTMLButtonElement, input);
  }

  /** Empieza una entrada: los pulsos, apagados. */
  open(title: string, score: string): void {
    this.title.textContent = title;
    this.score.textContent = score;
    this.pulses.hidden = false;
    this.tap.hidden = false;
    this.say('Escucha la base y remata en el 4.', false);
    this.lit = -1;
    this.beat(0);
    this.root.hidden = false;
  }

  /** Cuántos pulsos han caído ya (0–4). */
  beat(n: number): void {
    if (n === this.lit) return;
    this.lit = n;
    this.dots.forEach((d, i) => {
      d.classList.toggle('is-on', i < n);
      d.classList.toggle('is-now', i === n - 1);
    });
  }

  /** Resuelto: qué ha sumado y cómo responde el corro. Sin compás no se enseñan los pulsos. */
  result(title: string, score: string, text: string, good: boolean, counted: boolean): void {
    this.title.textContent = title;
    this.score.textContent = score;
    this.pulses.hidden = !counted;
    this.tap.hidden = true;
    this.say(text, good);
    this.root.hidden = false;
  }

  say(text: string, good: boolean): void {
    if (this.said.textContent !== text) this.said.textContent = text;
    this.said.classList.toggle('is-good', good);
  }

  close(): void {
    this.root.hidden = true;
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }
}
