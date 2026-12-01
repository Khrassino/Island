import Phaser from 'phaser';
import { DEPTH_LAYERS, PALETTE, WORLD_WIDTH } from '../constants';
import { Direction4 } from '../types';
import { VisionSystem } from '../vision/VisionSystem';

export interface VaultSolution {
  obstacleCollider: Phaser.GameObjects.Zone;
  alignX: number;
  alignY: number;
  landX: number;
  landY: number;
  facing: Direction4;
}

export interface VaultCheckResult {
  solution: VaultSolution | null;
  blockedReason?: string;
}

export interface InteractionContext {
  eyeX: number;
  eyeY: number;
  aimAngle: number;
  footRect: Phaser.Geom.Rectangle;
  isVaulting: boolean;
}

export interface InteractivePrompt {
  text: string;
  highlightColor?: number;
}

/**
 * Reusable component contract for any interactive world object
 * (doors, windows, low fences, and future survival props).
 */
export interface InteractiveTarget {
  id: string;
  kind: 'door' | 'window' | 'fence' | 'item' | 'container' | 'barrel' | 'bed';
  /** World-space bounds used for proximity, highlight outline, and prompt anchor. */
  getBounds(): Phaser.Geom.Rectangle;
  /** World-space center point used for gaze-alignment scoring. */
  getInteractionCenter(): { x: number; y: number };
  /** Occluder IDs belonging to this object itself (ignored in wall-LOS checks). */
  ignoreOccluderIds?: readonly string[];
  /** Maximum reach distance from character origin to target bounds. */
  maxDistancePx?: number;
  /** Returns the prompt shown when this target is selected, or null if currently non-interactive. */
  getPrompt(context: InteractionContext): InteractivePrompt | null;
  /** Primary E-key interaction handler. Returns true if an action occurred. */
  onInteract?(context: InteractionContext): boolean;
  /** Spacebar vault solver for vaultable obstacles (open windows, low fences). */
  getVaultCheck?(context: InteractionContext): VaultCheckResult | null;
}

const DEFAULT_MAX_DISTANCE_PX = 44;
const MAX_FRONT_CONE_HALF_RAD = Phaser.Math.DegToRad(82);

function distancePointToRect(
  px: number,
  py: number,
  rect: Phaser.Geom.Rectangle
): number {
  const cx = Phaser.Math.Clamp(px, rect.x, rect.right);
  const cy = Phaser.Math.Clamp(py, rect.y, rect.bottom);
  return Math.hypot(px - cx, py - cy);
}

/**
 * Manages interactive target discovery, wall occlusion, gaze-alignment selection,
 * highlight rendering, action prompt display, and E / Space dispatch.
 */
export class InteractionSystem {
  private readonly targets: InteractiveTarget[] = [];
  private readonly visionSystem: VisionSystem;
  private readonly highlightGraphics: Phaser.GameObjects.Graphics;
  private readonly promptText: Phaser.GameObjects.Text;
  private readonly defaultHighlightColor: number;
  private readonly blockedHighlightColor: number;

  private selectedTarget: InteractiveTarget | null = null;
  private selectedPrompt: InteractivePrompt | null = null;
  private feedbackMessage: string | null = null;
  private feedbackTimerMs = 0;

  constructor(scene: Phaser.Scene, visionSystem: VisionSystem) {
    this.visionSystem = visionSystem;
    this.defaultHighlightColor = Phaser.Display.Color.HexStringToColor(
      PALETTE.jacketLight
    ).color;
    this.blockedHighlightColor = Phaser.Display.Color.HexStringToColor(
      PALETTE.scarfAccent
    ).color;

    this.highlightGraphics = scene.add.graphics();
    this.highlightGraphics.setDepth(DEPTH_LAYERS.INTERACTION_HIGHLIGHT);

    this.promptText = scene.add.text(0, 0, '', {
      fontFamily: 'monospace',
      fontSize: '12px',
      color: '#efe7d6',
      backgroundColor: '#1c1a17e6',
      padding: { x: 5, y: 2 },
    });
    this.promptText.setOrigin(0.5, 1);
    this.promptText.setDepth(DEPTH_LAYERS.INTERACTION_PROMPT);
    this.promptText.setResolution(2);
    this.promptText.setVisible(false);
  }

  public register(target: InteractiveTarget): void {
    this.targets.push(target);
  }

  public unregister(id: string): void {
    const idx = this.targets.findIndex((t) => t.id === id);
    if (idx !== -1) {
      if (this.selectedTarget?.id === id) {
        this.selectedTarget = null;
        this.selectedPrompt = null;
      }
      this.targets.splice(idx, 1);
    }
  }

