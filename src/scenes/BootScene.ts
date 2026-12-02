import Phaser from 'phaser';
import saraHdUrl from '../assets/characters/sara-hd.png?url';
import { buildTextures, registerAnimations, repaintPerson, setNpcAge, setPlayerAge } from '../world/TextureFactory';
import { buildOf } from '../systems/Fitness';
import { AGING_NPCS, ageOf } from '../systems/NpcAging';
import type { Services } from '../services';
import type { WorldSceneData } from './WorldScene';

/**
 * Carga el spritesheet de Sara y genera el resto del arte por código para que
 * WorldScene arranque con las texturas y animaciones ya registradas.
 */
export class BootScene extends Phaser.Scene {
  private readonly services: Services;

  constructor(services: Services) {
    super({ key: 'Boot' });
    this.services = services;
  }

  preload(): void {
    this.load.spritesheet('sara-hd', saraHdUrl, {
      frameWidth: 48,
      frameHeight: 72,
    });
  }

  create(): void {
    buildTextures(this);
    registerAnimations(this);

    const { state } = this.services;
    // BIO-03a: los que envejecen salen con su edad guardada (también los que ahora no se ven) y se repintan al avanzar.
    const ageNpcs = (): void => { for (const id of AGING_NPCS) setNpcAge(this, id, ageOf(state.npcLife, id), state.appearanceOf(id)); };
    ageNpcs();
    state.on('lifeStage', ageNpcs);
    // Quien persiste sale con su aspecto guardado (el corte de la barbería) y se
    // repinta cada vez que cambia. Las texturas son de todo el juego, no de una escena.
    for (const id of Object.keys(state.snapshot.appearance)) repaintPerson(this, id, state.appearanceOf(id));
    state.on('appearance', (id: string) => repaintPerson(this, id, state.appearanceOf(id)));
    // El cuerpo del jugador sale de su forma física guardada (systems/Fitness.buildOf) y se repinta al cambiar de tramo.
    let build = buildOf(state.fitness);
    // VID-13: con la edad guardada (canas, arrugas, postura); se repinta al avanzar de etapa si cambia lo que se ve.
    setPlayerAge(this, state.lifeStage.age, state.appearanceOf('player'), false);
    repaintPerson(this, 'player', state.appearanceOf('player'), build);
    state.on('lifeStage', () => setPlayerAge(this, state.lifeStage.age, state.appearanceOf('player')));
    state.on('fitness', () => {
      const next = buildOf(state.fitness);
      if (next === build) return;
      build = next;
      repaintPerson(this, 'player', state.appearanceOf('player'), build);
    });
    const payload: WorldSceneData = {
      locationId: state.locationId,
      position: { x: state.position.x, y: state.position.y },
      facing: state.facing,
    };
    this.scene.start('World', payload);
  }
}
