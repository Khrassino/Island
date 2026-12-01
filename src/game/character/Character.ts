import Phaser from 'phaser';
import {
  CHARACTER_HEIGHT,
  CHARACTER_WIDTH,
  DEFAULT_VAULT_DURATIONS,
  DEPTH_LAYERS,
  PLAYER_MOVE_SPEED,
} from '../constants';
import { CharacterController } from '../controls/InputController';
import { VaultSolution } from '../interaction/InteractionSystem';
import { Inventory } from '../inventory/Inventory';
import { NEEDS_CONFIG } from '../needs/NeedsConfig';
import { InitialNeedsValues, SurvivalNeeds } from '../needs/SurvivalNeeds';
import { SavedCharacterState } from '../save/SaveTypes';
import { ClockTickDelta } from '../time/GameClock';
import { Direction4, VaultPhase, VaultPhaseDurations } from '../types';

export interface CharacterOptions {
  id?: string;
  x: number;
  y: number;
  controller: CharacterController;
  speed?: number;
  vaultDurations?: Partial<VaultPhaseDurations>;
  maxInventoryWeight?: number;
  initialNeeds?: InitialNeedsValues;
}

interface ActiveVaultState {
  phase: VaultPhase;
  phaseElapsedMs: number;
  durations: VaultPhaseDurations;
  obstacleCollider: Phaser.GameObjects.Zone;
  startX: number;
  startY: number;
  alignX: number;
  alignY: number;
  landX: number;
  landY: number;
  facing: Direction4;
}

const DIRECTION_ANGLES: Record<Direction4, number> = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};

const AIM_HYSTERESIS_RAD = 0.14; // ~8 degrees deadband around 45-degree diagonals

/**
 * Reusable 16x24 3/4 top-down Character entity.
 * Uses a foot-level collision box, per-character Inventory & SurvivalNeeds,
 * and accepts any CharacterController (Player or future NPCs).
 */
export class Character {
  public readonly id: string;
  public readonly sprite: Phaser.Physics.Arcade.Sprite;
  public readonly inventory: Inventory;
  public readonly needs: SurvivalNeeds;
  private readonly scene: Phaser.Scene;
  private readonly silhouetteSprite: Phaser.GameObjects.Sprite;
  private readonly controller: CharacterController;
  private readonly moveSpeed: number;
  private readonly vaultDurations: VaultPhaseDurations;

  private facing: Direction4 = 'down';
  private aimAngle = Math.PI / 2;
  private walkTimer = 0;
  private walkFrame: 0 | 1 | 2 | 3 = 0;
  private isMoving = false;
  private isSprintingState = false;
  private isSleepingState = false;
  private vaultState: ActiveVaultState | null = null;
  private onCriticalWake?: () => void;

  constructor(scene: Phaser.Scene, options: CharacterOptions) {
    this.id = options.id ?? 'player';
    this.scene = scene;
    this.controller = options.controller;
    this.moveSpeed = options.speed ?? PLAYER_MOVE_SPEED;
    this.inventory = new Inventory(options.maxInventoryWeight ?? 4.0);
    this.needs = new SurvivalNeeds(options.initialNeeds);
    this.vaultDurations = {
      ...DEFAULT_VAULT_DURATIONS,
      ...options.vaultDurations,
    };

    this.sprite = scene.physics.add.sprite(
      options.x,
      options.y,
      'char-down-idle'
    );
    this.sprite.setOrigin(0.5, 1);

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    // Foot-level hitbox (20x12 at bottom center of 32x48 sprite)
    body.setSize(20, 12);
    body.setOffset(6, CHARACTER_HEIGHT - 12);
    body.setCollideWorldBounds(true);

    // Silhouette drawn over opaque roofs only when occluded behind a building
    this.silhouetteSprite = scene.add.sprite(
      options.x,
      options.y,
      'char-down-idle'
    );
    this.silhouetteSprite.setOrigin(0.5, 1);
    this.silhouetteSprite.setDepth(DEPTH_LAYERS.ROOF_SILHOUETTE);
    this.silhouetteSprite
      .setTint(0x1c1a17)
      .setTintMode(Phaser.TintModes.FILL);
    this.silhouetteSprite.setAlpha(0.78);
    this.silhouetteSprite.setVisible(false);

    this.updateDepth();
  }

  public setOnCriticalWake(listener: () => void): void {
    this.onCriticalWake = listener;
  }

  public isVaulting(): boolean {
    return this.vaultState !== null;
  }

  public isSleeping(): boolean {
    return this.isSleepingState;
  }

  public isDead(): boolean {
    return this.needs.isDead();
  }

