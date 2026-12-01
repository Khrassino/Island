import Phaser from 'phaser';
import { DEPTH_LAYERS, PALETTE } from '../constants';
import { overlapsWithMargin } from '../cover/CoverSystem';
import { VisionPoint } from '../vision/VisionSystem';

export interface RoomWallContourSegment {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'wall' | 'window' | 'door';
}

export interface RoomDefinition {
  id: string;
  /** Area where the character's feet count as inside this room (separate from physics). */
  detectionBounds: Phaser.Geom.Rectangle;
  /** Interior area covered by the opaque gray veil when another room is active. */
  veilBounds: Phaser.Geom.Rectangle;
  /** Wall, window, and door segments bordering this room. */
  wallSegments: RoomWallContourSegment[];
}

export interface BuildingRoomsConfig {
  id: string;
  /** World bounding box enclosing all room interiors of this building. */
  interiorBounds: Phaser.Geom.Rectangle;
  rooms: RoomDefinition[];
  transitionDurationMs?: number;
  hysteresisPx?: number;
}

interface RuntimeRoom {
  definition: RoomDefinition;
  contourGraphics: Phaser.GameObjects.Graphics;
}

interface RuntimeBuilding {
  id: string;
  interiorBounds: Phaser.Geom.Rectangle;
  rooms: RuntimeRoom[];
  veilRT: Phaser.GameObjects.RenderTexture;
  localBrush: Phaser.GameObjects.Graphics;
  activeRoomId: string | null;
  contourAlpha: number;
  transitionDurationMs: number;
  hysteresisPx: number;
}

/**
 * Manages multi-room interior detection, per-room opaque gray veils carved dynamically
 * by the player's actual line of sight through doors/windows, and visible wall contours
 * for buildings with any number of rooms.
 */
export class RoomSystem {
  private readonly scene: Phaser.Scene;
  private readonly veilLayer: Phaser.GameObjects.Layer;
  private readonly contourLayer: Phaser.GameObjects.Layer;
  private readonly buildings: RuntimeBuilding[] = [];
  private readonly veilColor: number;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.veilColor = Phaser.Display.Color.HexStringToColor(
      PALETTE.rockMid
    ).color;

    this.veilLayer = this.scene.add.layer();
    this.veilLayer.setDepth(DEPTH_LAYERS.ROOM_VEIL);

