import Phaser from 'phaser';
import { DEPTH_LAYERS, WORLD_HEIGHT, WORLD_WIDTH } from '../constants';
import { WorldObjectDescriptor } from '../types';

export interface SightOccluder {
  id: string;
  bounds: Phaser.Geom.Rectangle;
  blocksSight: boolean;
  blocksSightWhenOutside: boolean;
}

export interface VisionConfig {
  coneAngleDeg: number;
  coneRangePx: number;
  perceptionRadiusPx: number;
}

interface Segment2D {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface VisionPoint {
  x: number;
  y: number;
}

const DEFAULT_VISION_CONFIG: VisionConfig = {
  coneAngleDeg: 120,
  coneRangePx: 384,
  perceptionRadiusPx: 56,
};

/**
 * Project-Zomboid-inspired Field of View system:
 * - Configurable ~120 deg look cone + close 360 deg perception circle
 * - Blocked by sight-occluding walls without corner leaks (merged wall segments + corner rays)
 * - Open doors & windows allow sight from inside; when outside, exterior openings stop vision at the roof threshold
 * - Renders global darkened terrain outside vision while keeping terrain recognizable
 * - Spatial culling (evaluates only occluders within vision range)
 * - Debug overlay toggled by the V key
 */
export class VisionSystem {
  private readonly scene?: Phaser.Scene;
  private readonly config: VisionConfig;
  private readonly occluders: SightOccluder[] = [];
  private readonly buildingInteriors: Phaser.Geom.Rectangle[] = [];

  private darknessRT?: Phaser.GameObjects.RenderTexture;
  private visionBrush?: Phaser.GameObjects.Graphics;
  private debugGraphics?: Phaser.GameObjects.Graphics;
  private debugEnabled = false;

  private originX = 0;
  private originY = 0;
  private aimAngle = Math.PI / 2;
  private isInsideBuilding = false;
  private effectiveConeRangePx = DEFAULT_VISION_CONFIG.coneRangePx;
  private effectivePerceptionRadiusPx =
    DEFAULT_VISION_CONFIG.perceptionRadiusPx;
  private outsideDarknessAlpha = 0.64;
  private activeSegments: Segment2D[] = [];
  private activeOccluders: SightOccluder[] = [];
  private conePolygon: VisionPoint[] = [];
  private circlePolygon: VisionPoint[] = [];

  constructor(scene?: Phaser.Scene, config?: Partial<VisionConfig>) {
    this.scene = scene;
    this.config = { ...DEFAULT_VISION_CONFIG, ...config };

    if (this.scene) {
      this.darknessRT = this.scene.add.renderTexture(
        0,
        0,
        WORLD_WIDTH,
        WORLD_HEIGHT
      );
      this.darknessRT.setOrigin(0, 0);
      this.darknessRT.setDepth(DEPTH_LAYERS.VISION_OVERLAY);

      this.visionBrush = this.scene.make.graphics(undefined, false);

      this.debugGraphics = this.scene.add.graphics();
      this.debugGraphics.setDepth(DEPTH_LAYERS.VISION_DEBUG);
      this.debugGraphics.setVisible(false);
    }
  }

  public registerFromObject(
    descriptor: WorldObjectDescriptor,
    width: number,
    height: number
  ): void {
    if (!descriptor.blocksSight && !descriptor.blocksSightWhenOutside) {
      return;
    }

    this.occluders.push({
      id: descriptor.id,
      bounds: new Phaser.Geom.Rectangle(
        descriptor.worldX - width / 2,
        descriptor.worldY - height / 2,
        width,
        height
      ),
      blocksSight: descriptor.blocksSight,
      blocksSightWhenOutside: Boolean(descriptor.blocksSightWhenOutside),
    });
  }

  public registerMergedWallOccluder(
    id: string,
    rect: Phaser.Geom.Rectangle,
    options?: { blocksSight?: boolean; blocksSightWhenOutside?: boolean }
  ): void {
    this.occluders.push({
      id,
      bounds: rect,
      blocksSight: options?.blocksSight ?? true,
      blocksSightWhenOutside: options?.blocksSightWhenOutside ?? false,
    });
  }

  public registerBuildingInterior(bounds: Phaser.Geom.Rectangle): void {
    this.buildingInteriors.push(bounds);
  }

  public setOccluderState(
    id: string,
    state: { blocksSight?: boolean; blocksSightWhenOutside?: boolean }
  ): void {
    const occluder = this.occluders.find((occ) => occ.id === id);
    if (!occluder) {
      return;
    }
    if (state.blocksSight !== undefined) {
      occluder.blocksSight = state.blocksSight;
    }
    if (state.blocksSightWhenOutside !== undefined) {
      occluder.blocksSightWhenOutside = state.blocksSightWhenOutside;
    }
  }

