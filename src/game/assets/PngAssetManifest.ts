import Phaser from 'phaser';
import { CHARACTER_HEIGHT, CHARACTER_WIDTH, TILE_SIZE } from '../constants';

export type PngTemplateCategory =
  | 'terrain'
  | 'foliage'
  | 'rock'
  | 'character'
  | 'item'
  | 'prop'
  | 'cabin';

export interface PngAssetTemplate {
  key: string;
  category: PngTemplateCategory;
  width: number;
  height: number;
  suggestedPath: string;
  layer: string;
  notes: string;
}

export interface PngSpriteManifestJson {
  textures?: Record<string, string>;
}

const DIRS = ['down', 'up', 'left', 'right'] as const;

const CHARACTER_TEMPLATES: PngAssetTemplate[] = DIRS.flatMap((dir) => [
  {
    key: `char-${dir}-idle`,
    category: 'character' as const,
    width: CHARACTER_WIDTH,
    height: CHARACTER_HEIGHT,
    suggestedPath: `/assets/sprites/characters/player-${dir}-idle.png`,
    layer: 'entities',
    notes: 'Personagem parado (âncora centro-inferior 0.5, 1.0)',
  },
  ...[0, 1, 2, 3].map((frame) => ({
    key: `char-${dir}-walk-${frame}`,
    category: 'character' as const,
    width: CHARACTER_WIDTH,
    height: CHARACTER_HEIGHT,
    suggestedPath: `/assets/sprites/characters/player-${dir}-walk-${frame}.png`,
    layer: 'entities',
    notes: `Quadro ${frame} de caminhada (âncora centro-inferior 0.5, 1.0)`,
  })),
]);

/**
 * Central catalog of PNG sprite templates sized for the 32x32 tile and 32x48 character scale.
 * Any texture missing an entry in `/assets/sprites/manifest.json` (or failing to load)
 * automatically falls back to its proportional procedural placeholder.
 */
