import Phaser from 'phaser';
import { DEPTH_LAYERS, WORLD_HEIGHT, WORLD_WIDTH } from '../constants';
import { TIME_CONFIG } from './TimeConfig';

export interface DayNightEvaluation {
  ambientColor: number;
  ambientAlpha: number;
  visionRangeMultiplier: number;
  outsideFovAlpha: number;
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgbColor(colorA: number, colorB: number, t: number): number {
  const rA = (colorA >> 16) & 0xff;
  const gA = (colorA >> 8) & 0xff;
  const bA = colorA & 0xff;

  const rB = (colorB >> 16) & 0xff;
  const gB = (colorB >> 8) & 0xff;
  const bB = colorB & 0xff;

  const r = Math.round(lerpNumber(rA, rB, t));
  const g = Math.round(lerpNumber(gA, gB, t));
  const b = Math.round(lerpNumber(bA, bB, t));
  return (r << 16) | (g << 8) | b;
}

/**
 * Computes smooth dawn/day/dusk/night ambient darkness and vision range modifiers
 * from the central GameClock, rendering a playable night tint overlay beneath FOV & UI prompts.
 */
export class DayNightSystem {
  private readonly overlayRect?: Phaser.GameObjects.Rectangle;
  private evaluation: DayNightEvaluation = {
    ambientColor: TIME_CONFIG.nightTintColor,
    ambientAlpha: 0,
    visionRangeMultiplier: 1,
    outsideFovAlpha: TIME_CONFIG.dayOutsideFovAlpha,
  };

  constructor(scene?: Phaser.Scene) {
    if (scene) {
      this.overlayRect = scene.add.rectangle(
        0,
        0,
        WORLD_WIDTH,
        WORLD_HEIGHT,
        TIME_CONFIG.nightTintColor,
        0
      );
      this.overlayRect.setOrigin(0, 0);
      this.overlayRect.setDepth(DEPTH_LAYERS.DAY_NIGHT_OVERLAY);
    }
  }

  public update(hourFloat: number): DayNightEvaluation {
    this.evaluation = this.evaluateHour(hourFloat);

    if (this.overlayRect) {
      this.overlayRect.setFillStyle(
        this.evaluation.ambientColor,
        this.evaluation.ambientAlpha
      );
    }

    return this.evaluation;
  }

  public getVisionRangeMultiplier(): number {
    return this.evaluation.visionRangeMultiplier;
  }

  public getOutsideFovAlpha(): number {
    return this.evaluation.outsideFovAlpha;
  }

  public getEvaluation(): DayNightEvaluation {
    return this.evaluation;
  }

