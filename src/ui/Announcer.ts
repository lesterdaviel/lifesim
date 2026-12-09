import { messageMs } from '../config/comfort.ts';
import { pron } from '../systems/PlayerIdentity.ts';

const VISIBLE_MS = 5_000;

/** Megafonía: una línea discreta arriba, que se desvanece sola. */
export class Announcer {
  private readonly root: HTMLElement;
  private readonly text: HTMLElement;
  private hideTimer: number | undefined;
  private readonly pending: { message: string; stillTrue?: () => boolean }[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = '<span class="announce__label">megafonía</span><span class="announce__text"></span>';
    const text = root.querySelector<HTMLElement>('.announce__text');
    if (!text) throw new Error('Announcer: falta .announce__text');
    this.text = text;
  }

  say(message: string): void {
    this.text.textContent = pron(message);
    this.root.classList.add('is-visible');
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.hide(), messageMs(VISIBLE_MS));
  }

  /**
   * LIFE-02 · sin pisar lo que se lee ahora: si hay un anuncio a la vista, sale cuando ese acabe (los avisos de
   * hambre y cansancio). `say` sigue sustituyendo como siempre; lo encolado espera igual.
   */
  queue(message: string, stillTrue?: () => boolean): void {
    if (!this.root.classList.contains('is-visible')) {
      this.say(message);
      return;
    }
    if (!this.pending.some((p) => p.message === message)) this.pending.push({ message, ...(stillTrue ? { stillTrue } : {}) });
  }

  hide(): void {
    window.clearTimeout(this.hideTimer);
    this.root.classList.remove('is-visible');
    // GPI-01 · lo encolado que ya no es verdad no sale: «Tienes hambre» tras comer mientras esperaba su turno.
    let next = this.pending.shift();
    while (next && next.stillTrue && !next.stillTrue()) next = this.pending.shift();
    if (next) this.say(next.message);
  }
}
