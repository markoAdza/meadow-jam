/**
 * Things to collect. Each family (species) dresses on its own: a hat, neckwear, something for the face,
 * a cart style, a name tag and a going-home trail. Bought once, an item can be worn by any family.
 * Plus meadow themes and home-meadow decorations.
 *
 * Cart styles are patterns and trims drawn over the family's own color, never a recolor:
 * each family must stay one color plus one silhouette.
 */

export interface Item {
  id: string;
  name: string;
  /** Acorns in the shop; 0 = free; null = only from an achievement. */
  price: number | null;
}

/** What a family can wear. */
export type Slot = 'hat' | 'neck' | 'face' | 'cart' | 'tag' | 'trail';
export const SLOTS: readonly Slot[] = ['hat', 'neck', 'face', 'cart', 'tag', 'trail'];

/** Everything sold in the shop, by shelf. */
export type Shelf = Slot | 'theme' | 'decor';

/** Keys of Profile.owned. */
export type OwnedKey = 'hats' | 'neck' | 'face' | 'cart' | 'tags' | 'trails' | 'themes' | 'decor';

export const HATS: readonly Item[] = [
  { id: 'cherry', name: 'Cherry clip', price: 90 },
  { id: 'flower', name: 'Daisy', price: 120 },
  { id: 'bow', name: 'Ribbon bow', price: 160 },
  { id: 'beret', name: 'Beret', price: 180 },
  { id: 'leaf', name: 'Leaf cap', price: 200 },
  { id: 'sailor', name: 'Sailor cap', price: 240 },
  { id: 'beanie', name: 'Knit beanie', price: 260 },
  { id: 'mushroom', name: 'Mushroom cap', price: 280 },
  { id: 'straw', name: 'Straw hat', price: 320 },
  { id: 'chef', name: 'Chef hat', price: 340 },
  { id: 'party', name: 'Party hat', price: 380 },
  { id: 'cowboy', name: 'Cowboy hat', price: 420 },
  { id: 'tophat', name: 'Top hat', price: 460 },
  { id: 'santa', name: 'Santa hat', price: 480 },
  { id: 'headphones', name: 'Headphones', price: 500 },
  { id: 'antlers', name: 'Antlers', price: 520 },
  { id: 'wizard', name: 'Wizard hat', price: 560 },
  { id: 'crown', name: 'Little crown', price: null },
  { id: 'wreath', name: 'Flower crown', price: null },
  { id: 'halo', name: 'Halo', price: null },
];

export const NECKWEAR: readonly Item[] = [
  { id: 'bowtie', name: 'Bow tie', price: 80 },
  { id: 'bandana', name: 'Bandana', price: 120 },
  { id: 'scarf', name: 'Knit scarf', price: 140 },
  { id: 'bell', name: 'Bell collar', price: 180 },
  { id: 'sailorcollar', name: 'Sailor collar', price: 220 },
  { id: 'lei', name: 'Flower lei', price: 260 },
  { id: 'locket', name: 'Heart locket', price: 300 },
  { id: 'pearls', name: 'Pearls', price: 340 },
];

export const FACES: readonly Item[] = [
  { id: 'freckles', name: 'Freckles', price: 60 },
  { id: 'starcheeks', name: 'Star cheeks', price: 110 },
  { id: 'round', name: 'Round glasses', price: 160 },
  { id: 'mustache', name: 'Little mustache', price: 200 },
  { id: 'sunnies', name: 'Sunglasses', price: 240 },
  { id: 'heartshades', name: 'Heart shades', price: 300 },
  { id: 'monocle', name: 'Monocle', price: 360 },
];

export const CARTS: readonly Item[] = [
  { id: 'stripes', name: 'Stripes', price: 100 },
  { id: 'dots', name: 'Polka dots', price: 120 },
  { id: 'gingham', name: 'Gingham', price: 180 },
  { id: 'flowers', name: 'Little flowers', price: 220 },
  { id: 'stars', name: 'Stars', price: 260 },
  { id: 'hearts', name: 'Hearts', price: 300 },
  { id: 'bunting', name: 'Bunting flags', price: 380 },
  { id: 'rainbow', name: 'Rainbow trim', price: null },
];

export const TAGS: readonly Item[] = [
  { id: 'paper', name: 'Paper tag', price: 60 },
  { id: 'heart', name: 'Heart tag', price: 140 },
  { id: 'star', name: 'Star tag', price: 180 },
  { id: 'flower', name: 'Flower tag', price: 200 },
  { id: 'wood', name: 'Wooden sign', price: 260 },
  { id: 'gold', name: 'Golden tag', price: null },
];

export const TRAILS: readonly Item[] = [
  { id: 'hearts', name: 'Hearts', price: 0 },
  { id: 'sparkles', name: 'Sparkles', price: 150 },
  { id: 'leaves', name: 'Leaves', price: 180 },
  { id: 'petals', name: 'Petals', price: 200 },
  { id: 'bubbles', name: 'Bubbles', price: 220 },
  { id: 'notes', name: 'Music notes', price: 280 },
  { id: 'stars', name: 'Stars', price: 320 },
];

