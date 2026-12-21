// Aussehen der Spielfigur (Charakter-Anpassung). Als Liste von Palettenindizes, damit der Server es leicht prüfen kann.
export const SKINS = [0xffdcc0, 0xf1c08e, 0xd9a070, 0xb57a4c, 0x8a5634, 0x5e3a24, 0x9fd07a, 0xa6b8e8];
export const HAIR_STYLES = ['Kurz', 'Strubbelkopf', 'Pferdeschwanz', 'Irokese', 'Glatze', 'Wollmütze'];
export const HAIR_COLORS = [0x2a1a10, 0x5a3418, 0x9a5a28, 0xe0b050, 0xd84a20, 0xe8e4dc, 0x3a4ad8, 0xe050a0];
export const BEARDS = ['Keiner', 'Stoppeln', 'Schnauzer', 'Vollbart'];
export const CLOTH = [0x3a7ad8, 0xd84a3a, 0x4aa84a, 0xe8b830, 0x8a4ad0, 0x2a2a30, 0xe8e4dc, 0xe8783a, 0x3ab8b0, 0x6a4a2a];
export const EYES = [0x3a2a1a, 0x3a7ad8, 0x3a9a4a, 0x8a8a9a, 0xd8a020];

/** [Haut, Frisur, Haarfarbe, Bart, Oberteil, Hose, Augen] */
export type Look = number[];
export const LOOK_SIZES = [SKINS.length, HAIR_STYLES.length, HAIR_COLORS.length, BEARDS.length, CLOTH.length, CLOTH.length, EYES.length];
export const DEFAULT_LOOK: Look = [1, 0, 1, 0, 0, 9, 0];

/** Ungültige Werte (z. B. von manipulierten Clients) fallen auf den Standard zurück. */
export function cleanLook(v: unknown): Look {
  const a = Array.isArray(v) ? v : [];
  return LOOK_SIZES.map((n, i) => {
    const x = a[i];
    return Number.isInteger(x) && x >= 0 && x < n ? (x as number) : DEFAULT_LOOK[i];
  });
}