export const PNG_ASSET_TEMPLATES: readonly PngAssetTemplate[] = [
  // Terrain (32x32)
  ...[0, 1, 2, 3].map((v) => ({
    key: `tile-grass-${v}`,
    category: 'terrain' as const,
    width: TILE_SIZE,
    height: TILE_SIZE,
    suggestedPath: `/assets/sprites/terrain/grass-${v}.png`,
    layer: 'ground',
    notes: 'Bloco de grama 32x32',
  })),
  ...[0, 1, 2, 3].map((v) => ({
    key: `tile-sand-${v}`,
    category: 'terrain' as const,
    width: TILE_SIZE,
    height: TILE_SIZE,
    suggestedPath: `/assets/sprites/terrain/sand-${v}.png`,
    layer: 'ground',
    notes: 'Bloco de areia 32x32',
  })),
  ...[0, 1, 2, 3].map((f) => ({
    key: `tile-water-${f}`,
    category: 'terrain' as const,
    width: TILE_SIZE,
    height: TILE_SIZE,
    suggestedPath: `/assets/sprites/terrain/water-${f}.png`,
    layer: 'ground',
    notes: 'Quadro animado de água 32x32',
  })),

  // Cabin separated layers (32x32 base grid + multi-tile covers)
  {
    key: 'house-floor',
    category: 'cabin',
    width: TILE_SIZE,
    height: TILE_SIZE,
    suggestedPath: '/assets/sprites/cabin/floor.png',
    layer: 'house-floor',
    notes: 'Piso interno de tábuas 32x32',
  },
  {
    key: 'house-porch-floor',
    category: 'cabin',
    width: TILE_SIZE,
    height: TILE_SIZE,
    suggestedPath: '/assets/sprites/cabin/porch-floor.png',
    layer: 'house-floor',
    notes: 'Deck/escada da varanda 32x32',
  },
  {
    key: 'house-door-threshold',
    category: 'cabin',
    width: TILE_SIZE,
    height: TILE_SIZE,
    suggestedPath: '/assets/sprites/cabin/door-threshold.png',
    layer: 'house-floor',
    notes: 'Soleira da porta externa 32x32',
  },
  {
    key: 'house-wall',
    category: 'cabin',
    width: TILE_SIZE,
    height: 44,
    suggestedPath: '/assets/sprites/cabin/wall.png',
    layer: 'walls',
    notes: 'Parede externa padrão (norte/laterais) 32x44 em perspectiva 3/4',
  },
  {
    key: 'house-divider-wall',
    category: 'cabin',
    width: TILE_SIZE,
    height: 44,
    suggestedPath: '/assets/sprites/cabin/divider-wall.png',
    layer: 'dividers',
    notes: 'Divisória interna entre cômodos 32x44',
  },
  {
    key: 'house-wall-front-high',
    category: 'cabin',
    width: TILE_SIZE,
    height: 44,
    suggestedPath: '/assets/sprites/cabin/wall-front-high.png',
    layer: 'front-wall-high',
    notes: 'Parede frontal alta (vista externa) 32x44',
  },
  {
    key: 'house-wall-front-low',
    category: 'cabin',
    width: TILE_SIZE,
    height: 44,
    suggestedPath: '/assets/sprites/cabin/wall-front-low.png',
    layer: 'front-wall-low',
    notes: 'Parede frontal rebaixada (vista interna, sem alterar colisão) 32x44',
  },
  {
    key: 'house-door-leaf',
    category: 'cabin',
    width: TILE_SIZE,
    height: 44,
    suggestedPath: '/assets/sprites/cabin/door-open.png',
    layer: 'doors',
    notes: 'Porta externa aberta 32x44',
  },
  {
    key: 'house-door-closed',
    category: 'cabin',
    width: TILE_SIZE,
    height: 44,
    suggestedPath: '/assets/sprites/cabin/door-closed.png',
    layer: 'doors',
    notes: 'Porta externa fechada 32x44',
  },
  {
    key: 'house-internal-door-open',
    category: 'cabin',
    width: TILE_SIZE,
    height: TILE_SIZE,
    suggestedPath: '/assets/sprites/cabin/internal-door-open.png',
    layer: 'doors',
    notes: 'Porta interna aberta 32x32',
  },
  {
    key: 'house-internal-door-closed',
    category: 'cabin',
    width: TILE_SIZE,
    height: 44,
    suggestedPath: '/assets/sprites/cabin/internal-door-closed.png',
    layer: 'doors',
    notes: 'Porta interna fechada 32x44',
  },
  {
    key: 'house-window',
    category: 'cabin',
    width: TILE_SIZE,
    height: 44,
    suggestedPath: '/assets/sprites/cabin/window-closed.png',
    layer: 'windows',
    notes: 'Janela fechada 32x44',
  },
  {
    key: 'house-window-open',
    category: 'cabin',
    width: TILE_SIZE,
    height: 44,
    suggestedPath: '/assets/sprites/cabin/window-open.png',
    layer: 'windows',
    notes: 'Janela aberta 32x44',
  },
  {
    key: 'house-roof',
    category: 'cabin',
    width: 360,
    height: 228,
    suggestedPath: '/assets/sprites/cabin/roof.png',
    layer: 'roof',
    notes: 'Telhado principal completo da cabana',
  },
  {
    key: 'house-porch-eave',
    category: 'cabin',
    width: 368,
    height: 60,
    suggestedPath: '/assets/sprites/cabin/porch-roof.png',
    layer: 'porch-roof',
    notes: 'Telhado da varanda / beiral frontal',
  },
  {
    key: 'house-chimney',
    category: 'cabin',
    width: 32,
    height: 48,
    suggestedPath: '/assets/sprites/cabin/chimney.png',
    layer: 'chimney',
    notes: 'Chaminé em camada própria acima do telhado',
  },

  // Props & furniture (2x scale)
  {
    key: 'prop-table',
    category: 'prop',
    width: 40,
    height: 36,
    suggestedPath: '/assets/sprites/props/table.png',
    layer: 'entities',
    notes: 'Mesa rústica de madeira',
  },
  {
    key: 'prop-crate',
    category: 'prop',
    width: 32,
    height: 32,
    suggestedPath: '/assets/sprites/props/crate.png',
    layer: 'entities',
    notes: 'Caixote decorativo',
  },
  {
    key: 'prop-storage-crate',
    category: 'prop',
    width: 32,
    height: 32,
    suggestedPath: '/assets/sprites/props/storage-crate.png',
    layer: 'entities',
    notes: 'Caixa de armazenamento interativa',
  },
  {
    key: 'prop-crate-moving',
    category: 'prop',
    width: 28,
    height: 28,
    suggestedPath: '/assets/sprites/props/moving-crate.png',
    layer: 'entities',
    notes: 'Objeto móvel de teste',
  },
  {
    key: 'prop-fence-h',
    category: 'prop',
    width: 32,
    height: 32,
    suggestedPath: '/assets/sprites/props/fence-h.png',
    layer: 'entities',
    notes: 'Cerca baixa pulável (1 bloco de largura)',
  },
  {
    key: 'prop-water-barrel',
    category: 'prop',
    width: 32,
    height: 36,
    suggestedPath: '/assets/sprites/props/water-barrel.png',
    layer: 'entities',
    notes: 'Barril de água potável',
  },
  {
    key: 'prop-bed',
    category: 'prop',
    width: 32,
    height: 44,
    suggestedPath: '/assets/sprites/props/bed.png',
    layer: 'entities',
    notes: 'Cama da cabana',
  },

  // Items (20x20)
  {
    key: 'item-branch',
    category: 'item',
    width: 20,
    height: 20,
    suggestedPath: '/assets/sprites/items/branch.png',
    layer: 'entities',
    notes: 'Galho no chão',
  },
  {
    key: 'item-small_stone',
    category: 'item',
    width: 20,
    height: 20,
    suggestedPath: '/assets/sprites/items/small-stone.png',
    layer: 'entities',
    notes: 'Pedra pequena',
  },
  {
    key: 'item-coconut',
    category: 'item',
    width: 20,
    height: 20,
    suggestedPath: '/assets/sprites/items/coconut.png',
    layer: 'entities',
    notes: 'Coco',
  },
  {
    key: 'item-empty_bottle',
    category: 'item',
    width: 20,
    height: 20,
    suggestedPath: '/assets/sprites/items/empty-bottle.png',
    layer: 'entities',
    notes: 'Garrafa vazia',
  },
  {
    key: 'item-water_bottle',
    category: 'item',
    width: 20,
    height: 20,
    suggestedPath: '/assets/sprites/items/water-bottle.png',
    layer: 'entities',
    notes: 'Garrafa com água',
  },
  {
    key: 'item-canned_food',
    category: 'item',
    width: 20,
    height: 20,
    suggestedPath: '/assets/sprites/items/canned-food.png',
    layer: 'entities',
    notes: 'Lata de comida',
  },

  // Foliage & Rocks
  ...[0, 1, 2].map((v) => ({
    key: `tree-trunk-${v}`,
    category: 'foliage' as const,
    width: 36,
    height: 40,
    suggestedPath: `/assets/sprites/nature/tree-trunk-${v}.png`,
    layer: 'entities',
    notes: `Tronco de árvore variação ${v}`,
  })),
  ...[0, 1, 2].map((v) => ({
    key: `tree-canopy-${v}`,
    category: 'foliage' as const,
    width: 68,
    height: 64,
    suggestedPath: `/assets/sprites/nature/tree-canopy-${v}.png`,
    layer: 'cover',
    notes: `Copa de árvore variação ${v}`,
  })),
  ...[0, 1, 2].map((v) => ({
    key: `rock-${v}`,
    category: 'rock' as const,
    width: 40,
    height: 36,
    suggestedPath: `/assets/sprites/nature/rock-${v}.png`,
    layer: 'entities',
    notes: `Pedra variação ${v}`,
  })),

  ...CHARACTER_TEMPLATES,
];

