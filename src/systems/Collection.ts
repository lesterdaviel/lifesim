// FUN-02 · La colección (data/collection.ts). Puro: sin Phaser; lo usan Menus (Bolsa → Colección) y
// scripts/check-collection.ts. No guarda nada: se deduce de la bolsa, el armario y los tiques, que ya se guardan.
import { COLLECTION, type CollectionPiece } from '../data/collection.ts';
import { resaleOffer, resaleValue, RESALE_CAP, RESALE_RATE } from './Retail.ts';

export interface CollectionInput {
  inventory: Readonly<Record<string, number>>;
  paidItems: Readonly<Record<string, readonly number[]>>;
  wardrobe: readonly string[];
  paid: Readonly<Record<string, number>>;
}

export interface CollectionRow {
  piece: CollectionPiece;
  owned: boolean;
  /** Lo que pagaste (el tique más antiguo: el que se usa al revender). */
  paid?: number;
  /** Lo que darían en Segunda Vuelta ahora (systems/Retail.resaleValue). */
  resale: number;
}

/**
 * Cada pieza: si la tienes y su valor según reglas que se pueden explicar en una línea: lo que pagaste y, al revender,
 * el 40 % de eso con un tope (RESALE_RATE, RESALE_CAP). Sin tique (un regalo, una partida antigua), no la compran.
 */
export function collectionRows(input: CollectionInput, pieces: readonly CollectionPiece[] = COLLECTION): CollectionRow[] {
  return pieces.map((piece) => {
    if (piece.kind === 'garment') {
      const owned = input.wardrobe.includes(piece.id);
      const paid = owned ? input.paid[piece.id] : undefined;
      return { piece, owned, ...(paid === undefined ? {} : { paid }), resale: owned ? resaleValue(paid) : 0 };
    }
    const owned = (input.inventory[piece.id] ?? 0) > 0;
    const offer = owned ? resaleOffer(piece.id, input.paidItems) : undefined;
    return { piece, owned, ...(offer?.paid === undefined ? {} : { paid: offer.paid }), resale: offer?.amount ?? 0 };
  });
}

/** FUN-06 · La estantería de colección de casa: lo que tienes, en sus baldas; sin nada aún, su línea de siempre (`empty`). */
export function shelfLines(rows: readonly CollectionRow[], empty: readonly string[]): string[] {
  const owned = rows.filter((r) => r.owned).map((r) => r.piece.name);
  if (!owned.length) return [...empty, 'Las piezas de la Colección que encuentres (Bolsa → Colección) acabarán aquí.'];
  return [`En las baldas: ${owned.join(', ')}.`, `${owned.length} de ${rows.length} piezas. Cada una con su historia de dónde salió.`];
}

/** La regla del valor, para enseñarla tal cual. */
export const VALUE_RULE = `Vale lo que pagaste. En Segunda Vuelta, con tique, dan el ${Math.round(RESALE_RATE * 100)} % (hasta ${RESALE_CAP} €). Las rarezas salen en su puesto algunos domingos y, vendidas, no vuelven esa jornada.`;
