import Phaser from 'phaser';
import { DEPTH_LAYERS, WORLD_HEIGHT, WORLD_WIDTH } from '../constants';
import { InteractionSystem } from '../interaction/InteractionSystem';
import { Inventory } from '../inventory/Inventory';
import { RoomSystem } from '../map/RoomSystem';
import { SavedWorldItemState } from '../save/SaveTypes';
import { VisionSystem } from '../vision/VisionSystem';
import { getItemDefinition, ItemId } from './ItemData';

export interface WorldItemEntry {
  id: string;
  itemId: ItemId;
  quantity: number;
  x: number;
  y: number;
  isInitialFixed: boolean;
  bounds: Phaser.Geom.Rectangle;
  sprite: Phaser.GameObjects.Image;
}

export interface DropValidationHooks {
  isRectBlockedByObstacles: (rect: Phaser.Geom.Rectangle) => boolean;
}

/**
 * Manages ground items in the world:
 * - Procedural visual spawning & Y-sorting
 * - Integration with InteractionSystem ("E: Pegar [item]")
 * - FOV visibility enforcement (cannot see or pick up hidden/wall-occluded items)
 * - Weight-checked pickup & room/wall-safe item dropping
 */
export class WorldItemManager {
  private readonly scene: Phaser.Scene;
  private readonly visionSystem: VisionSystem;
  private readonly interactionSystem: InteractionSystem;
  private readonly roomSystem: RoomSystem;
  private readonly dropHooks: DropValidationHooks;
  private readonly items: WorldItemEntry[] = [];
  private readonly collectedFixedItemIds = new Set<string>();
  private nextDroppedSeq = 1;

  private getTargetInventory?: () => Inventory | null;
  private onInventoryChanged?: (notice?: string) => void;

  constructor(
    scene: Phaser.Scene,
    visionSystem: VisionSystem,
    interactionSystem: InteractionSystem,
    roomSystem: RoomSystem,
    dropHooks: DropValidationHooks
  ) {
    this.scene = scene;
    this.visionSystem = visionSystem;
    this.interactionSystem = interactionSystem;
    this.roomSystem = roomSystem;
    this.dropHooks = dropHooks;
  }

  public bindInventoryProvider(
    getTargetInventory: () => Inventory | null,
    onInventoryChanged: (notice?: string) => void
  ): void {
    this.getTargetInventory = getTargetInventory;
    this.onInventoryChanged = onInventoryChanged;
  }

  public spawnInitialItem(
    fixedId: string,
    itemId: ItemId,
    x: number,
    y: number,
    quantity = 1
  ): WorldItemEntry | null {
    if (this.collectedFixedItemIds.has(fixedId)) {
      return null;
    }
    return this.spawnItemInternal(itemId, x, y, quantity, fixedId, true);
  }

  public spawnItem(
    itemId: ItemId,
    x: number,
    y: number,
    quantity = 1
  ): WorldItemEntry {
    const id = `dropped-item-${this.nextDroppedSeq++}`;
    return this.spawnItemInternal(itemId, x, y, quantity, id, false);
  }

  private spawnItemInternal(
    itemId: ItemId,
    x: number,
    y: number,
    quantity: number,
    id: string,
    isInitialFixed: boolean
  ): WorldItemEntry {
    const def = getItemDefinition(itemId);

    const sprite = this.scene.add.image(x, y, def.textureKey);
    sprite.setOrigin(0.5, 1);
    sprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(y));

    const bounds = new Phaser.Geom.Rectangle(x - 10, y - 18, 20, 18);
    const entry: WorldItemEntry = {
      id,
      itemId,
      quantity,
      x,
      y,
      isInitialFixed,
      bounds,
      sprite,
    };
    this.items.push(entry);

    this.interactionSystem.register({
      id,
      kind: 'item',
      getBounds: () => entry.bounds,
      getInteractionCenter: () => ({ x: entry.x, y: entry.y - 8 }),
      maxDistancePx: 44,
      getPrompt: () => {
        if (!this.visionSystem.isPointVisible(entry.x, entry.y - 8)) {
          return null;
        }
        const label =
          entry.quantity > 1
            ? `E: Pegar ${entry.quantity}x ${def.name}`
            : `E: Pegar ${def.name}`;
        return { text: label };
      },
      onInteract: () => {
        if (!this.visionSystem.isPointVisible(entry.x, entry.y - 8)) {
          return false;
        }
        const inventory = this.getTargetInventory?.();
        if (!inventory) {
          return false;
        }

        const added = inventory.addItem(entry.itemId, entry.quantity);
        if (added === 0) {
          this.interactionSystem.showTransientFeedback('Peso máximo atingido!');
          this.onInventoryChanged?.('Peso máximo atingido!');
          return false;
        }

        if (added < entry.quantity) {
          entry.quantity -= added;
          this.interactionSystem.showTransientFeedback('Peso máximo atingido!');
          this.onInventoryChanged?.(
            `Pegou ${added}x ${def.name}. Peso máximo atingido!`
          );
          return true;
        }

        this.removeItem(entry.id);
        this.onInventoryChanged?.();
        return true;
      },
    });

