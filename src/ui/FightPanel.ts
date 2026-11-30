import type { PlayerInput } from '../systems/PlayerInput';
import { FIGHT, type Bout } from '../systems/StreetFight';
import { holdButton } from './SparPanel';

/**
 * FIGHT-01 · el panel de la pelea clandestina (systems/StreetFight), con las piezas del de academia (ui/SparPanel):
 * aguante de los dos, tiempo, lo que acaba de pasar y la distancia. Sus botones son teclas (systems/PlayerInput):
 * golpear (F), defender (Espacio, mantenido), atrás/adelante (A/D) y retirarse (Esc). Con dedo o ratón.
 */
export class FightPanel {
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly score: HTMLElement;
  private readonly clock: HTMLElement;
  private readonly said: HTMLElement;
  private readonly reach: HTMLElement;
  private readonly input: PlayerInput;

  constructor(root: HTMLElement, input: PlayerInput) {
    this.root = root;
    this.input = input;
    root.innerHTML = `
      <div class="kick__title"></div>
      <div class="spar__score"></div>
      <div class="spar__clock"></div>
      <div class="kick__reach"></div>
      <div class="kick__said" aria-live="polite"></div>
      <div class="kick__pad">
        <div class="kick__moves" role="group" aria-label="Distancia y guardia">
          <button type="button" class="kick__btn" data-key="kickBack" aria-label="Atrás (A)">◀ Atrás</button>
          <button type="button" class="kick__btn spar__guard" data-key="fightGuard" aria-label="Defender (Espacio, mantener)"><span class="kick__k">Espacio</span>Defender</button>
          <button type="button" class="kick__btn" data-key="kickFore" aria-label="Adelante (D)">Adelante ▶</button>
        </div>
        <div class="kick__legs" role="group" aria-label="Golpe">
          <button type="button" class="kick__btn kick__leg" data-key="fightHit" aria-label="Golpear (F)"><span class="kick__k">F</span>Golpear</button>
        </div>
      </div>
      <div class="kick__foot"><span class="kick__help">Defensa mantenida: el golpe que llega quita ${FIGHT.blocked} en vez de ${FIGHT.hit}</span><button type="button" class="kick__btn kick__end" data-key="fightQuit" aria-label="Retirarse (Esc)">Retirarse</button></div>
    `;
    const pick = (s: string): HTMLElement => root.querySelector<HTMLElement>(s)!;
    this.title = pick('.kick__title');
    this.score = pick('.spar__score');
    this.clock = pick('.spar__clock');
    this.said = pick('.kick__said');
    this.reach = pick('.kick__reach');
    root.querySelectorAll<HTMLButtonElement>('.kick__btn').forEach((b) => holdButton(b, input));
  }

  open(title: string): void {
    this.title.textContent = title;
    this.said.textContent = 'Guardia arriba. ¡A pelear!';
    this.said.classList.remove('is-good');
    this.root.hidden = false;
  }

  close(): void {
    this.root.hidden = true;
    this.input.releaseAll();
    this.root.querySelectorAll('.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Borde del panel en pantalla: la cámara deja el corro visible encima. */
  get top(): number {
    return this.root.getBoundingClientRect().top;
  }

  say(text: string, good: boolean): void {
    this.said.textContent = text;
    this.said.classList.toggle('is-good', good);
  }

  render(b: Bout, rival: string): void {
    this.score.textContent = `Tú ${b.p} – ${b.o} ${rival}`;
    this.clock.textContent = `${Math.max(0, Math.ceil((FIGHT.maxMs - b.t) / 1000))} s${b.guard ? ' · en guardia' : ''}`;
    const d = b.ox - b.px;
    this.reach.textContent = `Distancia ${d.toFixed(1)} · el golpe llega hasta ${FIGHT.reach}`;
    this.reach.classList.toggle('is-ok', d <= FIGHT.reach);
  }
}