  public startSleeping(): boolean {
    if (this.isDead() || this.isVaulting() || this.isSleepingState) {
      return false;
    }
    if (this.needs.isCriticalForSleep()) {
      return false;
    }
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    this.isMoving = false;
    this.isSprintingState = false;
    this.isSleepingState = true;
    return true;
  }

  public wakeUp(): void {
    this.isSleepingState = false;
  }

  public shouldIgnoreCollider(colliderObj: unknown): boolean {
    return (
      this.vaultState !== null &&
      colliderObj === this.vaultState.obstacleCollider
    );
  }

  public startVault(
    solution: VaultSolution,
    durations?: Partial<VaultPhaseDurations>
  ): boolean {
    if (
      this.vaultState !== null ||
      this.isSleepingState ||
      this.isDead() ||
      !this.needs.canVault()
    ) {
      return false;
    }

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);

    this.needs.consumeVaultEnergy();
    this.facing = solution.facing;
    this.aimAngle = DIRECTION_ANGLES[solution.facing];
    this.walkTimer = 0;
    this.walkFrame = 0;
    this.isMoving = false;
    this.isSprintingState = false;

    this.vaultState = {
      phase: 'brace',
      phaseElapsedMs: 0,
      durations: {
        ...this.vaultDurations,
        ...durations,
      },
      obstacleCollider: solution.obstacleCollider,
      startX: this.sprite.x,
      startY: this.sprite.y,
      alignX: solution.alignX,
      alignY: solution.alignY,
      landX: solution.landX,
      landY: solution.landY,
      facing: solution.facing,
    };