export const PNG_MANIFEST_URL = '/assets/sprites/manifest.json';

/**
 * Queues optional PNG textures declared in `/assets/sprites/manifest.json` during Phaser preload.
 * Any missing or failed PNG automatically falls back to procedural placeholder textures in `create()`.
 */
export function preloadOptionalPngAssets(scene: Phaser.Scene): string[] {
  const queuedKeys: string[] = [];
  const manifestCacheKey = 'png-sprite-manifest';

  scene.load.on(
    `filecomplete-json-${manifestCacheKey}`,
    (_key: string, _type: string, data: unknown) => {
      if (!data || typeof data !== 'object') {
        return;
      }
      const textures = (data as PngSpriteManifestJson).textures;
      if (!textures || typeof textures !== 'object') {
        return;
      }

      for (const [textureKey, path] of Object.entries(textures)) {
        if (
          typeof path === 'string' &&
          path.trim().length > 0 &&
          !scene.textures.exists(textureKey)
        ) {
          queuedKeys.push(textureKey);
          scene.load.image(textureKey, path.trim());
        }
      }
    }
  );

  scene.load.json(manifestCacheKey, PNG_MANIFEST_URL);
  return queuedKeys;
}

/**
 * Ensures loaded custom PNG textures use crisp nearest-neighbor pixel filtering.
 */
export function applyNearestFilterToLoadedPngs(
  scene: Phaser.Scene,
  keys: readonly string[]
): void {
  for (const key of keys) {
    if (scene.textures.exists(key)) {
      scene.textures
        .get(key)
        .setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
  }
}