  /**
   * Checks whether a straight segment between two world points is unobstructed
   * by solid sight-blocking walls (ignoring specified occluder IDs such as the target itself).
   */
  public hasLineOfSight(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    ignoreOccluderIds?: readonly string[]
  ): boolean {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-4) {
      return true;
    }

    const dirX = dx / dist;
    const dirY = dy / dist;
    const minX = Math.min(fromX, toX) - 2;
    const maxX = Math.max(fromX, toX) + 2;
    const minY = Math.min(fromY, toY) - 2;
    const maxY = Math.max(fromY, toY) + 2;

    for (const occ of this.occluders) {
      if (!occ.blocksSight) {
        continue;
      }
      if (ignoreOccluderIds && ignoreOccluderIds.includes(occ.id)) {
        continue;
      }

      const b = occ.bounds;
      if (b.right < minX || b.x > maxX || b.bottom < minY || b.y > maxY) {
        continue;
      }

      const segments: Segment2D[] = [
        { ax: b.x, ay: b.y, bx: b.right, by: b.y },
        { ax: b.right, ay: b.y, bx: b.right, by: b.bottom },
        { ax: b.right, ay: b.bottom, bx: b.x, by: b.bottom },
        { ax: b.x, ay: b.bottom, bx: b.x, by: b.y },
      ];

      for (const seg of segments) {
        const sx = seg.bx - seg.ax;
        const sy = seg.by - seg.ay;
        const denom = dirX * sy - dirY * sx;
        if (Math.abs(denom) < 1e-9) {
          continue;
        }
        const qpx = seg.ax - fromX;
        const qpy = seg.ay - fromY;
        const t = (qpx * sy - qpy * sx) / denom;
        if (t <= 1e-3 || t >= dist - 0.5) {
          continue;
        }
        const u = (qpx * dirY - qpy * dirX) / denom;
        if (u >= -1e-4 && u <= 1 + 1e-4) {
          return false;
        }
      }
    }

    return true;
  }

  public toggleDebug(): boolean {
    this.debugEnabled = !this.debugEnabled;
    if (this.debugGraphics) {
      this.debugGraphics.setVisible(this.debugEnabled);
      if (!this.debugEnabled) {
        this.debugGraphics.clear();
      }
    }
    return this.debugEnabled;
  }

  public isDebugEnabled(): boolean {
    return this.debugEnabled;
  }

  public update(
    originX: number,
    originY: number,
    aimAngle: number,
    isInsideBuilding: boolean,
    rangeMultiplier = 1,
    outsideDarknessAlpha = 0.64
  ): void {
    this.originX = originX;
    this.originY = originY;
    this.aimAngle = aimAngle;
    this.isInsideBuilding = isInsideBuilding;
    this.outsideDarknessAlpha = Phaser.Math.Clamp(outsideDarknessAlpha, 0, 0.9);

    const clampedMult = Phaser.Math.Clamp(rangeMultiplier, 0.2, 1.5);
    this.effectiveConeRangePx = this.config.coneRangePx * clampedMult;
    this.effectivePerceptionRadiusPx =
      this.config.perceptionRadiusPx * (0.5 + 0.5 * clampedMult);

    const maxRange = this.effectiveConeRangePx;
    const cullRect = new Phaser.Geom.Rectangle(
      originX - maxRange - 16,
      originY - maxRange - 16,
      (maxRange + 16) * 2,
      (maxRange + 16) * 2
    );

    this.activeOccluders = [];
    this.activeSegments = [];

    for (const occ of this.occluders) {
      const active =
        occ.blocksSight || (!isInsideBuilding && occ.blocksSightWhenOutside);
      if (!active) {
        continue;
      }
      if (!Phaser.Geom.Rectangle.Overlaps(cullRect, occ.bounds)) {
        continue;
      }

      this.activeOccluders.push(occ);
      const { x, y, right, bottom } = occ.bounds;
      this.activeSegments.push(
        { ax: x, ay: y, bx: right, by: y },
        { ax: right, ay: y, bx: right, by: bottom },
        { ax: right, ay: bottom, bx: x, by: bottom },
        { ax: x, ay: bottom, bx: x, by: y }
      );
    }

    const halfConeRad = Phaser.Math.DegToRad(this.config.coneAngleDeg) / 2;
    this.conePolygon = this.castConePolygon(
      originX,
      originY,
      aimAngle,
      halfConeRad,
      this.effectiveConeRangePx
    );
    this.circlePolygon = this.castCirclePolygon(
      originX,
      originY,
      this.effectivePerceptionRadiusPx
    );

    this.renderDarknessOverlay();
    if (this.debugEnabled) {
      this.renderDebugOverlay();
    }
  }

