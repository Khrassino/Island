export type ItemId =
  | 'branch'
  | 'small_stone'
  | 'coconut'
  | 'empty_bottle'
  | 'water_bottle'
  | 'canned_food';

export type ItemCategory = 'Recurso' | 'Alimento' | 'Recipiente';

export interface ItemDefinition {
  id: ItemId;
  name: string;
  weight: number;
  maxStack: number;
  category: ItemCategory;
  textureKey: string;
  useLabel?: string;
}

/**
 * Central data registry for survival items.
 * Add new items here to automatically support world spawns, inventory stacks, and containers.
 */
export const ITEM_DEFINITIONS: Record<ItemId, ItemDefinition> = {
  branch: {
    id: 'branch',
    name: 'Galho',
    weight: 0.4,
    maxStack: 8,
    category: 'Recurso',
    textureKey: 'item-branch',
  },
  small_stone: {
    id: 'small_stone',
    name: 'Pedra pequena',
    weight: 0.5,
    maxStack: 8,
    category: 'Recurso',
    textureKey: 'item-small_stone',
  },
  coconut: {
    id: 'coconut',
    name: 'Coco',
    weight: 1.2,
    maxStack: 4,
    category: 'Alimento',
    textureKey: 'item-coconut',
    useLabel: 'Comer',
  },
  empty_bottle: {
    id: 'empty_bottle',
    name: 'Garrafa vazia',
    weight: 0.3,
    maxStack: 5,
    category: 'Recipiente',
    textureKey: 'item-empty_bottle',
  },
  water_bottle: {
    id: 'water_bottle',
    name: 'Garrafa com água',
    weight: 0.8,
    maxStack: 5,
    category: 'Alimento',
    textureKey: 'item-water_bottle',
    useLabel: 'Beber',
  },
  canned_food: {
    id: 'canned_food',
    name: 'Lata de comida',
    weight: 0.8,
    maxStack: 6,
    category: 'Alimento',
    textureKey: 'item-canned_food',
    useLabel: 'Comer',
  },
};

export const ALL_ITEM_IDS: readonly ItemId[] = Object.keys(
  ITEM_DEFINITIONS
) as ItemId[];

export function getItemDefinition(itemId: ItemId): ItemDefinition {
  return ITEM_DEFINITIONS[itemId];
}
