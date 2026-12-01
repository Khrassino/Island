export type Direction4 = 'down' | 'up' | 'left' | 'right';

export type TileTerrain = 'grass' | 'sand' | 'water';

export interface MoveVector {
  x: number;
  y: number;
}

/**
 * Separates movement collision from line-of-sight occlusion
 * for every tile and world object (used across Stages 1, 2, and 3).
 */
export interface BlockingProperties {
  blocksMovement: boolean;
  blocksSight: boolean;
  blocksSightWhenOutside?: boolean;
}

export interface TileCell extends BlockingProperties {
  x: number;
  y: number;
  terrain: TileTerrain;
  variant: number;
}

export type VaultPhase = 'brace' | 'cross' | 'land';

export interface VaultPhaseDurations {
  braceMs: number;
  crossMs: number;
  landMs: number;
}

export interface WorldObjectDescriptor extends BlockingProperties {
  id: string;
  kind: 'tree' | 'rock' | 'wall' | 'window' | 'door' | 'fence';
  tileX: number;
  tileY: number;
  worldX: number;
  worldY: number;
}
