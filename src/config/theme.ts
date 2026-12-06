/**
 * Design tokens for the canvas. Keep in sync with :root in styles/main.css.
 * "Gouache meadow": hay paper, Prussian ink, leaf, honey, berry.
 */

export const INK = '#2E3A4B';
export const INK_SOFT = '#6B7486';
export const PAPER = '#F4EFD8';
export const PAPER_HI = '#FBF8EC';
export const HONEY = '#EFB23A';
export const BERRY = '#C9546C';
export const LEAF = '#7FA36B';

export const FONT_DISPLAY = 'Grandstander';
export const FONT_UI = 'Nunito';

export interface SpeciesLook {
  /** Main fur/feather color. */
  body: string;
  /** Darker shade for the cart and shading. */
  deep: string;
  /** Muzzle, belly, inner ears. */
  light: string;
  /** Beak, nose or detail. */
  accent: string;
}

/** One color + one silhouette per family (shapes are drawn in render/sprites.ts). */
export const SPECIES_LOOK: readonly SpeciesLook[] = [
  { body: '#F6CF4E', deep: '#D9A62A', light: '#FCE9A6', accent: '#EE8A3C' }, // duck
  { body: '#F3A6BC', deep: '#D97893', light: '#FFF1F4', accent: '#E0607F' }, // bunny
  { body: '#86A9D8', deep: '#5D82B6', light: '#DCE8F7', accent: '#E88FA3' }, // cat
  { body: '#EC8A4B', deep: '#C7652B', light: '#FFF4E6', accent: '#3A2F2A' }, // fox
  { body: '#8CC46E', deep: '#5E9A48', light: '#E1F2CF', accent: '#E9798D' }, // frog
  { body: '#A47A5C', deep: '#7D573C', light: '#E7CFB4', accent: '#3A2F2A' }, // bear
  { body: '#A994D8', deep: '#7E68B5', light: '#F1E8D6', accent: '#3A2F2A' }, // hedgehog
  { body: '#64B9B0', deep: '#3E918A', light: '#D8F0EC', accent: '#E88FA3' }, // mouse
];

export interface ThemeLook {
  /** Top of the home-meadow sky. */
  sky: string;
  /** Near ground of the home meadow, where families wander (defaults to the pad color). */
  hill?: string;
  /** Top and bottom of the play-screen sky/background. */
  bgTop: string;
  bgBottom: string;
  /** The clearing the jam sits in. */
  ground: string;
  groundEdge: string;
  /** Faint grid dots in the clearing. */
  groundDot: string;
  /** The winding path the babies wait on. */
  path: string;
  pathEdge: string;
  /** Waiting-spot pads. */
  pad: string;
  padEdge: string;
  grass: string;
  /** Little decorative bits (flowers, leaves, snowflakes, fireflies). */
  bits: string[];
  rock: string;
  /** Text and outline on this background. */
  ink: string;
  dark: boolean;
}

export const THEME_LOOK: Record<string, ThemeLook> = {
  spring: {
    sky: '#E6F0EC',
    bgTop: '#DCEBC9',
    bgBottom: '#C9DFAE',
    ground: '#EFE4C2',
    groundEdge: '#D8C796',
    groundDot: '#E0D2A6',
    path: '#E9DCB4',
    pathEdge: '#CDB985',
    pad: '#B9D69A',
    padEdge: '#8DB46E',
    grass: '#9CC27C',
    bits: ['#F6CF4E', '#F3A6BC', '#FFFFFF', '#A994D8'],
    rock: '#A9A69B',
    ink: INK,
    dark: false,
  },
  autumn: {
    sky: '#F6E4C6',
    bgTop: '#F1DFC0',
    bgBottom: '#E6C99B',
    ground: '#F2E6CC',
    groundEdge: '#D9BE8E',
    groundDot: '#E5D2AE',
    path: '#EBD6AE',
    pathEdge: '#C9A672',
    pad: '#E2B776',
    padEdge: '#C38E4A',
    grass: '#C9A15E',
    bits: ['#D9662F', '#E9A23B', '#B8462F', '#8F6A3A'],
    rock: '#9C9488',
    ink: INK,
    dark: false,
  },
  blossom: {
    sky: '#FBE9EE',
    bgTop: '#F7E1E6',
    bgBottom: '#EDCBD5',
    ground: '#F8EEE6',
    groundEdge: '#E3CDC3',
    groundDot: '#EDDDD5',
    path: '#F3E3DA',
    pathEdge: '#D9BDB2',
    pad: '#C9DDB4',
    padEdge: '#9DBE84',
    grass: '#A9C98E',
    bits: ['#F6B6C8', '#FFFFFF', '#F59AB2', '#FBD3DE'],
    rock: '#B1A9A6',
    ink: INK,
    dark: false,
  },
  lavender: {
    sky: '#F1EDF8',
    bgTop: '#E4DEF0',
    bgBottom: '#D2C7E6',
    ground: '#F5F0E7',
    groundEdge: '#DCCFBE',
    groundDot: '#E8DFD3',
    path: '#EFE7DB',
    pathEdge: '#CDBFA9',
    pad: '#C2D3AC',
    padEdge: '#93AE7E',
    grass: '#A79CCB',
    bits: ['#A994D8', '#C9B9EC', '#FFFFFF', '#8B76C3'],
    rock: '#A8A4AF',
    ink: INK,
    dark: false,
  },
  seaside: {
    sky: '#E4F4F8',
    bgTop: '#D3EBF1',
    bgBottom: '#B9DCE7',
    hill: '#F1E3BF',
    ground: '#F7EDD3',
    groundEdge: '#E0CC9C',
    groundDot: '#ECDFBA',
    path: '#F3E6C5',
    pathEdge: '#D7C08F',
    pad: '#AED9DF',
    padEdge: '#7DB7C3',
    grass: '#A3CDB4',
    bits: ['#FFFFFF', '#F3A6BC', '#86C6D8', '#F6CF4E'],
    rock: '#B0A99C',
    ink: INK,
    dark: false,
  },
  snow: {
    sky: '#EEF4F9',
    bgTop: '#E4EEF5',
    bgBottom: '#D3E2EE',
    ground: '#F7FAFC',
    groundEdge: '#C9D9E6',
    groundDot: '#E3ECF3',
    path: '#EEF3F7',
    pathEdge: '#C2D3E0',
    pad: '#CFE0EC',
    padEdge: '#9FBCD2',
    grass: '#B7CBD9',
    bits: ['#FFFFFF', '#E6F0F8', '#CFE0EE'],
    rock: '#9FA6AE',
    ink: INK,
    dark: false,
  },
  night: {
    sky: '#1B2438',
    bgTop: '#26324A',
    bgBottom: '#1E2A3E',
    ground: '#3A4A63',
    groundEdge: '#2B3850',
    groundDot: '#43546F',
    path: '#3F4F69',
    pathEdge: '#2C3A52',
    pad: '#4C6481',
    padEdge: '#344862',
    grass: '#36506A',
    bits: ['#F9E27A', '#FCEFA8', '#E9D45C'],
    rock: '#6E7787',
    ink: '#EAE6D6',
    dark: true,
  },
};

export const themeLook = (id: string) => THEME_LOOK[id] ?? THEME_LOOK.spring;
