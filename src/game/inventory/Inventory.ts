import { getItemDefinition, ItemCategory, ItemId } from '../items/ItemData';
import { SavedInventoryState } from '../save/SaveTypes';

export interface InventorySlot {
  itemId: ItemId;
  quantity: number;
}

export interface InventorySlotSnapshot {
  index: number;
  itemId: ItemId;
  name: string;
  category: ItemCategory;
  quantity: number;
  unitWeight: number;
  totalWeight: number;
  maxStack: number;
  useLabel?: string;
}

export interface InventorySnapshot {
  slots: InventorySlotSnapshot[];
  currentWeight: number;
  maxWeight: number;
}

const WEIGHT_EPSILON = 1e-6;

/**
 * Reusable weight-limited, stackable inventory component.
 * Shared by the player, storage containers, and future NPCs.
 */
export class Inventory {
  private readonly slots: InventorySlot[] = [];
  private maxWeight: number;

  constructor(maxWeight = 4.0) {
    this.maxWeight = Math.max(0.1, maxWeight);
  }

  public getMaxWeight(): number {
    return this.maxWeight;
  }

  public setMaxWeight(maxWeight: number): void {
    this.maxWeight = Math.max(0.1, maxWeight);
  }

  public getCurrentWeight(): number {
    let total = 0;
    for (const slot of this.slots) {
      total += getItemDefinition(slot.itemId).weight * slot.quantity;
    }
    return Math.round(total * 100) / 100;
  }

  public getMaxAddableQuantity(itemId: ItemId, desiredQuantity: number): number {
    if (desiredQuantity <= 0) {
      return 0;
    }
    const def = getItemDefinition(itemId);
    const remainingWeight = Math.max(
      0,
      this.maxWeight - this.getCurrentWeight() + WEIGHT_EPSILON
    );
    const fitByWeight = Math.floor(remainingWeight / def.weight);
    return Math.min(desiredQuantity, fitByWeight);
  }

  /**
   * Adds up to `quantity` units respecting `maxWeight` and `maxStack`.
   * Returns the actual number of units added.
   */
  public addItem(itemId: ItemId, quantity = 1): number {
    const canAdd = this.getMaxAddableQuantity(itemId, quantity);
    if (canAdd <= 0) {
      return 0;
    }

    const def = getItemDefinition(itemId);
    let remaining = canAdd;

    // 1. Fill existing partial stacks first
    for (const slot of this.slots) {
      if (slot.itemId !== itemId || slot.quantity >= def.maxStack) {
        continue;
      }
      const space = def.maxStack - slot.quantity;
      const toAdd = Math.min(space, remaining);
      slot.quantity += toAdd;
      remaining -= toAdd;
      if (remaining <= 0) {
        break;
      }
    }

    // 2. Open new stacks as needed
    while (remaining > 0) {
      const toAdd = Math.min(def.maxStack, remaining);
      this.slots.push({ itemId, quantity: toAdd });
      remaining -= toAdd;
    }

    return canAdd;
  }

  public removeFromSlot(slotIndex: number, quantity: number): number {
    const slot = this.slots[slotIndex];
    if (!slot || quantity <= 0) {
      return 0;
    }

    const removed = Math.min(slot.quantity, quantity);
    slot.quantity -= removed;
    if (slot.quantity <= 0) {
      this.slots.splice(slotIndex, 1);
    }
    return removed;
  }

  public getSlot(slotIndex: number): InventorySlot | null {
    return this.slots[slotIndex] ?? null;
  }

  public countItem(itemId: ItemId): number {
    let total = 0;
    for (const slot of this.slots) {
      if (slot.itemId === itemId) {
        total += slot.quantity;
      }
    }
    return total;
  }

  public consumeItem(itemId: ItemId, quantity = 1): number {
    if (quantity <= 0) {
      return 0;
    }
    let remaining = quantity;
    for (let i = this.slots.length - 1; i >= 0 && remaining > 0; i--) {
      if (this.slots[i].itemId !== itemId) {
        continue;
      }
      const take = Math.min(this.slots[i].quantity, remaining);
      this.slots[i].quantity -= take;
      remaining -= take;
      if (this.slots[i].quantity <= 0) {
        this.slots.splice(i, 1);
      }
    }
    return quantity - remaining;
  }

  /**
   * Transfers up to `quantity` from `slotIndex` in this inventory into `target`.
   * Returns the number of units moved.
   */
  public transferTo(
    target: Inventory,
    slotIndex: number,
    quantity: number
  ): number {
    const slot = this.slots[slotIndex];
    if (!slot || quantity <= 0) {
      return 0;
    }

    const requested = Math.min(slot.quantity, quantity);
    const added = target.addItem(slot.itemId, requested);
    if (added > 0) {
      this.removeFromSlot(slotIndex, added);
    }
    return added;
  }

  public getSnapshot(): InventorySnapshot {
    return {
      slots: this.slots.map((slot, index) => {
        const def = getItemDefinition(slot.itemId);
        return {
          index,
          itemId: slot.itemId,
          name: def.name,
          category: def.category,
          quantity: slot.quantity,
          unitWeight: def.weight,
          totalWeight: Math.round(def.weight * slot.quantity * 100) / 100,
          maxStack: def.maxStack,
          useLabel: def.useLabel,
        };
      }),
      currentWeight: this.getCurrentWeight(),
      maxWeight: this.maxWeight,
    };
  }

  public serialize(): SavedInventoryState {
    return {
      maxWeight: this.maxWeight,
      slots: this.slots.map((slot) => ({
        itemId: slot.itemId,
        quantity: slot.quantity,
      })),
    };
  }

  public restore(saved: SavedInventoryState): void {
    this.slots.length = 0;
    this.maxWeight = Math.max(0.1, saved.maxWeight);
    for (const slot of saved.slots) {
      this.addItem(slot.itemId, slot.quantity);
    }
  }
}