    return true;
  }

  public update(
    deltaMs: number,
    camera?: Phaser.Cameras.Scene2D.Camera,
    clockDelta?: ClockTickDelta
  ): void {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    const effectiveClockDelta: ClockTickDelta = clockDelta ?? {
      realScaledMs: deltaMs,
      realScaledSec: deltaMs / 1000,
      gameMinutes: deltaMs / 1000,
      day: 1,
      minuteOfDay: 0,
    };

    if (this.needs.isDead()) {
      body.setVelocity(0, 0);
      this.isMoving = false;
      this.isSprintingState = false;
      this.isSleepingState = false;
      this.vaultState = null;
      this.applyVisualState(`char-${this.facing}-idle`, 0.5, 1, 1, 1);
      this.silhouetteSprite.setPosition(this.sprite.x, this.sprite.y);
      this.updateDepth();
      return;
    }

    if (this.isSleepingState) {
      body.setVelocity(0, 0);
      this.isMoving = false;
      this.isSprintingState = false;
      this.needs.update({
        isMoving: false,
        isSprinting: false,
        isSleeping: true,
        isVaulting: false,
        clockDelta: effectiveClockDelta,
      });

      this.applyVisualState(`char-${this.facing}-idle`, 0.5, 1, 1, 1);
      this.silhouetteSprite.setPosition(this.sprite.x, this.sprite.y);
      this.updateDepth();

      if (this.needs.isCriticalForSleep() || this.needs.isDead()) {
        this.isSleepingState = false;
        this.onCriticalWake?.();
        return;
      }

      const wakeMove = this.controller.getMoveVector();
      if (wakeMove.x !== 0 || wakeMove.y !== 0) {
        this.isSleepingState = false;
      }
      return;
    }

    if (this.vaultState) {
      this.updateVault(deltaMs);
      this.needs.update({
        isMoving: true,
        isSprinting: false,
        isSleeping: false,
        isVaulting: true,
        clockDelta: effectiveClockDelta,
      });
      return;
    }

    const move = this.controller.getMoveVector();
    const movingNow = move.x !== 0 || move.y !== 0;
    const sprintHeld = this.controller.isSprintHeld?.() ?? false;
    const sprintingNow = movingNow && sprintHeld && this.needs.canSprint();
    this.isSprintingState = sprintingNow;

    const currentSpeed = sprintingNow
      ? this.moveSpeed * NEEDS_CONFIG.sprintSpeedMultiplier
      : this.moveSpeed;

    body.setVelocity(move.x * currentSpeed, move.y * currentSpeed);

    // Update aim direction from mouse cursor (or fallback to movement if controller has no aim)
    const aimPoint =
      camera && this.controller.getAimWorldPoint
        ? this.controller.getAimWorldPoint(camera)
        : null;

    if (aimPoint) {
      const eye = this.getVisionOrigin();
      const dx = aimPoint.x - eye.x;
      const dy = aimPoint.y - eye.y;
      if (dx * dx + dy * dy > 1) {
        this.aimAngle = Math.atan2(dy, dx);
        this.facing = this.resolveFacing4FromAngle(this.aimAngle);
      }
    } else if (movingNow) {
      this.facing = this.resolveFacing4FromMove(move.x, move.y);
      this.aimAngle = DIRECTION_ANGLES[this.facing];
    }

    if (movingNow) {
      const stepDurationMs = sprintingNow ? 95 : 135;
      this.walkTimer += deltaMs;
      this.walkFrame = (Math.floor(this.walkTimer / stepDurationMs) % 4) as
        | 0
        | 1
        | 2
        | 3;
      this.isMoving = true;
    } else {
      this.walkTimer = 0;
      this.walkFrame = 0;
      this.isMoving = false;
    }

    const textureKey = this.isMoving
      ? `char-${this.facing}-walk-${this.walkFrame}`
      : `char-${this.facing}-idle`;

    this.applyVisualState(textureKey, 0.5, 1, 1, 1);
    this.silhouetteSprite.setPosition(this.sprite.x, this.sprite.y);
    this.updateDepth();

    this.needs.update({
      isMoving: movingNow,
      isSprinting: sprintingNow,
      isSleeping: false,
      isVaulting: false,
      clockDelta: effectiveClockDelta,
    });
  }

  private updateVault(deltaMs: number): void {
    const state = this.vaultState;
    if (!state) {
      return;
    }

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    state.phaseElapsedMs += deltaMs;

    if (state.phase === 'brace') {
      const duration = Math.max(1, state.durations.braceMs);
      const t = Math.min(1, state.phaseElapsedMs / duration);
      const nextX = Phaser.Math.Linear(state.startX, state.alignX, t);
      const nextY = Phaser.Math.Linear(state.startY, state.alignY, t);
      body.reset(nextX, nextY);

      const scaleX = Phaser.Math.Linear(1, 1.08, t);
      const scaleY = Phaser.Math.Linear(1, 0.86, t);
      this.applyVisualState(
        this.resolveVaultTexture(state.facing, 'brace'),
        0.5,
        1,
        scaleX,
        scaleY
      );

      if (t >= 1) {
        state.phase = 'cross';
        state.phaseElapsedMs = 0;
      }
    } else if (state.phase === 'cross') {
      const duration = Math.max(1, state.durations.crossMs);
      const t = Math.min(1, state.phaseElapsedMs / duration);
      const nextX = Phaser.Math.Linear(state.alignX, state.landX, t);
      const nextY = Phaser.Math.Linear(state.alignY, state.landY, t);
      const dtSec = Math.max(0.001, deltaMs / 1000);
      body.setVelocity(
        (nextX - this.sprite.x) / dtSec,
        (nextY - this.sprite.y) / dtSec
      );

      const hopPx = Math.sin(t * Math.PI) * 12;
      this.applyVisualState(
        this.resolveVaultTexture(state.facing, 'cross'),
        0.5,
        1 + hopPx / CHARACTER_HEIGHT,
        0.95,
        1.04
      );

      if (t >= 1) {
        body.reset(state.landX, state.landY);
        state.phase = 'land';
        state.phaseElapsedMs = 0;
      }
    } else {
      const duration = Math.max(1, state.durations.landMs);
      const t = Math.min(1, state.phaseElapsedMs / duration);
      body.setVelocity(0, 0);

      const scaleX = Phaser.Math.Linear(1.08, 1, t);
      const scaleY = Phaser.Math.Linear(0.86, 1, t);
      this.applyVisualState(
        this.resolveVaultTexture(state.facing, 'land'),
        0.5,
        1,
        scaleX,
        scaleY
      );

      if (t >= 1) {
        this.applyVisualState(`char-${state.facing}-idle`, 0.5, 1, 1, 1);
        this.vaultState = null;
      }
    }

    this.silhouetteSprite.setPosition(this.sprite.x, this.sprite.y);
    this.updateDepth();
  }

  /**
   * Resolves vault sprite texture per phase, allowing dedicated vault sprite
   * frames (`char-{dir}-vault-{phase}`) to drop in later without refactoring.
   */
  private resolveVaultTexture(facing: Direction4, phase: VaultPhase): string {
    const dedicatedKey = `char-${facing}-vault-${phase}`;
    if (this.scene.textures.exists(dedicatedKey)) {
      return dedicatedKey;
    }
    if (phase === 'cross') {
      return `char-${facing}-walk-1`;
    }
    return `char-${facing}-idle`;
  }

  private applyVisualState(
    textureKey: string,
    originX: number,
    originY: number,
    scaleX: number,
    scaleY: number
  ): void {
    if (this.sprite.texture.key !== textureKey) {
      this.sprite.setTexture(textureKey);
      this.silhouetteSprite.setTexture(textureKey);
    }
    this.sprite.setOrigin(originX, originY);
    this.sprite.setScale(scaleX, scaleY);
    this.silhouetteSprite.setOrigin(originX, originY);
    this.silhouetteSprite.setScale(scaleX, scaleY);
  }

  /**
   * Renders only the pixels of the character that are occluded behind an opaque
   * building roof, without revealing the building's interior.
   */
  public updateRoofSilhouette(
    roofBoundsList: readonly Phaser.Geom.Rectangle[],
    isInsideBuilding: boolean
  ): void {
    if (isInsideBuilding) {
      this.silhouetteSprite.setVisible(false);
      return;
    }

    const visual = this.getVisualRect();
    let matchedRoof: Phaser.Geom.Rectangle | null = null;

    for (const roofRect of roofBoundsList) {
      if (
        this.sprite.y <= roofRect.top + 64 &&
        Phaser.Geom.Rectangle.Overlaps(visual, roofRect)
      ) {
        matchedRoof = roofRect;
        break;
      }
    }

    if (!matchedRoof) {
      this.silhouetteSprite.setVisible(false);
      return;
    }

    const spriteTop = this.sprite.y - CHARACTER_HEIGHT;
    const cropTop = Math.max(0, Math.floor(matchedRoof.top - spriteTop));
    const cropBottom = Math.min(
      CHARACTER_HEIGHT,
      Math.ceil(matchedRoof.bottom - spriteTop)
    );
    const cropHeight = Math.max(0, cropBottom - cropTop);

    if (cropHeight <= 0) {
      this.silhouetteSprite.setVisible(false);
      return;
    }

    this.silhouetteSprite.setCrop(0, cropTop, CHARACTER_WIDTH, cropHeight);
    this.silhouetteSprite.setVisible(true);
  }

  public getFacing(): Direction4 {
    return this.facing;
  }

  public getAimAngle(): number {
    return this.aimAngle;
  }

  public isSprinting(): boolean {
    return this.isSprintingState;
  }

  public getVisionOrigin(): { x: number; y: number } {
    return { x: this.sprite.x, y: this.sprite.y - 6 };
  }

  public getPosition(): { x: number; y: number } {
    return { x: this.sprite.x, y: this.sprite.y };
  }

  /**
   * Returns the foot-level world rectangle used for cover/zone detection
   * (separate from the physics collision body).
   */
  public getDetectionRect(): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(
      this.sprite.x - 10,
      this.sprite.y - 12,
      20,
      12
    );
  }

  /**
   * Returns the full visual body bounds in world space (used for canopy overlap
   * when walking under or behind overhead tree foliage).
   */
  public getVisualRect(): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(
      this.sprite.x - 12,
      this.sprite.y - 44,
      24,
      44
    );
  }

  /**
   * Maps aim angle to 4 directions with angular hysteresis around 45-degree
   * boundaries so hovering near a diagonal never oscillates rapidly.
   */
  private resolveFacing4FromAngle(angle: number): Direction4 {
    const currentCenter = DIRECTION_ANGLES[this.facing];
    const diffFromCurrent = Math.abs(
      Phaser.Math.Angle.Wrap(angle - currentCenter)
    );
    if (diffFromCurrent <= Math.PI / 4 + AIM_HYSTERESIS_RAD) {
      return this.facing;
    }

    const absAngle = Math.abs(angle);
    if (absAngle <= Math.PI / 4) {
      return 'right';
    }
    if (absAngle >= (3 * Math.PI) / 4) {
      return 'left';
    }
    return angle > 0 ? 'down' : 'up';
  }

  private resolveFacing4FromMove(dx: number, dy: number): Direction4 {
    if (dx !== 0) {
      return dx < 0 ? 'left' : 'right';
    }
    if (dy !== 0) {
      return dy < 0 ? 'up' : 'down';
    }
    return this.facing;
  }

  private updateDepth(): void {
    this.sprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(this.sprite.y));
  }

  public serialize(): SavedCharacterState {
    return {
      id: this.id,
      x: this.sprite.x,
      y: this.sprite.y,
      facing: this.facing,
      aimAngle: this.aimAngle,
      needs: this.needs.serialize(),
      inventory: this.inventory.serialize(),
    };
  }

  public restoreState(saved: SavedCharacterState): void {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.reset(saved.x, saved.y);
    body.setVelocity(0, 0);

    this.facing = saved.facing;
    this.aimAngle = saved.aimAngle;
    this.walkTimer = 0;
    this.walkFrame = 0;
    this.isMoving = false;
    this.isSprintingState = false;
    this.isSleepingState = false;
    this.vaultState = null;

    this.needs.restore(saved.needs);
    this.inventory.restore(saved.inventory);

    this.applyVisualState(`char-${this.facing}-idle`, 0.5, 1, 1, 1);
    this.silhouetteSprite.setPosition(this.sprite.x, this.sprite.y);
    this.updateDepth();
  }

  public destroy(): void {
    this.controller.destroy?.();
    this.silhouetteSprite.destroy();
    this.sprite.destroy();
  }
}
