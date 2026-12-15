/**
 * FUN-02 · La colección: piezas singulares que ya se venden en el Gran Rastro (data/catalogs.ts, data/retail.ts). No
 * hay tienda, inventario ni economía nuevos: se compran en su puesto (las rarezas, sólo los domingos que salen,
 * systems/Rastro.weekStock), se guardan en la bolsa o el armario y se revenden en Segunda Vuelta con su tique
 * (systems/Retail). Aquí sólo está qué cuenta como pieza de colección y cómo se encuentra; la lógica, en
 * systems/Collection.ts, y se consulta desde la Bolsa.
 */
export type CollectionCategory = 'Cámaras' | 'Vinilos' | 'Relojes' | 'Zapatillas' | 'Libros' | 'La ciudad';

export interface CollectionPiece {
  id: string;
  /** item: en la bolsa (data/items.ts); garment: en el armario (data/retail.ts). */
  kind: 'item' | 'garment';
  category: CollectionCategory;
  name: string;
  /** Sólo sale algunos domingos (systems/Rastro.RARE_BY_VENDOR). */
  rare: boolean;
  /** Dónde buscarla, dicho como pista: sin coordenadas ni marcas en el mapa. */
  where: string;
}

const RASTRO = 'el Gran Rastro del Casco Antiguo, los domingos de 9 a 3';

export const COLLECTION: readonly CollectionPiece[] = [
  { id: 'rastro-camera', kind: 'item', category: 'Cámaras', name: 'Cámara analógica compacta', rare: false, where: `El puesto de cámaras de ${RASTRO}.` },
  { id: 'rastro-camera-slr', kind: 'item', category: 'Cámaras', name: 'Réflex analógica', rare: true, where: `El puesto de cámaras de ${RASTRO}, si ese domingo la saca.` },
  { id: 'rastro-vinyl-first', kind: 'item', category: 'Vinilos', name: 'Vinilo de primera edición', rare: true, where: `El puesto de discos de ${RASTRO}, algunos domingos.` },
  { id: 'rastro-pocketwatch', kind: 'item', category: 'Relojes', name: 'Reloj de bolsillo de latón', rare: false, where: `El puesto de antigüedades de ${RASTRO}.` },
  { id: 'rastro-wristwatch', kind: 'item', category: 'Relojes', name: 'Reloj de pulsera automático', rare: true, where: `El puesto de antigüedades de ${RASTRO}, algunos domingos.` },
  { id: 'zapatilla-edicion', kind: 'garment', category: 'Zapatillas', name: 'Zapatillas edición limitada', rare: false, where: `La caja sin estrenar del puesto de zapatillas de ${RASTRO}.` },
  { id: 'rastro-book-signed', kind: 'item', category: 'Libros', name: 'Libro firmado por la autora', rare: true, where: `El puesto de libros de ${RASTRO}, algunos domingos.` },
  { id: 'rastro-tram-plate', kind: 'item', category: 'La ciudad', name: 'Placa de parada del tranvía', rare: true, where: `El puesto de antigüedades de ${RASTRO}, algunos domingos.` },
  { id: 'rastro-metro-ticket', kind: 'item', category: 'La ciudad', name: 'Billete de la inauguración del metro', rare: true, where: `El puesto de antigüedades de ${RASTRO}, algunos domingos.` },
];
