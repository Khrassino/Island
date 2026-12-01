import Phaser from 'phaser';
import { DEPTH_LAYERS } from '../constants';

export type CoverKind = 'canopy' | 'roof' | 'eave' | 'chimney' | 'frontWallHigh' | 'custom';
export type CoverDetectionMode = 'foot' | 'visual';

export interface CoverContext {
  footRect: Phaser.Geom.Rectangle;
  visualRect: Phaser.Geom.Rectangle;
  isInsideBuilding: boolean;
}

export interface CoverConfig {
  id: string;
  kind: CoverKind;
  detectionRects: Phaser.Geom.Rectangle[];
  detectionMode: CoverDetectionMode;
  insideAlpha: number;
  outsideAlpha?: number;
  transitionDurationMs?: number;
  hysteresisPx?: number;
  layerKey?: 'main' | 'eave' | 'chimney' | 'world';
  sprites?: Array<Phaser.GameObjects.Sprite | Phaser.GameObjects.Image>;
  /**
   * Optional multi-state target resolver (e.g. front porch eaves that use 0.35
   * when approached from outside and 0.15 when inside the building).
   */
  resolveTargetAlpha?: (
    context: CoverContext,
    currentlyActive: boolean,
    hysteresisPx: number
  ) => { active: boolean; targetAlpha: number };
}

/**
 * Reusable cover component controlling smooth opacity transitions for
 * any group of overhead sprites (tree canopy, building roof, porch/eaves, etc.)
 * using detection areas separate from physics colliders and hysteresis to prevent edge flicker.
 */
export class CoverComponent {
  public readonly id: string;
  public readonly kind: CoverKind;
  private readonly sprites: Array<
    Phaser.GameObjects.Sprite | Phaser.GameObjects.Image
  > = [];
  private readonly detectionRects: Phaser.Geom.Rectangle[];
  private readonly detectionMode: CoverDetectionMode;
  private readonly insideAlpha: number;
  private readonly outsideAlpha: number;
  private readonly transitionDurationMs: number;
  private readonly hysteresisPx: number;
  private readonly resolveTargetAlpha?: CoverConfig['resolveTargetAlpha'];

  private currentAlpha: number;
  private targetAlpha: number;
  private isCovered = false;

  constructor(
    private readonly layer: Phaser.GameObjects.Layer | null,
    config: CoverConfig
  ) {
    this.id = config.id;
    this.kind = config.kind;
    this.detectionRects = config.detectionRects;
    this.detectionMode = config.detectionMode;
    this.insideAlpha = config.insideAlpha;
    this.outsideAlpha = config.outsideAlpha ?? 1;
    this.transitionDurationMs = config.transitionDurationMs ?? 200;
    this.hysteresisPx = config.hysteresisPx ?? 6;
    this.resolveTargetAlpha = config.resolveTargetAlpha;

    this.currentAlpha = this.outsideAlpha;
    this.targetAlpha = this.outsideAlpha;

    if (config.sprites) {
      for (const sprite of config.sprites) {
        this.addSprite(sprite);
      }
    }
  }

  public addSprite(
    sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image
  ): void {
    this.layer?.add(sprite);
    this.sprites.push(sprite);
    sprite.setAlpha(this.currentAlpha);
  }

  public addDetectionRect(rect: Phaser.Geom.Rectangle): void {
    this.detectionRects.push(rect);
  }

  public update(deltaMs: number, context: CoverContext): void {
    if (this.resolveTargetAlpha) {
      const resolved = this.resolveTargetAlpha(
        context,
        this.isCovered,
        this.hysteresisPx
      );
      this.isCovered = resolved.active;
      this.targetAlpha = resolved.targetAlpha;
    } else {
      const probeRect =
        this.detectionMode === 'foot' ? context.footRect : context.visualRect;
      const expand = this.isCovered ? this.hysteresisPx : 0;

      this.isCovered = this.detectionRects.some((rect) =>
        overlapsWithMargin(probeRect, rect, expand)
      );
      this.targetAlpha = this.isCovered ? this.insideAlpha : this.outsideAlpha;
    }

    if (Math.abs(this.currentAlpha - this.targetAlpha) < 0.001) {
      if (this.currentAlpha !== this.targetAlpha) {
        this.currentAlpha = this.targetAlpha;
        this.applyAlpha();
      }
      return;
    }

    const fullRange = Math.max(0.1, Math.abs(this.outsideAlpha - this.insideAlpha));
    const maxStep =
      this.transitionDurationMs > 0
        ? (fullRange * deltaMs) / this.transitionDurationMs
        : fullRange;

    if (this.currentAlpha < this.targetAlpha) {
      this.currentAlpha = Math.min(this.targetAlpha, this.currentAlpha + maxStep);
    } else {
      this.currentAlpha = Math.max(this.targetAlpha, this.currentAlpha - maxStep);
    }

    this.applyAlpha();
  }