    return entry;
  }

  public findDropPosition(
    playerFootX: number,
    playerFootY: number,
    eyeX: number,
    eyeY: number,
    aimAngle: number
  ): { x: number; y: number } | null {
    const currentRoomId = this.roomSystem.getRoomIdAtPoint(
      playerFootX,
      playerFootY
    );

    const radii = [22, 28, 16];
    const angleOffsets = [
      0,
      0.5,
      -0.5,
      1.05,
      -1.05,
      1.6,
      -1.6,
      2.3,
      -2.3,
      Math.PI,
    ];

    const candidates: Array<{ x: number; y: number }> = [];
    for (const r of radii) {
      for (const offset of angleOffsets) {
        const angle = aimAngle + offset;
        candidates.push({
          x: Math.round(playerFootX + Math.cos(angle) * r),
          y: Math.round(playerFootY + Math.sin(angle) * r),
        });
      }
    }
    candidates.push({ x: Math.round(playerFootX), y: Math.round(playerFootY) });

    const isValidDrop = (cx: number, cy: number, avoidOverlap: boolean): boolean => {
      if (
        cx < 16 ||
        cx > WORLD_WIDTH - 16 ||
        cy < 20 ||
        cy > WORLD_HEIGHT - 16
      ) {
        return false;
      }

      if (this.roomSystem.getRoomIdAtPoint(cx, cy) !== currentRoomId) {
        return false;
      }

      const dropFootRect = new Phaser.Geom.Rectangle(cx - 8, cy - 12, 16, 12);
      if (this.dropHooks.isRectBlockedByObstacles(dropFootRect)) {
        return false;
      }

      // Check midpoint so items never drop across thin obstacles (e.g. fences/windows)
      const midX = (playerFootX + cx) / 2;
      const midY = (playerFootY + cy) / 2;
      const midRect = new Phaser.Geom.Rectangle(midX - 6, midY - 8, 12, 8);
      if (this.dropHooks.isRectBlockedByObstacles(midRect)) {
        return false;
      }

      if (!this.visionSystem.hasLineOfSight(eyeX, eyeY, cx, cy - 6)) {
        return false;
      }

      if (avoidOverlap) {
        for (const item of this.items) {
          if (Math.hypot(item.x - cx, item.y - cy) < 16) {
            return false;
          }
        }
      }

      return true;
    };

    for (const c of candidates) {
      if (isValidDrop(c.x, c.y, true)) {
        return c;
      }
    }
    for (const c of candidates) {
      if (isValidDrop(c.x, c.y, false)) {
        return c;
      }
    }
    return null;
  }

  public updateVisibility(): void {
    for (const item of this.items) {
      const visible = this.visionSystem.isPointVisible(item.x, item.y - 8);
      item.sprite.setVisible(visible);
    }
  }

  private removeItem(id: string): void {
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx === -1) {
      return;
    }
    const [removed] = this.items.splice(idx, 1);
    if (removed.isInitialFixed) {
      this.collectedFixedItemIds.add(removed.id);
    }
    removed.sprite.destroy();
    this.interactionSystem.unregister(id);
  }

  public serialize(): {
    worldItems: SavedWorldItemState[];
    collectedFixedItemIds: string[];
    nextDroppedItemSeq: number;
  } {
    return {
      worldItems: this.items.map((item) => ({
        id: item.id,
        itemId: item.itemId,
        quantity: item.quantity,
        x: item.x,
        y: item.y,
        isInitialFixed: item.isInitialFixed,
      })),
      collectedFixedItemIds: Array.from(this.collectedFixedItemIds),
      nextDroppedItemSeq: this.nextDroppedSeq,
    };
  }

  public restoreState(
    worldItems: readonly SavedWorldItemState[],
    collectedFixedItemIds: readonly string[],
    nextDroppedItemSeq: number
  ): void {
    for (const item of this.items) {
      item.sprite.destroy();
      this.interactionSystem.unregister(item.id);
    }
    this.items.length = 0;

    this.collectedFixedItemIds.clear();
    for (const id of collectedFixedItemIds) {
      this.collectedFixedItemIds.add(id);
    }
    this.nextDroppedSeq = Math.max(1, nextDroppedItemSeq);

    for (const saved of worldItems) {
      this.spawnItemInternal(
        saved.itemId,
        saved.x,
        saved.y,
        saved.quantity,
        saved.id,
        saved.isInitialFixed
      );
    }
    this.updateVisibility();
  }

  public destroy(): void {
    for (const item of this.items) {
      item.sprite.destroy();
      this.interactionSystem.unregister(item.id);
    }
    this.items.length = 0;
  }
}