    this.contourLayer = this.scene.add.layer();
    this.contourLayer.setDepth(DEPTH_LAYERS.ROOM_WALL_CONTOUR);
  }

  public registerBuilding(config: BuildingRoomsConfig): void {
    const wallFillColor = Phaser.Display.Color.HexStringToColor(
      PALETTE.barkDark
    ).color;
    const wallStrokeColor = Phaser.Display.Color.HexStringToColor(
      PALETTE.outlineDark
    ).color;
    const wallHighlightColor = Phaser.Display.Color.HexStringToColor(
      PALETTE.barkLight
    ).color;
    const doorStrokeColor = Phaser.Display.Color.HexStringToColor(
      PALETTE.barkLight
    ).color;
    const windowColor = Phaser.Display.Color.HexStringToColor(
      PALETTE.waterShallow
    ).color;

    const veilRT = this.scene.add.renderTexture(
      config.interiorBounds.x,
      config.interiorBounds.y,
      config.interiorBounds.width,
      config.interiorBounds.height
    );
    veilRT.setOrigin(0, 0);
    veilRT.fill(this.veilColor, 1);
    veilRT.render();
    this.veilLayer.add(veilRT);

    const localBrush = this.scene.make.graphics(undefined, false);

    const runtimeRooms: RuntimeRoom[] = config.rooms.map((room) => {
      const contour = this.scene.add.graphics();
      for (const seg of room.wallSegments) {
        if (seg.kind === 'door') {
          contour.lineStyle(2, doorStrokeColor, 1);
          contour.strokeRect(
            seg.x + 1,
            seg.y + 1,
            seg.width - 2,
            seg.height - 2
          );
        } else if (seg.kind === 'window') {
          contour.lineStyle(2, wallStrokeColor, 1);
          contour.strokeRect(
            seg.x + 1,
            seg.y + 1,
            seg.width - 2,
            seg.height - 2
          );
          contour.fillStyle(windowColor, 1);
          contour.fillRect(seg.x + 4, seg.y + 6, seg.width - 8, seg.height - 12);
        } else {
          contour.lineStyle(2, wallStrokeColor, 1);
          contour.strokeRect(
            seg.x + 1,
            seg.y + 1,
            seg.width - 2,
            seg.height - 2
          );
          contour.lineStyle(2, wallHighlightColor, 0.75);
          contour.strokeRect(
            seg.x + 3,
            seg.y + 3,
            seg.width - 6,
            seg.height - 6
          );
          contour.fillStyle(wallFillColor, 0.25);
          contour.fillRect(seg.x + 4, seg.y + 4, seg.width - 8, seg.height - 8);
        }
      }
      contour.setAlpha(0);
      this.contourLayer.add(contour);

      return {
        definition: room,
        contourGraphics: contour,
      };
    });

    this.buildings.push({
      id: config.id,
      interiorBounds: config.interiorBounds,
      rooms: runtimeRooms,
      veilRT,
      localBrush,
      activeRoomId: null,
      contourAlpha: 0,
      transitionDurationMs: config.transitionDurationMs ?? 200,
      hysteresisPx: config.hysteresisPx ?? 10,
    });
  }

  public updateActiveRooms(footRect: Phaser.Geom.Rectangle): boolean {
    const footCenterX = footRect.centerX;
    const footCenterY = footRect.centerY;

    let anyInside = false;
    for (const building of this.buildings) {
      building.activeRoomId = this.resolveActiveRoom(
        building,
        footRect,
        footCenterX,
        footCenterY
      );
      if (building.activeRoomId !== null) {
        anyInside = true;
      }
    }
    return anyInside;
  }

  public renderVeils(
    deltaMs: number,
    conePolygon: readonly VisionPoint[],
    circlePolygon: readonly VisionPoint[]
  ): void {
    for (const building of this.buildings) {
      const nextActive = building.activeRoomId;
      const isInsideBuilding = nextActive !== null;
      const step =
        building.transitionDurationMs > 0
          ? deltaMs / building.transitionDurationMs
          : 1;

      // Update wall contours visibility when inside
      const targetContour = isInsideBuilding ? 1 : 0;
      if (Math.abs(building.contourAlpha - targetContour) < 0.001) {
        building.contourAlpha = targetContour;
      } else if (building.contourAlpha < targetContour) {
        building.contourAlpha = Math.min(1, building.contourAlpha + step);
      } else {
        building.contourAlpha = Math.max(0, building.contourAlpha - step);
      }

      const originX = building.interiorBounds.x;
      const originY = building.interiorBounds.y;

      building.veilRT.clear();
      for (const room of building.rooms) {
        const isCurrentRoom = room.definition.id === nextActive;
        if (!isCurrentRoom) {
          const vb = room.definition.veilBounds;
          building.veilRT.fill(
            this.veilColor,
            1,
            vb.x - originX,
            vb.y - originY,
            vb.width,
            vb.height
          );
        }

        // Keep wall/door contours visible on non-current rooms when inside
        room.contourGraphics.setAlpha(
          isInsideBuilding && !isCurrentRoom ? building.contourAlpha : 0
        );
      }

      if (isInsideBuilding) {
        building.localBrush.clear();
        building.localBrush.fillStyle(0xffffff, 1);
        this.drawPolygonLocal(
          building.localBrush,
          conePolygon,
          originX,
          originY
        );
        this.drawPolygonLocal(
          building.localBrush,
          circlePolygon,
          originX,
          originY
        );
        building.veilRT.erase(building.localBrush);
      }

      building.veilRT.render();
    }
  }

  public isInsideAnyBuilding(): boolean {
    return this.buildings.some((b) => b.activeRoomId !== null);
  }

  public getActiveRoomId(buildingId: string): string | null {
    return this.buildings.find((b) => b.id === buildingId)?.activeRoomId ?? null;
  }

  public getRoomIdAtPoint(x: number, y: number): string | null {
    for (const building of this.buildings) {
      if (building.activeRoomId !== null) {
        const activeRoom = building.rooms.find(
          (r) => r.definition.id === building.activeRoomId
        );
        if (activeRoom?.definition.detectionBounds.contains(x, y)) {
          return activeRoom.definition.id;
        }
      }
      for (const room of building.rooms) {
        if (room.definition.detectionBounds.contains(x, y)) {
          return room.definition.id;
        }
      }
    }
    return null;
  }

  private drawPolygonLocal(
    g: Phaser.GameObjects.Graphics,
    points: readonly VisionPoint[],
    originX: number,
    originY: number
  ): void {
    if (points.length < 3) {
      return;
    }
    g.beginPath();
    g.moveTo(points[0].x - originX, points[0].y - originY);
    for (let i = 1; i < points.length; i++) {
      g.lineTo(points[i].x - originX, points[i].y - originY);
    }
    g.closePath();
    g.fillPath();
  }

  private resolveActiveRoom(
    building: RuntimeBuilding,
    footRect: Phaser.Geom.Rectangle,
    footCenterX: number,
    footCenterY: number
  ): string | null {
    for (const room of building.rooms) {
      if (room.definition.id === building.activeRoomId) {
        continue;
      }
      if (room.definition.detectionBounds.contains(footCenterX, footCenterY)) {
        return room.definition.id;
      }
    }

    if (building.activeRoomId !== null) {
      const current = building.rooms.find(
        (r) => r.definition.id === building.activeRoomId
      );
      if (
        current &&
        overlapsWithMargin(
          footRect,
          current.definition.detectionBounds,
          building.hysteresisPx
        )
      ) {
        return current.definition.id;
      }
    }

    return null;
  }

  public destroy(): void {
    for (const building of this.buildings) {
      building.localBrush.destroy();
    }
    this.buildings.length = 0;
    this.veilLayer.destroy(true);
    this.contourLayer.destroy(true);
  }
}
