export const TILE_SIZE = 32;
export const MAP_WIDTH_TILES = 50;
export const MAP_HEIGHT_TILES = 50;
export const WORLD_WIDTH = MAP_WIDTH_TILES * TILE_SIZE;
export const WORLD_HEIGHT = MAP_HEIGHT_TILES * TILE_SIZE;

export const CHARACTER_WIDTH = 32;
export const CHARACTER_HEIGHT = 48;
export const PLAYER_MOVE_SPEED = 156;

export const DEPTH_LAYERS = {
  GROUND: 0,
  GROUND_DETAIL: 10,
  HOUSE_FLOOR: 20,
  ENTITIES_BASE: 100,
  ROOM_VEIL: 5000,
  ROOM_WALL_CONTOUR: 5020,
  COVER_MAIN: 10000,
  COVER_EAVE: 10010,
  COVER_CHIMNEY: 10020,
  DAY_NIGHT_OVERLAY: 14900,
  VISION_OVERLAY: 15000,
  ROOF_SILHOUETTE: 15020,
  INTERACTION_HIGHLIGHT: 15030,
  INTERACTION_PROMPT: 15040,
  VISION_DEBUG: 20000,
} as const;

export const DEFAULT_VAULT_DURATIONS = {
  braceMs: 110,
  crossMs: 190,
  landMs: 110,
} as const;

/**
 * Curated 32-color earthy, desaturated survival palette.
 * Every pixel across provisional terrain, props, shadows, and characters uses only these colors.
 */
export const PALETTE = {
  // Outlines & Shadows (2)
  outlineDark: '#1c1a17',
  shadowEarth: '#272e22',

  // Water (4)
  waterDeep: '#2c3e45',
  waterMid: '#374d54',
  waterShallow: '#455f66',
  waterRipple: '#5e7a80',

  // Grass (4)
  grassDark: '#435037',
  grassMid: '#505f42',
  grassLight: '#5e6e4e',
  grassDry: '#6f7854',

  // Sand (4)
  sandWet: '#87775b',
  sandDark: '#9e8d6c',
  sandMid: '#b09f7c',
  sandLight: '#bfb08e',

  // Bark & Boots (4)
  barkOutline: '#33251c',
  barkDark: '#4a372a',
  barkMid: '#614937',
  barkLight: '#7a5e48',

  // Foliage Canopy (4)
  canopyDark: '#2b3822',
  canopyMid: '#3a4b2d',
  canopyLight: '#4a5e39',
  canopyHighlight: '#5b7047',

  // Stone (3)
  rockDark: '#464944',
  rockMid: '#5e615b',
  rockLight: '#777a73',

  // Character Clothes, Skin & Hair (7)
  jacketLight: '#9c8459',
  jacketDark: '#7d6743',
  scarfAccent: '#8f523d',
  shirtLight: '#c4b8a0',
  skinLight: '#c8a07c',
  skinShadow: '#a37d5d',
  trousers: '#3a3d40',
} as const;
