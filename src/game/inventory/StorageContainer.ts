import Phaser from 'phaser';
import { DEPTH_LAYERS } from '../constants';
import { InteractionSystem } from '../interaction/InteractionSystem';
import { ItemId } from '../items/ItemData';
import { SavedContainerState } from '../save/SaveTypes';
import { Inventory } from './Inventory';

export interface StorageContainerOptions {
  id: string;
  name: string;
  x: number;
  baseY: number;
  textureKey: string;
  maxWeight?: number;
  initialItems?: Array<{ itemId: ItemId; quantity: number }>;
  maxOpenDistancePx?: number;
  onToggleOpen: (container: StorageContainer) => void;
  isContainerOpen: (container: StorageContainer) => boolean;
}

/**
 * Reusable interactive storage container with its own Inventory,
 * physics collider, and distance-checked open state.
 */
export class StorageContainer {
  public readonly id: string;
  public readonly name: string;
  public readonly inventory: Inventory;
  public readonly sprite: Phaser.GameObjects.Image;
  public readonly collider: Phaser.GameObjects.Zone;
  public readonly bounds: Phaser.Geom.Rectangle;
  public readonly centerX: number;
  public readonly centerY: number;
  public readonly maxOpenDistancePx: number;

  constructor(
    scene: Phaser.Scene,
    movementColliders: Phaser.Physics.Arcade.StaticGroup,
    interactionSystem: InteractionSystem,
    options: StorageContainerOptions
  ) {
    this.id = options.id;
    this.name = options.name;
    this.inventory = new Inventory(options.maxWeight ?? 12.0);
    this.centerX = options.x;
    this.centerY = options.baseY - 12;
    this.maxOpenDistancePx = options.maxOpenDistancePx ?? 76;

    if (options.initialItems) {
      for (const item of options.initialItems) {
        this.inventory.addItem(item.itemId, item.quantity);
      }
    }

    this.sprite = scene.add.image(options.x, options.baseY, options.textureKey);
    this.sprite.setOrigin(0.5, 1);
    this.sprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(options.baseY));

    this.collider = scene.add.zone(options.x, options.baseY - 10, 24, 16);
    scene.physics.add.existing(this.collider, true);
    movementColliders.add(this.collider);

    this.bounds = new Phaser.Geom.Rectangle(
      options.x - 12,
      options.baseY - 28,
      24,
      24
    );

    interactionSystem.register({
      id: this.id,
      kind: 'container',
      getBounds: () => this.bounds,
      getInteractionCenter: () => ({ x: this.centerX, y: this.centerY }),
      maxDistancePx: 48,
      getPrompt: () => ({
        text: options.isContainerOpen(this)
          ? 'E: Fechar caixa'
          : 'E: Abrir caixa',
      }),
      onInteract: () => {
        options.onToggleOpen(this);
        return true;
      },
    });
  }

  public isWithinOpenRange(x: number, y: number): boolean {
    return Math.hypot(x - this.centerX, y - this.centerY) <= this.maxOpenDistancePx;
  }

  public serialize(): SavedContainerState {
    return {
      id: this.id,
      inventory: this.inventory.serialize(),
    };
  }

  public restore(saved: SavedContainerState): void {
    this.inventory.restore(saved.inventory);
  }
}
