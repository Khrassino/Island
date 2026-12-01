import Phaser from 'phaser';
import { DEPTH_LAYERS } from '../constants';
import { SavedMovableObjectState } from '../save/SaveTypes';
import { VisionSystem } from '../vision/VisionSystem';

export interface MovingCrateWaypoint {
  x: number;
  y: number;
}

/**
 * Simple autonomous moving crate patrolling between rooms through the open
 * internal doorway to verify Field of View occlusion, room-veil visibility,
 * and door-blocking behavior when something occupies the doorway.
 */
export class MovingTestCrate {
  public readonly id: string;
  public readonly sprite: Phaser.GameObjects.Image;
  private readonly start: MovingCrateWaypoint;
  private readonly end: MovingCrateWaypoint;
  private readonly speedPxPerSec: number;
  private readonly pauseDurationMs = 600;
  private readonly canMoveToRect?: (rect: Phaser.Geom.Rectangle) => boolean;

  private movingToEnd = true;
  private pauseTimerMs = 0;

  constructor(
    scene: Phaser.Scene,
    start: MovingCrateWaypoint,
    end: MovingCrateWaypoint,
    speedPxPerSec = 56,
    canMoveToRect?: (rect: Phaser.Geom.Rectangle) => boolean,
    id = 'cabin-moving-crate'
  ) {
    this.id = id;
    this.start = start;
    this.end = end;
    this.speedPxPerSec = speedPxPerSec;
    this.canMoveToRect = canMoveToRect;

    this.sprite = scene.add.image(start.x, start.y, 'prop-crate-moving');
    this.sprite.setOrigin(0.5, 1);
    this.sprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(start.y));
  }

  public getFootprintRect(
    x = this.sprite.x,
    y = this.sprite.y
  ): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(x - 12, y - 16, 24, 16);
  }

  public update(deltaMs: number, visionSystem: VisionSystem): void {
    if (this.pauseTimerMs > 0) {
      this.pauseTimerMs = Math.max(0, this.pauseTimerMs - deltaMs);
    } else {
      const target = this.movingToEnd ? this.end : this.start;
      const dx = target.x - this.sprite.x;
      const dy = target.y - this.sprite.y;
      const dist = Math.hypot(dx, dy);
      const step = (this.speedPxPerSec * deltaMs) / 1000;

      if (dist <= step) {
        if (
          !this.canMoveToRect ||
          this.canMoveToRect(this.getFootprintRect(target.x, target.y))
        ) {
          this.sprite.setPosition(target.x, target.y);
          this.movingToEnd = !this.movingToEnd;
          this.pauseTimerMs = this.pauseDurationMs;
        } else {
          this.movingToEnd = !this.movingToEnd;
          this.pauseTimerMs = this.pauseDurationMs;
        }
      } else if (dist > 0) {
        const nextX = this.sprite.x + (dx / dist) * step;
        const nextY = this.sprite.y + (dy / dist) * step;
        if (
          !this.canMoveToRect ||
          this.canMoveToRect(this.getFootprintRect(nextX, nextY))
        ) {
          this.sprite.setPosition(nextX, nextY);
        } else {
          // Turn back smoothly if a closed door blocks the path
          this.movingToEnd = !this.movingToEnd;
          this.pauseTimerMs = this.pauseDurationMs;
        }
      }
    }

    this.sprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(this.sprite.y));
    const visible = visionSystem.isPointVisible(
      this.sprite.x,
      this.sprite.y - 12
    );
    this.sprite.setVisible(visible);
  }

  public serialize(): SavedMovableObjectState {
    return {
      id: this.id,
      x: this.sprite.x,
      y: this.sprite.y,
      movingToEnd: this.movingToEnd,
      pauseTimerMs: this.pauseTimerMs,
    };
  }

  public restore(
    saved: SavedMovableObjectState,
    visionSystem?: VisionSystem
  ): void {
    this.sprite.setPosition(saved.x, saved.y);
    this.movingToEnd = saved.movingToEnd;
    this.pauseTimerMs = Math.max(0, saved.pauseTimerMs);
    this.sprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(saved.y));
    if (visionSystem) {
      this.sprite.setVisible(
        visionSystem.isPointVisible(this.sprite.x, this.sprite.y - 12)
      );
    }
  }

  public destroy(): void {
    this.sprite.destroy();
  }
}