export const THEMES: readonly Item[] = [
  { id: 'spring', name: 'Spring meadow', price: 0 },
  { id: 'autumn', name: 'Autumn woods', price: 700 },
  { id: 'lavender', name: 'Lavender fields', price: 900 },
  { id: 'blossom', name: 'Cherry blossom', price: 1100 },
  { id: 'seaside', name: 'Sunny seaside', price: 1300 },
  { id: 'snow', name: 'First snow', price: null },
  { id: 'night', name: 'Firefly night', price: null },
];

export interface Decor extends Item {
  /** Where it sits in the home meadow, 0–1 of its width and height. */
  x: number;
  y: number;
  /** Floats in the sky, so it never shows beside the play board. */
  sky?: boolean;
}

export const DECOR: readonly Decor[] = [
  { id: 'flowers', name: 'Flower bed', price: 150, x: 0.22, y: 0.86 },
  { id: 'mushrooms', name: 'Mushroom ring', price: 180, x: 0.84, y: 0.9 },
  { id: 'fence', name: 'Picket fence', price: 220, x: 0.5, y: 0.99 },
  { id: 'bench', name: 'Garden bench', price: 280, x: 0.17, y: 0.73 },
  { id: 'sunflowers', name: 'Sunflowers', price: 300, x: 0.28, y: 0.72 },
  { id: 'pond', name: 'Lily pond', price: 360, x: 0.68, y: 0.72 },
  { id: 'picnic', name: 'Picnic blanket', price: 380, x: 0.6, y: 0.9 },
  { id: 'beehive', name: 'Beehive', price: 420, x: 0.93, y: 0.62 },
  { id: 'birdhouse', name: 'Birdhouse', price: 460, x: 0.955, y: 0.5 },
  { id: 'swing', name: 'Tree swing', price: 520, x: 0.36, y: 0.56 },
  { id: 'pumpkins', name: 'Pumpkin patch', price: 540, x: 0.08, y: 0.9 },
  { id: 'lanterns', name: 'Paper lanterns', price: 600, x: 0.6, y: 0.5 },
  { id: 'well', name: 'Wishing well', price: 640, x: 0.925, y: 0.8 },
  { id: 'scarecrow', name: 'Scarecrow', price: 700, x: 0.065, y: 0.63 },
  { id: 'bridge', name: 'Little bridge', price: 750, x: 0.46, y: 0.78 },
  { id: 'kite', name: 'Kite', price: 820, x: 0.22, y: 0.27, sky: true },
  { id: 'windmill', name: 'Windmill', price: 900, x: 0.82, y: 0.47 },
  { id: 'balloon', name: 'Hot-air balloon', price: 1100, x: 0.74, y: 0.24, sky: true },
  { id: 'cottage', name: 'Cottage', price: null, x: 0.13, y: 0.47 },
  { id: 'rainbow', name: 'Rainbow', price: null, x: 0.5, y: 0.06, sky: true },
];

export const SHELVES: Record<Shelf, { items: readonly Item[]; owned: OwnedKey; name: string }> = {
  hat: { items: HATS, owned: 'hats', name: 'Hats' },
  neck: { items: NECKWEAR, owned: 'neck', name: 'Neckwear' },
  face: { items: FACES, owned: 'face', name: 'Faces' },
  cart: { items: CARTS, owned: 'cart', name: 'Carts' },
  tag: { items: TAGS, owned: 'tags', name: 'Name tags' },
  trail: { items: TRAILS, owned: 'trails', name: 'Trails' },
  theme: { items: THEMES, owned: 'themes', name: 'Meadows' },
  decor: { items: DECOR, owned: 'decor', name: 'Home' },
};

export const itemOf = (shelf: Shelf, id: string | null): Item | null => (id === null ? null : SHELVES[shelf].items.find((x) => x.id === id) ?? null);
export const hatById = (id: string | null) => itemOf('hat', id);
export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0];
export const decorById = (id: string) => DECOR.find((d) => d.id === id) ?? null;

/** Cute names for the "surprise me" button, per species index. */
export const NAME_IDEAS: readonly string[][] = [
  ['Puddles', 'Waddles', 'Sunny', 'Quackers', 'Biscuit'],
  ['Clover', 'Thumper', 'Mochi', 'Pip', 'Hazel'],
  ['Whiskers', 'Mittens', 'Luna', 'Noodle', 'Pebble'],
  ['Ember', 'Rusty', 'Maple', 'Ginger', 'Copper'],
  ['Lily', 'Hopper', 'Pickle', 'Ribbit', 'Basil'],
  ['Honey', 'Bramble', 'Cocoa', 'Teddy', 'Toffee'],
  ['Prickles', 'Bean', 'Acorn', 'Thistle', 'Button'],
  ['Crumbs', 'Squeak', 'Nibbles', 'Poppy', 'Pip'],
];
