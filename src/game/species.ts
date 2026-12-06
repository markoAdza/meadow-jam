/** The animal families. Each one has its own color *and* silhouette (drawn in render/sprites.ts). */
export interface Species {
  id: string;
  name: string;
  /** "Foxes", "Mice": the family as a group. */
  plural: string;
  baby: string;
  babies: string;
  /** First level this family can appear in. */
  unlock: number;
}

export const SPECIES: readonly Species[] = [
  { id: 'duck', name: 'Duck', plural: 'Ducks', baby: 'duckling', babies: 'ducklings', unlock: 1 },
  { id: 'bunny', name: 'Bunny', plural: 'Bunnies', baby: 'bunny kit', babies: 'bunny kits', unlock: 1 },
  { id: 'cat', name: 'Cat', plural: 'Cats', baby: 'kitten', babies: 'kittens', unlock: 3 },
  { id: 'fox', name: 'Fox', plural: 'Foxes', baby: 'fox kit', babies: 'fox kits', unlock: 6 },
  { id: 'frog', name: 'Frog', plural: 'Frogs', baby: 'froglet', babies: 'froglets', unlock: 10 },
  { id: 'bear', name: 'Bear', plural: 'Bears', baby: 'cub', babies: 'cubs', unlock: 16 },
  { id: 'hedgehog', name: 'Hedgehog', plural: 'Hedgehogs', baby: 'hoglet', babies: 'hoglets', unlock: 24 },
  { id: 'mouse', name: 'Mouse', plural: 'Mice', baby: 'mouse pup', babies: 'mouse pups', unlock: 34 },
];

/** Species indices that exist by `level`. */
export function unlockedSpecies(level: number): number[] {
  return SPECIES.flatMap((s, i) => (s.unlock <= level ? [i] : []));
}

/** The species whose first level is exactly `level`, if any. */
export function speciesIntroducedAt(level: number): number[] {
  return SPECIES.flatMap((s, i) => (s.unlock === level && level > 1 ? [i] : []));
}