  private evaluateHour(hourFloat: number): DayNightEvaluation {
    const h = ((hourFloat % 24) + 24) % 24;

    // 1. Dawn: 05:00 -> 07:00
    if (h >= TIME_CONFIG.dawnStartHour && h < TIME_CONFIG.dawnPeakHour) {
      const t = smoothstep01(
        (h - TIME_CONFIG.dawnStartHour) /
          (TIME_CONFIG.dawnPeakHour - TIME_CONFIG.dawnStartHour)
      );
      return {
        ambientColor: lerpRgbColor(
          TIME_CONFIG.nightTintColor,
          TIME_CONFIG.dawnTintColor,
          t
        ),
        ambientAlpha: lerpNumber(
          TIME_CONFIG.nightAmbientAlpha,
          TIME_CONFIG.dawnPeakAmbientAlpha,
          t
        ),
        visionRangeMultiplier: lerpNumber(
          TIME_CONFIG.nightVisionRangeMultiplier,
          TIME_CONFIG.midTransitionVisionRangeMultiplier,
          t
        ),
        outsideFovAlpha: lerpNumber(
          TIME_CONFIG.nightOutsideFovAlpha,
          TIME_CONFIG.midTransitionOutsideFovAlpha,
          t
        ),
      };
    }

    if (h >= TIME_CONFIG.dawnPeakHour && h < TIME_CONFIG.dayStartHour) {
      const t = smoothstep01(
        (h - TIME_CONFIG.dawnPeakHour) /
          (TIME_CONFIG.dayStartHour - TIME_CONFIG.dawnPeakHour)
      );
      return {
        ambientColor: TIME_CONFIG.dawnTintColor,
        ambientAlpha: lerpNumber(
          TIME_CONFIG.dawnPeakAmbientAlpha,
          TIME_CONFIG.dayAmbientAlpha,
          t
        ),
        visionRangeMultiplier: lerpNumber(
          TIME_CONFIG.midTransitionVisionRangeMultiplier,
          TIME_CONFIG.dayVisionRangeMultiplier,
          t
        ),
        outsideFovAlpha: lerpNumber(
          TIME_CONFIG.midTransitionOutsideFovAlpha,
          TIME_CONFIG.dayOutsideFovAlpha,
          t
        ),
      };
    }

    // 2. Day: 07:00 -> 17:30
    if (h >= TIME_CONFIG.dayStartHour && h < TIME_CONFIG.duskStartHour) {
      return {
        ambientColor: TIME_CONFIG.dawnTintColor,
        ambientAlpha: TIME_CONFIG.dayAmbientAlpha,
        visionRangeMultiplier: TIME_CONFIG.dayVisionRangeMultiplier,
        outsideFovAlpha: TIME_CONFIG.dayOutsideFovAlpha,
      };
    }

    // 3. Dusk: 17:30 -> 19:30
    if (h >= TIME_CONFIG.duskStartHour && h < TIME_CONFIG.duskPeakHour) {
      const t = smoothstep01(
        (h - TIME_CONFIG.duskStartHour) /
          (TIME_CONFIG.duskPeakHour - TIME_CONFIG.duskStartHour)
      );
      return {
        ambientColor: TIME_CONFIG.duskTintColor,
        ambientAlpha: lerpNumber(
          TIME_CONFIG.dayAmbientAlpha,
          TIME_CONFIG.duskPeakAmbientAlpha,
          t
        ),
        visionRangeMultiplier: lerpNumber(
          TIME_CONFIG.dayVisionRangeMultiplier,
          TIME_CONFIG.midTransitionVisionRangeMultiplier,
          t
        ),
        outsideFovAlpha: lerpNumber(
          TIME_CONFIG.dayOutsideFovAlpha,
          TIME_CONFIG.midTransitionOutsideFovAlpha,
          t
        ),
      };
    }

    if (h >= TIME_CONFIG.duskPeakHour && h < TIME_CONFIG.nightStartHour) {
      const t = smoothstep01(
        (h - TIME_CONFIG.duskPeakHour) /
          (TIME_CONFIG.nightStartHour - TIME_CONFIG.duskPeakHour)
      );
      return {
        ambientColor: lerpRgbColor(
          TIME_CONFIG.duskTintColor,
          TIME_CONFIG.nightTintColor,
          t
        ),
        ambientAlpha: lerpNumber(
          TIME_CONFIG.duskPeakAmbientAlpha,
          TIME_CONFIG.nightAmbientAlpha,
          t
        ),
        visionRangeMultiplier: lerpNumber(
          TIME_CONFIG.midTransitionVisionRangeMultiplier,
          TIME_CONFIG.nightVisionRangeMultiplier,
          t
        ),
        outsideFovAlpha: lerpNumber(
          TIME_CONFIG.midTransitionOutsideFovAlpha,
          TIME_CONFIG.nightOutsideFovAlpha,
          t
        ),
      };
    }

    // 4. Night: 19:30 -> 05:00
    return {
      ambientColor: TIME_CONFIG.nightTintColor,
      ambientAlpha: TIME_CONFIG.nightAmbientAlpha,
      visionRangeMultiplier: TIME_CONFIG.nightVisionRangeMultiplier,
      outsideFovAlpha: TIME_CONFIG.nightOutsideFovAlpha,
    };
  }

  public destroy(): void {
    this.overlayRect?.destroy();
  }
}
