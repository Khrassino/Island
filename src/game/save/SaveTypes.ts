import { ItemId } from '../items/ItemData';
import { SerializedGameClock } from '../time/GameClock';
import { Direction4 } from '../types';

export const SAVE_FORMAT_VERSION = 2;
export const LEGACY_WORLD_WIDTH_V1 = 800;
export const LEGACY_WORLD_HEIGHT_V1 = 800;

export type ManualSaveSlotId = 'slot-1' | 'slot-2' | 'slot-3';
export type SaveSlotId = ManualSaveSlotId | 'autosave';

export const MANUAL_SAVE_SLOT_IDS: readonly ManualSaveSlotId[] = [
  'slot-1',
  'slot-2',
  'slot-3',
];

export interface SavedInventorySlot {
  itemId: ItemId;
  quantity: number;
}

export interface SavedInventoryState {
  maxWeight: number;
  slots: SavedInventorySlot[];
}

export interface SavedNeedsState {
  health: number;
  hunger: number;
  thirst: number;
  energy: number;
  sleep: number;
}

export interface SavedCharacterState {
  id: string;
  x: number;
  y: number;
  facing: Direction4;
  aimAngle: number;
  needs: SavedNeedsState;
  inventory: SavedInventoryState;
}

export interface SavedWorldItemState {
  id: string;
  itemId: ItemId;
  quantity: number;
  x: number;
  y: number;
  isInitialFixed: boolean;
}

export interface SavedContainerState {
  id: string;
  inventory: SavedInventoryState;
}

export interface SavedToggleableObjectState {
  id: string;
  isOpen: boolean;
}

export interface SavedMovableObjectState {
  id: string;
  x: number;
  y: number;
  movingToEnd: boolean;
  pauseTimerMs: number;
}

export interface SaveFileData {
  version: number;
  savedAt: string;
  clock: SerializedGameClock;
  characters: SavedCharacterState[];
  worldItems: SavedWorldItemState[];
  collectedFixedItemIds: string[];
  nextDroppedItemSeq: number;
  containers: SavedContainerState[];
  doors: SavedToggleableObjectState[];
  windows: SavedToggleableObjectState[];
  movableObjects: SavedMovableObjectState[];
}

export interface SaveSlotSummary {
  slotId: SaveSlotId;
  label: string;
  isAutosave: boolean;
  occupied: boolean;
  savedAt?: string;
  day?: number;
  formattedTime?: string;
  playerHealth?: number;
  version?: number;
  corrupted?: boolean;
}