  public getIsCovered(): boolean {
    return this.isCovered;
  }

  public getCurrentAlpha(): number {
    return this.currentAlpha;
  }

  private applyAlpha(): void {
    for (const sprite of this.sprites) {
      sprite.setAlpha(this.currentAlpha);
    }
  }
}

export function overlapsWithMargin(
  probe: Phaser.Geom.Rectangle,
  rect: Phaser.Geom.Rectangle,
  margin: number
): boolean {
  if (margin === 0) {
    return Phaser.Geom.Rectangle.Overlaps(probe, rect);
  }
  return (
    probe.right > rect.left - margin &&
    probe.left < rect.right + margin &&
    probe.bottom > rect.top - margin &&
    probe.top < rect.bottom + margin
  );
}

/**
 * Manages separated overhead cover layers (main roofs/canopies and front eaves/porches)
 * and updates all registered CoverComponent instances each frame.
 */
export class CoverSystem {
  private readonly scene: Phaser.Scene;
  private readonly mainLayer: Phaser.GameObjects.Layer;
  private readonly eaveLayer: Phaser.GameObjects.Layer;
  private readonly chimneyLayer: Phaser.GameObjects.Layer;
  private readonly components = new Map<string, CoverComponent>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.mainLayer = this.scene.add.layer();
    this.mainLayer.setDepth(DEPTH_LAYERS.COVER_MAIN);

    this.eaveLayer = this.scene.add.layer();
    this.eaveLayer.setDepth(DEPTH_LAYERS.COVER_EAVE);

    this.chimneyLayer = this.scene.add.layer();
    this.chimneyLayer.setDepth(DEPTH_LAYERS.COVER_CHIMNEY);
  }

  public registerCover(config: CoverConfig): CoverComponent {
    const existing = this.components.get(config.id);
    if (existing) {
      if (config.sprites) {
        for (const sprite of config.sprites) {
          existing.addSprite(sprite);
        }
      }
      for (const rect of config.detectionRects) {
        existing.addDetectionRect(rect);
      }
      return existing;
    }

    let targetLayer: Phaser.GameObjects.Layer | null = this.mainLayer;
    if (config.layerKey === 'world') {
      targetLayer = null;
    } else if (config.layerKey === 'chimney' || config.kind === 'chimney') {
      targetLayer = this.chimneyLayer;
    } else if (config.layerKey === 'eave' || config.kind === 'eave') {
      targetLayer = this.eaveLayer;
    }
    const component = new CoverComponent(targetLayer, config);
    this.components.set(config.id, component);
    return component;
  }

  public createSpriteCover(
    config: Omit<CoverConfig, 'sprites'> & {
      x: number;
      y: number;
      textureKey: string;
      originX?: number;
      originY?: number;
    }
  ): { component: CoverComponent; sprite: Phaser.GameObjects.Sprite } {
    const sprite = this.scene.add.sprite(config.x, config.y, config.textureKey);
    sprite.setOrigin(config.originX ?? 0.5, config.originY ?? 0.5);

    const component = this.registerCover({
      ...config,
      sprites: [sprite],
    });
    return { component, sprite };
  }

  public update(deltaMs: number, context: CoverContext): void {
    for (const component of this.components.values()) {
      component.update(deltaMs, context);
    }
  }

  public getComponents(): ReadonlyMap<string, CoverComponent> {
    return this.components;
  }

  public destroy(): void {
    this.components.clear();
    this.mainLayer.destroy(true);
    this.eaveLayer.destroy(true);
    this.chimneyLayer.destroy(true);
  }
}
