import { WORLD_HEIGHT, WORLD_WIDTH } from '../constants';
import { ALL_ITEM_IDS, ItemId } from '../items/ItemData';
import { Direction4 } from '../types';
import {
  LEGACY_WORLD_HEIGHT_V1,
  LEGACY_WORLD_WIDTH_V1,
  SAVE_FORMAT_VERSION,
  SavedCharacterState,
  SavedContainerState,
  SavedInventorySlot,
  SavedInventoryState,
  SavedMovableObjectState,
  SavedNeedsState,
  SavedToggleableObjectState,
  SavedWorldItemState,
  SaveFileData,
} from './SaveTypes';

export type SaveValidationResult =
  | { ok: true; data: SaveFileData; migratedFromVersion?: number }
  | { ok: false; error: string };

const VALID_DIRECTIONS: readonly Direction4[] = ['up', 'down', 'left', 'right'];
const VALID_ITEM_IDS = new Set<string>(ALL_ITEM_IDS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateInventory(
  raw: unknown,
  label: string
): SavedInventoryState | string {
  if (!isRecord(raw)) {
    return `${label}: inventário inválido.`;
  }
  if (!isFiniteNumber(raw.maxWeight) || raw.maxWeight <= 0) {
    return `${label}: peso máximo inválido.`;
  }
  if (!Array.isArray(raw.slots)) {
    return `${label}: lista de itens inválida.`;
  }

  const slots: SavedInventorySlot[] = [];
  for (let i = 0; i < raw.slots.length; i++) {
    const slot = raw.slots[i];
    if (!isRecord(slot)) {
      return `${label}: espaço ${i + 1} inválido.`;
    }
    if (typeof slot.itemId !== 'string' || !VALID_ITEM_IDS.has(slot.itemId)) {
      return `${label}: item desconhecido (${String(slot.itemId)}).`;
    }
    if (
      !isFiniteNumber(slot.quantity) ||
      !Number.isInteger(slot.quantity) ||
      slot.quantity <= 0
    ) {
      return `${label}: quantidade inválida no espaço ${i + 1}.`;
    }
    slots.push({
      itemId: slot.itemId as ItemId,
      quantity: slot.quantity,
    });
  }

  return {
    maxWeight: raw.maxWeight,
    slots,
  };
}

function validateNeeds(raw: unknown, label: string): SavedNeedsState | string {
  if (!isRecord(raw)) {
    return `${label}: necessidades inválidas.`;
  }
  const keys: Array<keyof SavedNeedsState> = [
    'health',
    'hunger',
    'thirst',
    'energy',
    'sleep',
  ];
  const out: Partial<SavedNeedsState> = {};
  for (const key of keys) {
    const v = raw[key];
    if (!isFiniteNumber(v) || v < 0 || v > 100) {
      return `${label}: valor de "${key}" fora de 0–100.`;
    }
    out[key] = v;
  }
  return out as SavedNeedsState;
}

/**
 * Validates any parsed JSON or IndexedDB record before loading it into the game.
 */
export function validateSaveFile(raw: unknown): SaveValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Estrutura raiz inválida.' };
  }

  if (
    !isFiniteNumber(raw.version) ||
    !Number.isInteger(raw.version) ||
    (raw.version !== 1 && raw.version !== SAVE_FORMAT_VERSION)
  ) {
    return {
      ok: false,
      error: `Versão incompatível (${String(raw.version ?? 'ausente')}; suportadas v1 e v${SAVE_FORMAT_VERSION}).`,
    };
  }

  const isLegacyV1 = raw.version === 1;
  const coordScale = isLegacyV1 ? 2 : 1;
  const inputMaxWidth = isLegacyV1 ? LEGACY_WORLD_WIDTH_V1 : WORLD_WIDTH;
  const inputMaxHeight = isLegacyV1 ? LEGACY_WORLD_HEIGHT_V1 : WORLD_HEIGHT;

  if (!isNonEmptyString(raw.savedAt)) {
    return { ok: false, error: 'Data de salvamento ausente ou inválida.' };
  }

  // Clock validation
  if (!isRecord(raw.clock)) {
    return { ok: false, error: 'Dados do relógio inválidos.' };
  }
  if (
    !isFiniteNumber(raw.clock.day) ||
    !Number.isInteger(raw.clock.day) ||
    raw.clock.day < 1
  ) {
    return { ok: false, error: 'Dia do relógio inválido.' };
  }
  if (
    !isFiniteNumber(raw.clock.minuteOfDay) ||
    raw.clock.minuteOfDay < 0 ||
    raw.clock.minuteOfDay >= 24 * 60
  ) {
    return { ok: false, error: 'Hora do relógio inválida.' };
  }
  if (
    !isFiniteNumber(raw.clock.dayDurationRealMs) ||
    raw.clock.dayDurationRealMs < 1000
  ) {
    return { ok: false, error: 'Duração do dia inválida.' };
  }

  // Characters validation
  if (!Array.isArray(raw.characters) || raw.characters.length === 0) {
    return { ok: false, error: 'Nenhum personagem encontrado no arquivo.' };
  }
  const characters: SavedCharacterState[] = [];
  for (let i = 0; i < raw.characters.length; i++) {
    const c = raw.characters[i];
    if (!isRecord(c) || !isNonEmptyString(c.id)) {
      return { ok: false, error: `Personagem #${i + 1} sem identificador.` };
    }
    if (
      !isFiniteNumber(c.x) ||
      !isFiniteNumber(c.y) ||
      c.x < 0 ||
      c.x > inputMaxWidth ||
      c.y < 0 ||
      c.y > inputMaxHeight
    ) {
      return {
        ok: false,
        error: `Posição inválida para personagem "${c.id}".`,
      };
    }
    if (
      typeof c.facing !== 'string' ||
      !VALID_DIRECTIONS.includes(c.facing as Direction4)
    ) {
      return {
        ok: false,
        error: `Direção inválida para personagem "${c.id}".`,
      };
    }
    if (!isFiniteNumber(c.aimAngle)) {
      return {
        ok: false,
        error: `Ângulo de mira inválido para personagem "${c.id}".`,
      };
    }
    const needs = validateNeeds(c.needs, `Personagem "${c.id}"`);
    if (typeof needs === 'string') {
      return { ok: false, error: needs };
    }
    if (needs.health <= 0) {
      return {
        ok: false,
        error: 'Arquivo representa um personagem já morto.',
      };
    }
    const inventory = validateInventory(c.inventory, `Personagem "${c.id}"`);
    if (typeof inventory === 'string') {
      return { ok: false, error: inventory };
    }

    characters.push({
      id: c.id,
      x: c.x * coordScale,
      y: c.y * coordScale,
      facing: c.facing as Direction4,
      aimAngle: c.aimAngle,
      needs,
      inventory,
    });
  }

  if (!characters.some((c) => c.id === 'player')) {
    return { ok: false, error: 'Personagem principal "player" ausente.' };
  }

  // World items
  if (!Array.isArray(raw.worldItems)) {
    return { ok: false, error: 'Lista de itens no chão inválida.' };
  }
  const worldItems: SavedWorldItemState[] = [];
  for (let i = 0; i < raw.worldItems.length; i++) {
    const item = raw.worldItems[i];
    if (!isRecord(item) || !isNonEmptyString(item.id)) {
      return { ok: false, error: `Item no chão #${i + 1} inválido.` };
    }
    if (typeof item.itemId !== 'string' || !VALID_ITEM_IDS.has(item.itemId)) {
      return {
        ok: false,
        error: `Item no chão desconhecido (${String(item.itemId)}).`,
      };
    }
    if (
      !isFiniteNumber(item.quantity) ||
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0
    ) {
      return { ok: false, error: `Quantidade inválida em item "${item.id}".` };
    }
    if (
      !isFiniteNumber(item.x) ||
      !isFiniteNumber(item.y) ||
      item.x < 0 ||
      item.x > inputMaxWidth ||
      item.y < 0 ||
      item.y > inputMaxHeight
    ) {
      return { ok: false, error: `Posição inválida em item "${item.id}".` };
    }
    if (typeof item.isInitialFixed !== 'boolean') {
      return { ok: false, error: `Marcação fixa inválida em item "${item.id}".` };
    }
    worldItems.push({
      id: item.id,
      itemId: item.itemId as ItemId,
      quantity: item.quantity,
      x: item.x * coordScale,
      y: item.y * coordScale,
      isInitialFixed: item.isInitialFixed,
    });
  }

  if (!Array.isArray(raw.collectedFixedItemIds)) {
    return { ok: false, error: 'Lista de itens coletados inválida.' };
  }
  const collectedFixedItemIds: string[] = [];
  for (const id of raw.collectedFixedItemIds) {
    if (!isNonEmptyString(id)) {
      return { ok: false, error: 'ID inválido na lista de itens coletados.' };
    }
    collectedFixedItemIds.push(id);
  }

  if (
    !isFiniteNumber(raw.nextDroppedItemSeq) ||
    !Number.isInteger(raw.nextDroppedItemSeq) ||
    raw.nextDroppedItemSeq < 1
  ) {
    return { ok: false, error: 'Sequência de itens largados inválida.' };
  }

  // Containers
  if (!Array.isArray(raw.containers)) {
    return { ok: false, error: 'Lista de caixas inválida.' };
  }
  const containers: SavedContainerState[] = [];
  for (let i = 0; i < raw.containers.length; i++) {
    const c = raw.containers[i];
    if (!isRecord(c) || !isNonEmptyString(c.id)) {
      return { ok: false, error: `Caixa #${i + 1} sem identificador.` };
    }
    const inventory = validateInventory(c.inventory, `Caixa "${c.id}"`);
    if (typeof inventory === 'string') {
      return { ok: false, error: inventory };
    }
    containers.push({ id: c.id, inventory });
  }

  // Doors & Windows
  const validateToggleList = (
    list: unknown,
    label: string
  ): SavedToggleableObjectState[] | string => {
    if (!Array.isArray(list)) {
      return `Lista de ${label} inválida.`;
    }
    const out: SavedToggleableObjectState[] = [];
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      if (
        !isRecord(entry) ||
        !isNonEmptyString(entry.id) ||
        typeof entry.isOpen !== 'boolean'
      ) {
        return `Estado de ${label} #${i + 1} inválido.`;
      }
      out.push({ id: entry.id, isOpen: entry.isOpen });
    }
    return out;
  };

  const doors = validateToggleList(raw.doors, 'portas');
  if (typeof doors === 'string') {
    return { ok: false, error: doors };
  }
  const windows = validateToggleList(raw.windows, 'janelas');
  if (typeof windows === 'string') {
    return { ok: false, error: windows };
  }

  // Movable objects
  if (!Array.isArray(raw.movableObjects)) {
    return { ok: false, error: 'Lista de objetos móveis inválida.' };
  }
  const movableObjects: SavedMovableObjectState[] = [];
  for (let i = 0; i < raw.movableObjects.length; i++) {
    const m = raw.movableObjects[i];
    if (!isRecord(m) || !isNonEmptyString(m.id)) {
      return { ok: false, error: `Objeto móvel #${i + 1} inválido.` };
    }
    if (
      !isFiniteNumber(m.x) ||
      !isFiniteNumber(m.y) ||
      m.x < 0 ||
      m.x > inputMaxWidth ||
      m.y < 0 ||
      m.y > inputMaxHeight
    ) {
      return {
        ok: false,
        error: `Posição inválida em objeto móvel "${m.id}".`,
      };
    }
    if (typeof m.movingToEnd !== 'boolean') {
      return {
        ok: false,
        error: `Direção inválida em objeto móvel "${m.id}".`,
      };
    }
    if (!isFiniteNumber(m.pauseTimerMs) || m.pauseTimerMs < 0) {
      return {
        ok: false,
        error: `Temporizador inválido em objeto móvel "${m.id}".`,
      };
    }
    movableObjects.push({
      id: m.id,
      x: m.x * coordScale,
      y: m.y * coordScale,
      movingToEnd: m.movingToEnd,
      pauseTimerMs: m.pauseTimerMs,
    });
  }

  return {
    ok: true,
    migratedFromVersion: isLegacyV1 ? 1 : undefined,
    data: {
      version: SAVE_FORMAT_VERSION,
      savedAt: raw.savedAt,
      clock: {
        day: raw.clock.day,
        minuteOfDay: raw.clock.minuteOfDay,
        dayDurationRealMs: raw.clock.dayDurationRealMs,
      },
      characters,
      worldItems,
      collectedFixedItemIds,
      nextDroppedItemSeq: raw.nextDroppedItemSeq,
      containers,
      doors,
      windows,
      movableObjects,
    },
  };
}
