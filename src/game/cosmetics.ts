/** Things to collect: hats for the parents, meadow themes and home-meadow decorations. */

export interface Item {
  id: string;
  name: string;
  /** Acorns in the shop; null = only from an achievement. */
  price: number | null;
}

export const HATS: readonly Item[] = [
  { id: 'flower', name: 'Daisy', price: 120 },
  { id: 'bow', name: 'Ribbon bow', price: 160 },
  { id: 'leaf', name: 'Leaf cap', price: 200 },
  { id: 'beanie', name: 'Knit beanie', price: 260 },
  { id: 'straw', name: 'Straw hat', price: 320 },
  { id: 'party', name: 'Party hat', price: 380 },
  { id: 'crown', name: 'Little crown', price: null },
  { id: 'wreath', name: 'Flower crown', price: null },
];

export const THEMES: readonly Item[] = [
  { id: 'spring', name: 'Spring meadow', price: 0 },
  { id: 'autumn', name: 'Autumn woods', price: 700 },
  { id: 'blossom', name: 'Cherry blossom', price: 1100 },
  { id: 'snow', name: 'First snow', price: null },
  { id: 'night', name: 'Firefly night', price: null },
];

export interface Decor extends Item {
  /** Where it sits in the home meadow, 0–1 of its width and height. */
  x: number;
  y: number;
}

export const DECOR: readonly Decor[] = [
  { id: 'flowers', name: 'Flower bed', price: 150, x: 0.22, y: 0.86 },
  { id: 'mushrooms', name: 'Mushroom ring', price: 180, x: 0.84, y: 0.9 },
  { id: 'fence', name: 'Picket fence', price: 220, x: 0.5, y: 0.99 },
  { id: 'bench', name: 'Garden bench', price: 280, x: 0.1, y: 0.68 },
  { id: 'pond', name: 'Lily pond', price: 360, x: 0.68, y: 0.72 },
  { id: 'beehive', name: 'Beehive', price: 420, x: 0.93, y: 0.62 },
  { id: 'swing', name: 'Tree swing', price: 520, x: 0.36, y: 0.56 },
  { id: 'lanterns', name: 'Paper lanterns', price: 600, x: 0.6, y: 0.5 },
  { id: 'bridge', name: 'Little bridge', price: 750, x: 0.46, y: 0.78 },
  { id: 'windmill', name: 'Windmill', price: 900, x: 0.82, y: 0.47 },
  { id: 'cottage', name: 'Cottage', price: null, x: 0.13, y: 0.47 },
  { id: 'rainbow', name: 'Rainbow', price: null, x: 0.5, y: 0.06 },
];

export const hatById = (id: string | null) => HATS.find((h) => h.id === id) ?? null;
export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];
export const decorById = (id: string) => DECOR.find((d) => d.id === id) ?? null;