  public update(
    deltaMs: number,
    context: InteractionContext,
    cameraZoom: number
  ): InteractiveTarget | null {
    if (this.feedbackTimerMs > 0) {
      this.feedbackTimerMs = Math.max(0, this.feedbackTimerMs - deltaMs);
      if (this.feedbackTimerMs === 0) {
        this.feedbackMessage = null;
      }
    }

    this.highlightGraphics.clear();

    if (context.isVaulting) {
      this.selectedTarget = null;
      this.selectedPrompt = null;
      this.promptText.setVisible(false);
      return null;
    }

    let bestTarget: InteractiveTarget | null = null;
    let bestPrompt: InteractivePrompt | null = null;
    let bestScore = Infinity;

    for (const target of this.targets) {
      const bounds = target.getBounds();
      const maxDist = target.maxDistancePx ?? DEFAULT_MAX_DISTANCE_PX;
      const dist = distancePointToRect(context.eyeX, context.eyeY, bounds);
      if (dist > maxDist) {
        continue;
      }

      const center = target.getInteractionCenter();
      const angleToTarget = Math.atan2(
        center.y - context.eyeY,
        center.x - context.eyeX
      );
      const angleDiff = Math.abs(
        Phaser.Math.Angle.Wrap(angleToTarget - context.aimAngle)
      );

      if (angleDiff > MAX_FRONT_CONE_HALF_RAD) {
        continue;
      }

      if (!this.hasUnblockedLineOfSight(context, bounds, center, target)) {
        continue;
      }

      const prompt = target.getPrompt(context);
      if (!prompt) {
        continue;
      }

      // Primary sort by gaze alignment; tiny distance tie-breaker for equal angles
      const score = angleDiff + dist * 0.002;
      if (score < bestScore) {
        bestScore = score;
        bestTarget = target;
        bestPrompt = prompt;
      }
    }

    this.selectedTarget = bestTarget;
    this.selectedPrompt = bestPrompt;

    if (!bestTarget || !bestPrompt) {
      this.promptText.setVisible(false);
      return null;
    }

    const bounds = bestTarget.getBounds();
    const color = bestPrompt.highlightColor ?? this.defaultHighlightColor;
    this.highlightGraphics.lineStyle(1, 0x1c1a17, 0.9);
    this.highlightGraphics.strokeRect(
      bounds.x - 1.5,
      bounds.y - 1.5,
      bounds.width + 3,
      bounds.height + 3
    );
    this.highlightGraphics.lineStyle(1, color, 1);
    this.highlightGraphics.strokeRect(
      bounds.x - 0.5,
      bounds.y - 0.5,
      bounds.width + 1,
      bounds.height + 1
    );

    const displayLabel = this.feedbackMessage ?? bestPrompt.text;
    const invZoom = cameraZoom > 0 ? 1 / cameraZoom : 1;
    this.promptText.setScale(invZoom);
    this.promptText.setText(displayLabel);

    const clampedX = Phaser.Math.Clamp(
      Math.round(bounds.centerX),
      48,
      WORLD_WIDTH - 48
    );
    const anchorY = Math.max(24, Math.round(bounds.y - 8));
    this.promptText.setPosition(clampedX, anchorY);
    this.promptText.setVisible(true);

    return bestTarget;
  }

  public tryInteract(context: InteractionContext): boolean {
    if (context.isVaulting || !this.selectedTarget?.onInteract) {
      return false;
    }
    const handled = this.selectedTarget.onInteract(context);
    if (!handled) {
      // Refresh feedback if an action was refused (e.g. doorway occupied)
      const prompt = this.selectedTarget.getPrompt(context);
      if (prompt) {
        this.selectedPrompt = prompt;
      }
    } else {
      this.feedbackMessage = null;
      this.feedbackTimerMs = 0;
    }
    return handled;
  }

  public getSelectedVaultCheck(
    context: InteractionContext
  ): VaultCheckResult | null {
    if (context.isVaulting || !this.selectedTarget?.getVaultCheck) {
      return null;
    }
    const result = this.selectedTarget.getVaultCheck(context);
    if (result && !result.solution && result.blockedReason) {
      this.showTransientFeedback(result.blockedReason);
    }
    return result;
  }

  public showTransientFeedback(message: string, durationMs = 950): void {
    this.feedbackMessage = message;
    this.feedbackTimerMs = durationMs;
  }

  public getSelectedTarget(): InteractiveTarget | null {
    return this.selectedTarget;
  }

  public getSelectedPromptText(): string | null {
    return this.selectedPrompt?.text ?? null;
  }

  public getBlockedHighlightColor(): number {
    return this.blockedHighlightColor;
  }

  private hasUnblockedLineOfSight(
    context: InteractionContext,
    bounds: Phaser.Geom.Rectangle,
    center: { x: number; y: number },
    target: InteractiveTarget
  ): boolean {
    if (
      this.visionSystem.hasLineOfSight(
        context.eyeX,
        context.eyeY,
        center.x,
        center.y,
        target.ignoreOccluderIds
      )
    ) {
      return true;
    }

    // Also allow hitting the near face inset by 4px (handles oblique doorway approach
    // without ever bypassing a wall on the far side).
    const insetX = Math.min(4, Math.max(0, bounds.width / 2 - 2));
    const insetY = Math.min(4, Math.max(0, bounds.height / 2 - 2));
    const nearX = Phaser.Math.Clamp(
      context.eyeX,
      bounds.x + insetX,
      bounds.right - insetX
    );
    const nearY = Phaser.Math.Clamp(
      context.eyeY,
      bounds.y + insetY,
      bounds.bottom - insetY
    );

    return this.visionSystem.hasLineOfSight(
      context.eyeX,
      context.eyeY,
      nearX,
      nearY,
      target.ignoreOccluderIds
    );
  }

  public destroy(): void {
    this.targets.length = 0;
    this.highlightGraphics.destroy();
    this.promptText.destroy();
  }
}