  public getConePolygon(): readonly VisionPoint[] {
    return this.conePolygon;
  }

  public getCirclePolygon(): readonly VisionPoint[] {
    return this.circlePolygon;
  }

  /**
   * Checks whether a world point (e.g. movable object or NPC) is currently visible
   * inside either the perception circle or the 120-degree look cone.
   */
  public isPointVisible(x: number, y: number): boolean {
    if (!this.isInsideBuilding) {
      for (const interior of this.buildingInteriors) {
        if (interior.contains(x, y)) {
          return false;
        }
      }
    }

    const dx = x - this.originX;
    const dy = y - this.originY;
    const dist = Math.hypot(dx, dy);

    if (dist > this.effectiveConeRangePx) {
      return false;
    }

    const inCircle = dist <= this.effectivePerceptionRadiusPx;
    let inCone = false;

    if (!inCircle && dist > 0.001) {
      const halfCone = Phaser.Math.DegToRad(this.config.coneAngleDeg) / 2;
      const angleToPoint = Math.atan2(dy, dx);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToPoint - this.aimAngle));
      inCone = diff <= halfCone;
    }

    if (!inCircle && !inCone) {
      return false;
    }

    if (dist <= 4) {
      return true;
    }

    const dirX = dx / dist;
    const dirY = dy / dist;
    const hitDist = this.castRayDistance(
      this.originX,
      this.originY,
      dirX,
      dirY,
      dist
    );
    return hitDist >= dist - 4;
  }

  private renderDarknessOverlay(): void {
    if (!this.darknessRT || !this.visionBrush) {
      return;
    }

    this.darknessRT.clear();
    this.darknessRT.fill(0x0b0f0a, this.outsideDarknessAlpha);

    this.visionBrush.clear();
    this.visionBrush.fillStyle(0xffffff, 1);

    if (this.conePolygon.length >= 3) {
      this.visionBrush.beginPath();
      this.visionBrush.moveTo(this.conePolygon[0].x, this.conePolygon[0].y);
      for (let i = 1; i < this.conePolygon.length; i++) {
        this.visionBrush.lineTo(this.conePolygon[i].x, this.conePolygon[i].y);
      }
      this.visionBrush.closePath();
      this.visionBrush.fillPath();
    }

    if (this.circlePolygon.length >= 3) {
      this.visionBrush.beginPath();
      this.visionBrush.moveTo(this.circlePolygon[0].x, this.circlePolygon[0].y);
      for (let i = 1; i < this.circlePolygon.length; i++) {
        this.visionBrush.lineTo(this.circlePolygon[i].x, this.circlePolygon[i].y);
      }
      this.visionBrush.closePath();
      this.visionBrush.fillPath();
    }

    this.darknessRT.erase(this.visionBrush);
    this.darknessRT.render();
  }

  private renderDebugOverlay(): void {
    if (!this.debugGraphics) {
      return;
    }

    const g = this.debugGraphics;
    g.clear();

    // 1. Sight blockers within range
    for (const occ of this.activeOccluders) {
      const color = occ.blocksSight ? 0xe09f3e : 0x5fa8d3;
      g.lineStyle(1, color, 0.95);
      g.strokeRect(
        occ.bounds.x,
        occ.bounds.y,
        occ.bounds.width,
        occ.bounds.height
      );
    }

    // 2. Perception circle rays
    g.lineStyle(1, 0x90be6d, 0.45);
    for (const pt of this.circlePolygon) {
      g.lineBetween(this.originX, this.originY, pt.x, pt.y);
    }

    // 3. Cone rays
    g.lineStyle(1, 0xf4d35e, 0.42);
    for (let i = 1; i < this.conePolygon.length; i++) {
      g.lineBetween(
        this.originX,
        this.originY,
        this.conePolygon[i].x,
        this.conePolygon[i].y
      );
    }

    // 4. Polygon perimeters
    if (this.conePolygon.length >= 3) {
      g.lineStyle(1, 0xf4d35e, 0.9);
      this.strokePolygonPoints(g, this.conePolygon);
    }
    if (this.circlePolygon.length >= 3) {
      g.lineStyle(1, 0x90be6d, 0.9);
      this.strokePolygonPoints(g, this.circlePolygon);
    }
  }

  private strokePolygonPoints(
    g: Phaser.GameObjects.Graphics,
    points: readonly VisionPoint[]
  ): void {
    if (points.length < 3) {
      return;
    }
    g.beginPath();
    g.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      g.lineTo(points[i].x, points[i].y);
    }
    g.closePath();
    g.strokePath();
  }

  private castConePolygon(
    ox: number,
    oy: number,
    centerAngle: number,
    halfAngle: number,
    maxDist: number
  ): VisionPoint[] {
    const relAngles: number[] = [];
    const stepCount = 30;
    for (let i = 0; i <= stepCount; i++) {
      relAngles.push(-halfAngle + (2 * halfAngle * i) / stepCount);
    }

    const cornerMaxDistSq = (maxDist + 8) * (maxDist + 8);
    const eps = 0.00025;

    for (const seg of this.activeSegments) {
      this.addCornerRelAngles(
        ox,
        oy,
        seg.ax,
        seg.ay,
        centerAngle,
        halfAngle,
        cornerMaxDistSq,
        eps,
        relAngles
      );
      this.addCornerRelAngles(
        ox,
        oy,
        seg.bx,
        seg.by,
        centerAngle,
        halfAngle,
        cornerMaxDistSq,
        eps,
        relAngles
      );
    }

    relAngles.sort((a, b) => a - b);

    const points: VisionPoint[] = [{ x: ox, y: oy }];
    let lastRel = -Infinity;

    for (const rel of relAngles) {
      if (rel - lastRel < 1e-6) {
        continue;
      }
      lastRel = rel;
      const angle = centerAngle + rel;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const dist = this.castRayDistance(ox, oy, dx, dy, maxDist);
      points.push({ x: ox + dx * dist, y: oy + dy * dist });
    }

    return points;
  }

  private castCirclePolygon(
    ox: number,
    oy: number,
    maxDist: number
  ): VisionPoint[] {
    const angles: number[] = [];
    const stepCount = 36;
    for (let i = 0; i < stepCount; i++) {
      angles.push(-Math.PI + (2 * Math.PI * i) / stepCount);
    }

    const cornerMaxDistSq = (maxDist + 8) * (maxDist + 8);
    const eps = 0.00025;

    for (const seg of this.activeSegments) {
      for (const [vx, vy] of [
        [seg.ax, seg.ay],
        [seg.bx, seg.by],
      ]) {
        const dx = vx - ox;
        const dy = vy - oy;
        if (dx * dx + dy * dy > cornerMaxDistSq) {
          continue;
        }
        const a = Math.atan2(dy, dx);
        angles.push(
          Phaser.Math.Angle.Wrap(a - eps),
          a,
          Phaser.Math.Angle.Wrap(a + eps)
        );
      }
    }

    angles.sort((a, b) => a - b);

    const points: VisionPoint[] = [];
    let lastAngle = -Infinity;

    for (const angle of angles) {
      if (angle - lastAngle < 1e-6) {
        continue;
      }
      lastAngle = angle;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const dist = this.castRayDistance(ox, oy, dx, dy, maxDist);
      points.push({ x: ox + dx * dist, y: oy + dy * dist });
    }

    return points;
  }

  private addCornerRelAngles(
    ox: number,
    oy: number,
    vx: number,
    vy: number,
    centerAngle: number,
    halfAngle: number,
    maxDistSq: number,
    eps: number,
    outRelAngles: number[]
  ): void {
    const dx = vx - ox;
    const dy = vy - oy;
    if (dx * dx + dy * dy > maxDistSq) {
      return;
    }

    const rel = Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - centerAngle);
    if (rel >= -halfAngle - eps && rel <= halfAngle + eps) {
      if (rel - eps >= -halfAngle) outRelAngles.push(rel - eps);
      if (rel >= -halfAngle && rel <= halfAngle) outRelAngles.push(rel);
      if (rel + eps <= halfAngle) outRelAngles.push(rel + eps);
    }
  }

  private castRayDistance(
    ox: number,
    oy: number,
    dx: number,
    dy: number,
    maxDist: number
  ): number {
    let minT = maxDist;

    for (const seg of this.activeSegments) {
      const sx = seg.bx - seg.ax;
      const sy = seg.by - seg.ay;
      const denom = dx * sy - dy * sx;

      if (Math.abs(denom) < 1e-9) {
        continue;
      }

      const qpx = seg.ax - ox;
      const qpy = seg.ay - oy;
      const t = (qpx * sy - qpy * sx) / denom;
      if (t < 0 || t >= minT) {
        continue;
      }

      const u = (qpx * dy - qpy * dx) / denom;
      if (u >= -1e-6 && u <= 1 + 1e-6) {
        minT = t;
      }
    }

    return minT;
  }

  public clear(): void {
    this.occluders.length = 0;
    this.buildingInteriors.length = 0;
    this.activeOccluders.length = 0;
    this.activeSegments.length = 0;
    this.darknessRT?.destroy();
    this.visionBrush?.destroy();
    this.debugGraphics?.destroy();
  }
}
