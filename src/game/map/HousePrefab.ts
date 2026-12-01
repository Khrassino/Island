import Phaser from 'phaser';
import { DEPTH_LAYERS, TILE_SIZE } from '../constants';
import { CoverSystem, overlapsWithMargin } from '../cover/CoverSystem';
import {
  InteractionSystem,
  VaultCheckResult,
} from '../interaction/InteractionSystem';
import { StorageContainer } from '../inventory/StorageContainer';
import { WorldItemManager } from '../items/WorldItem';
import { WorldObjectDescriptor } from '../types';
import { VisionSystem } from '../vision/VisionSystem';
import { MovingTestCrate } from './MovingTestCrate';
import { RoomSystem, RoomWallContourSegment } from './RoomSystem';

export interface HousePlacementOptions {
  startTileX: number;
  startTileY: number;
  widthTiles: number;
  heightTiles: number;
  doorTileX: number;
  windowTileX: number;
  dividerTileX: number;
  internalDoorTileY: number;
}

export interface HouseEnvironmentHooks {
  isDoorwayOccupied: (doorBounds: Phaser.Geom.Rectangle) => boolean;
  isLandingAreaFree: (
    landX: number,
    landY: number,
    ignoreCollider: Phaser.GameObjects.Zone
  ) => boolean;
  onToggleContainer: (container: StorageContainer) => void;
  isContainerOpen: (container: StorageContainer) => boolean;
  onToggleSleep: () => boolean;
  isSleeping: () => boolean;
}

export interface ToggleableObjectHandle {
  id: string;
  isOpen: () => boolean;
  setOpen: (open: boolean) => void;
}

export interface BuiltHouseInfo {
  roofBounds: Phaser.Geom.Rectangle;
  movingCrate: MovingTestCrate;
  storageContainer: StorageContainer;
  doors: ToggleableObjectHandle[];
  windows: ToggleableObjectHandle[];
}

function distanceToHorizontalSegment(
  px: number,
  py: number,
  segX1: number,
  segX2: number,
  segY: number
): number {
  const clampedX = Phaser.Math.Clamp(px, segX1, segX2);
  return Math.hypot(px - clampedX, py - segY);
}

/**
 * Builds a 2-room 3/4 cabin with:
 * - Wooden interior floors, front porch deck, and doorway thresholds
 * - Colliding perimeter & dividing walls
 * - Interactive exterior & internal doors (start open; E toggles; closed blocks walk+sight; blocked if occupied)
 * - Interactive window (starts closed; E toggles; sight transparent always; Space vaults both ways when open)
 * - Simple Y-sorted prop inside each room + autonomous moving test crate
 * - Independent main roof (15% inside) and front eaves/porch (35% outside under/near door, 15% inside)
 * - Multi-room registration in RoomSystem
 */
export function buildCabinHouse(
  scene: Phaser.Scene,
  movementColliders: Phaser.Physics.Arcade.StaticGroup,
  coverSystem: CoverSystem,
  roomSystem: RoomSystem,
  visionSystem: VisionSystem,
  interactionSystem: InteractionSystem,
  worldItemManager: WorldItemManager,
  objectDescriptors: WorldObjectDescriptor[],
  hooks: HouseEnvironmentHooks,
  options: HousePlacementOptions
): BuiltHouseInfo {
  const {
    startTileX,
    startTileY,
    widthTiles,
    heightTiles,
    doorTileX,
    windowTileX,
    dividerTileX,
    internalDoorTileY,
  } = options;

  const endTileX = startTileX + widthTiles - 1;
  const endTileY = startTileY + heightTiles - 1;
  const x0 = startTileX * TILE_SIZE;
  const y0 = startTileY * TILE_SIZE;
  const xEnd = (endTileX + 1) * TILE_SIZE;
  const yEnd = (endTileY + 1) * TILE_SIZE;
  const northSightY = y0 + 8;
  const southSightY = yEnd - 24;

  // 1. Floor layer (interior rooms + open doorways + front porch deck)
  const floorLayer = scene.add.layer();
  floorLayer.setDepth(DEPTH_LAYERS.HOUSE_FLOOR);

  for (let ty = startTileY + 1; ty <= endTileY - 1; ty++) {
    for (let tx = startTileX + 1; tx <= endTileX - 1; tx++) {
      if (tx === dividerTileX && ty !== internalDoorTileY) {
        continue;
      }
      const floorTile = scene.add.image(
        tx * TILE_SIZE,
        ty * TILE_SIZE,
        'house-floor'
      );
      floorTile.setOrigin(0, 0);
      floorLayer.add(floorTile);
    }
  }

  // Exterior doorway threshold
  const threshold = scene.add.image(
    doorTileX * TILE_SIZE,
    endTileY * TILE_SIZE,
    'house-door-threshold'
  );
  threshold.setOrigin(0, 0);
  floorLayer.add(threshold);

  // Porch wooden deck along the front (south) of the house
  for (let tx = startTileX; tx <= endTileX; tx++) {
    const porchTile = scene.add.image(
      tx * TILE_SIZE,
      (endTileY + 1) * TILE_SIZE,
      'house-porch-floor'
    );
    porchTile.setOrigin(0, 0);
    floorLayer.add(porchTile);
  }

  // 2. Perimeter walls, dividing wall, doors, and window (Y-sorted by baseY)
  const room1WallSegments: RoomWallContourSegment[] = [];
  const room2WallSegments: RoomWallContourSegment[] = [];

  const pushSegmentToRooms = (
    tx: number,
    seg: RoomWallContourSegment
  ): void => {
    if (tx <= dividerTileX) {
      room1WallSegments.push(seg);
    }
    if (tx >= dividerTileX) {
      room2WallSegments.push(seg);
    }
  };

  const doors: ToggleableObjectHandle[] = [];
  const windows: ToggleableObjectHandle[] = [];
  const highFrontWallSprites: Phaser.GameObjects.Image[] = [];

  let isInternalDoorOpen = true;
  const internalDoorwayRect = new Phaser.Geom.Rectangle(
    dividerTileX * TILE_SIZE,
    internalDoorTileY * TILE_SIZE,
    TILE_SIZE,
    TILE_SIZE
  );

  for (let ty = startTileY; ty <= endTileY; ty++) {
    for (let tx = startTileX; tx <= endTileX; tx++) {
      const isOuterPerimeter =
        tx === startTileX ||
        tx === endTileX ||
        ty === startTileY ||
        ty === endTileY;
      const isDividerWall =
        tx === dividerTileX && ty > startTileY && ty < endTileY;

      if (!isOuterPerimeter && !isDividerWall) {
        continue;
      }

      const centerX = tx * TILE_SIZE + TILE_SIZE / 2;
      const baseY = (ty + 1) * TILE_SIZE;
      const isSouthWall = ty === endTileY;
      const isNorthWall = ty === startTileY;

      // Exterior door: starts open; E toggles open/closed; closed blocks movement & sight
      if (isSouthWall && tx === doorTileX) {
        let isExtDoorOpen = true;
        const doorSprite = scene.add.image(centerX, baseY, 'house-door-leaf');
        doorSprite.setOrigin(0.5, 1);
        doorSprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY));

        const doorCollider = scene.add.zone(centerX, baseY - 12, TILE_SIZE, 24);
        scene.physics.add.existing(doorCollider, true);
        movementColliders.add(doorCollider);
        (doorCollider.body as Phaser.Physics.Arcade.StaticBody).enable = false;

        pushSegmentToRooms(tx, {
          x: tx * TILE_SIZE,
          y: ty * TILE_SIZE + 8,
          width: TILE_SIZE,
          height: 24,
          kind: 'door',
        });

        const doorBounds = new Phaser.Geom.Rectangle(
          tx * TILE_SIZE,
          southSightY,
          TILE_SIZE,
          24
        );
        const doorClearBounds = new Phaser.Geom.Rectangle(
          tx * TILE_SIZE + 2,
          southSightY,
          TILE_SIZE - 4,
          24
        );

        const extOccluderId = 'cabin-sight-door-ext';
        visionSystem.registerMergedWallOccluder(extOccluderId, doorBounds, {
          blocksSight: false,
          blocksSightWhenOutside: false,
        });

        const doorDesc: WorldObjectDescriptor = {
          id: `house-door-${tx}-${ty}`,
          kind: 'door',
          tileX: tx,
          tileY: ty,
          worldX: centerX,
          worldY: ty * TILE_SIZE + 2,
          blocksMovement: false,
          blocksSight: false,
          blocksSightWhenOutside: true,
        };
        objectDescriptors.push(doorDesc);
        visionSystem.registerFromObject(doorDesc, TILE_SIZE, 4);

        const applyExtDoorState = (open: boolean): void => {
          isExtDoorOpen = open;
          const closed = !isExtDoorOpen;
          doorSprite.setTexture(
            isExtDoorOpen ? 'house-door-leaf' : 'house-door-closed'
          );
          (doorCollider.body as Phaser.Physics.Arcade.StaticBody).enable =
            closed;
          visionSystem.setOccluderState(extOccluderId, {
            blocksSight: closed,
          });
          doorDesc.blocksMovement = closed;
          doorDesc.blocksSight = closed;
        };

        doors.push({
          id: doorDesc.id,
          isOpen: () => isExtDoorOpen,
          setOpen: applyExtDoorState,
        });

        interactionSystem.register({
          id: doorDesc.id,
          kind: 'door',
          getBounds: () => doorBounds,
          getInteractionCenter: () => ({
            x: doorBounds.centerX,
            y: doorBounds.centerY,
          }),
          ignoreOccluderIds: [extOccluderId],
          getPrompt: () => ({
            text: isExtDoorOpen ? 'E: Fechar' : 'E: Abrir',
          }),
          onInteract: () => {
            if (isExtDoorOpen && hooks.isDoorwayOccupied(doorClearBounds)) {
              interactionSystem.showTransientFeedback('Vão ocupado!');
              return false;
            }
            applyExtDoorState(!isExtDoorOpen);
            return true;
          },
        });
        continue;
      }

      // Internal open door linking Room 1 and Room 2: starts open; E toggles open/closed
      if (isDividerWall && ty === internalDoorTileY) {
        const internalDoorSprite = scene.add.image(
          centerX,
          baseY,
          'house-internal-door-open'
        );
        internalDoorSprite.setOrigin(0.5, 1);
        internalDoorSprite.setDepth(
          DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY)
        );

        const internalDoorCollider = scene.add.zone(
          centerX,
          baseY - TILE_SIZE / 2,
          TILE_SIZE,
          TILE_SIZE
        );
        scene.physics.add.existing(internalDoorCollider, true);
        movementColliders.add(internalDoorCollider);
        (
          internalDoorCollider.body as Phaser.Physics.Arcade.StaticBody
        ).enable = false;

        pushSegmentToRooms(tx, {
          x: tx * TILE_SIZE,
          y: ty * TILE_SIZE,
          width: TILE_SIZE,
          height: TILE_SIZE,
          kind: 'door',
        });

        const intOccluderId = 'cabin-sight-door-int';
        visionSystem.registerMergedWallOccluder(
          intOccluderId,
          internalDoorwayRect,
          { blocksSight: false }
        );

        const internalDoorDesc: WorldObjectDescriptor = {
          id: `house-internal-door-${tx}-${ty}`,
          kind: 'door',
          tileX: tx,
          tileY: ty,
          worldX: centerX,
          worldY: baseY - TILE_SIZE / 2,
          blocksMovement: false,
          blocksSight: false,
        };
        objectDescriptors.push(internalDoorDesc);

        const applyInternalDoorState = (open: boolean): void => {
          isInternalDoorOpen = open;
          const closed = !isInternalDoorOpen;
          internalDoorSprite.setTexture(
            isInternalDoorOpen
              ? 'house-internal-door-open'
              : 'house-internal-door-closed'
          );
          (
            internalDoorCollider.body as Phaser.Physics.Arcade.StaticBody
          ).enable = closed;
          visionSystem.setOccluderState(intOccluderId, {
            blocksSight: closed,
          });
          internalDoorDesc.blocksMovement = closed;
          internalDoorDesc.blocksSight = closed;
        };

        doors.push({
          id: internalDoorDesc.id,
          isOpen: () => isInternalDoorOpen,
          setOpen: applyInternalDoorState,
        });

        interactionSystem.register({
          id: internalDoorDesc.id,
          kind: 'door',
          getBounds: () => internalDoorwayRect,
          getInteractionCenter: () => ({
            x: internalDoorwayRect.centerX,
            y: internalDoorwayRect.centerY,
          }),
          ignoreOccluderIds: [intOccluderId],
          getPrompt: () => ({
            text: isInternalDoorOpen ? 'E: Fechar' : 'E: Abrir',
          }),
          onInteract: () => {
            if (
              isInternalDoorOpen &&
              hooks.isDoorwayOccupied(internalDoorwayRect)
            ) {
              interactionSystem.showTransientFeedback('Vão ocupado!');
              return false;
            }
            applyInternalDoorState(!isInternalDoorOpen);
            return true;
          },
        });
        continue;
      }

      // Window: starts closed; E opens/closes; blocks movement always; allows sight always; Space vaults when open
      if (isSouthWall && tx === windowTileX) {
        let isWindowOpen = false;
        const winSprite = scene.add.image(centerX, baseY, 'house-window');
        winSprite.setOrigin(0.5, 1);
        winSprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY));

        const winCollider = scene.add.zone(centerX, baseY - 12, TILE_SIZE, 24);
        scene.physics.add.existing(winCollider, true);
        movementColliders.add(winCollider);

        pushSegmentToRooms(tx, {
          x: tx * TILE_SIZE,
          y: ty * TILE_SIZE + 8,
          width: TILE_SIZE,
          height: 24,
          kind: 'window',
        });

        const winBounds = new Phaser.Geom.Rectangle(
          tx * TILE_SIZE,
          southSightY,
          TILE_SIZE,
          24
        );

        const winDesc: WorldObjectDescriptor = {
          id: `house-window-${tx}-${ty}`,
          kind: 'window',
          tileX: tx,
          tileY: ty,
          worldX: centerX,
          worldY: ty * TILE_SIZE + 2,
          blocksMovement: true,
          blocksSight: false,
          blocksSightWhenOutside: true,
        };
        objectDescriptors.push(winDesc);
        visionSystem.registerFromObject(winDesc, TILE_SIZE, 4);

        const computeWindowVault = (
          footRect: Phaser.Geom.Rectangle
        ): VaultCheckResult | null => {
          if (!isWindowOpen) {
            return null;
          }
          const fromOutside = footRect.centerY >= winBounds.centerY;
          const alignX = centerX;
          const alignY = fromOutside ? baseY + 16 : southSightY - 4;
          const landX = centerX;
          const landY = fromOutside ? southSightY - 4 : baseY + 18;
          const facing = fromOutside ? 'up' : 'down';

          if (!hooks.isLandingAreaFree(landX, landY, winCollider)) {
            return {
              solution: null,
              blockedReason: 'Destino bloqueado!',
            };
          }

          return {
            solution: {
              obstacleCollider: winCollider,
              alignX,
              alignY,
              landX,
              landY,
              facing,
            },
          };
        };

        const applyWindowState = (open: boolean): void => {
          isWindowOpen = open;
          winSprite.setTexture(
            isWindowOpen ? 'house-window-open' : 'house-window'
          );
        };

        windows.push({
          id: winDesc.id,
          isOpen: () => isWindowOpen,
          setOpen: applyWindowState,
        });

        interactionSystem.register({
          id: winDesc.id,
          kind: 'window',
          getBounds: () => winBounds,
          getInteractionCenter: () => ({
            x: winBounds.centerX,
            y: winBounds.centerY,
          }),
          getPrompt: (ctx) => {
            if (!isWindowOpen) {
              return { text: 'E: Abrir' };
            }
            const vaultCheck = computeWindowVault(ctx.footRect);
            if (vaultCheck && !vaultCheck.solution) {
              return { text: 'E: Fechar · Destino bloqueado' };
            }
            return { text: 'E: Fechar · Espaço: Pular' };
          },
          onInteract: () => {
            applyWindowState(!isWindowOpen);
            return true;
          },
          getVaultCheck: (ctx) => computeWindowVault(ctx.footRect),
        });
        continue;
      }

      // Solid wall segment (separated layers: perimeter wall, divider wall, high & lowered front wall)
      // Movement collider & sight occluders remain completely independent from textures.
      if (isSouthWall) {
        const lowFrontWall = scene.add.image(
          centerX,
          baseY,
          'house-wall-front-low'
        );
        lowFrontWall.setOrigin(0.5, 1);
        lowFrontWall.setDepth(
          DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY) - 1
        );

        const highFrontWall = scene.add.image(
          centerX,
          baseY,
          'house-wall-front-high'
        );
        highFrontWall.setOrigin(0.5, 1);
        highFrontWall.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY));
        highFrontWallSprites.push(highFrontWall);
      } else {
        const wallSprite = scene.add.image(
          centerX,
          baseY,
          isDividerWall ? 'house-divider-wall' : 'house-wall'
        );
        wallSprite.setOrigin(0.5, 1);
        wallSprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY));
      }

      let colliderWidth = TILE_SIZE;
      let colliderHeight = isNorthWall || isSouthWall ? 24 : TILE_SIZE;
      let colliderCenterX = centerX;
      let colliderCenterY =
        isNorthWall || isSouthWall ? baseY - 12 : baseY - TILE_SIZE / 2;

      if (isSouthWall && tx === doorTileX - 1) {
        colliderWidth = TILE_SIZE - 4;
        colliderCenterX = centerX - 2;
      } else if (isSouthWall && tx === doorTileX + 1) {
        colliderWidth = TILE_SIZE - 4;
        colliderCenterX = centerX + 2;
      }

      if (isDividerWall && ty === internalDoorTileY - 1) {
        colliderHeight = TILE_SIZE - 4;
        colliderCenterY = baseY - TILE_SIZE / 2 - 2;
      } else if (isDividerWall && ty === internalDoorTileY + 1) {
        colliderHeight = TILE_SIZE - 4;
        colliderCenterY = baseY - TILE_SIZE / 2 + 2;
      }

      const wallCollider = scene.add.zone(
        colliderCenterX,
        colliderCenterY,
        colliderWidth,
        colliderHeight
      );
      scene.physics.add.existing(wallCollider, true);
      movementColliders.add(wallCollider);

      pushSegmentToRooms(tx, {
        x: tx * TILE_SIZE,
        y: isNorthWall || isSouthWall ? ty * TILE_SIZE + 8 : ty * TILE_SIZE,
        width: TILE_SIZE,
        height: isNorthWall || isSouthWall ? 24 : TILE_SIZE,
        kind: 'wall',
      });

      const wallDesc: WorldObjectDescriptor = {
        id: `house-wall-${tx}-${ty}`,
        kind: 'wall',
        tileX: tx,
        tileY: ty,
        worldX: centerX,
        worldY: colliderCenterY,
        blocksMovement: true,
        blocksSight: true,
      };
      objectDescriptors.push(wallDesc);
    }
  }

  // Front wall switches to lowered interior version smoothly when player is inside
  if (highFrontWallSprites.length > 0) {
    coverSystem.registerCover({
      id: 'house-front-wall-high',
      kind: 'frontWallHigh',
      layerKey: 'world',
      sprites: highFrontWallSprites,
      detectionMode: 'foot',
      detectionRects: [],
      insideAlpha: 0,
      outsideAlpha: 1,
      transitionDurationMs: 200,
      hysteresisPx: 6,
      resolveTargetAlpha: (context) => ({
        active: context.isInsideBuilding,
        targetAlpha: context.isInsideBuilding ? 0 : 1,
      }),
    });
  }

  // Register merged seamless sight-blocking rectangles aligned with wall footprints
  // North wall (24px thick)
  visionSystem.registerMergedWallOccluder(
    'cabin-sight-north',
    new Phaser.Geom.Rectangle(x0, northSightY, widthTiles * TILE_SIZE, 24)
  );
  // West wall
  visionSystem.registerMergedWallOccluder(
    'cabin-sight-west',
    new Phaser.Geom.Rectangle(
      x0,
      northSightY,
      TILE_SIZE,
      yEnd - northSightY
    )
  );
  // East wall
  visionSystem.registerMergedWallOccluder(
    'cabin-sight-east',
    new Phaser.Geom.Rectangle(
      endTileX * TILE_SIZE,
      northSightY,
      TILE_SIZE,
      yEnd - northSightY
    )
  );
  // South wall segments around exterior door and window
  visionSystem.registerMergedWallOccluder(
    'cabin-sight-south-left',
    new Phaser.Geom.Rectangle(
      x0,
      southSightY,
      (doorTileX - startTileX) * TILE_SIZE,
      24
    )
  );
  visionSystem.registerMergedWallOccluder(
    'cabin-sight-south-mid',
    new Phaser.Geom.Rectangle(
      (doorTileX + 1) * TILE_SIZE,
      southSightY,
      (windowTileX - doorTileX - 1) * TILE_SIZE,
      24
    )
  );
  visionSystem.registerMergedWallOccluder(
    'cabin-sight-south-right',
    new Phaser.Geom.Rectangle(
      (windowTileX + 1) * TILE_SIZE,
      southSightY,
      (endTileX - windowTileX) * TILE_SIZE,
      24
    )
  );
  // Divider wall segments above and below internal door (sealed into N & S walls)
  visionSystem.registerMergedWallOccluder(
    'cabin-sight-divider-top',
    new Phaser.Geom.Rectangle(
      dividerTileX * TILE_SIZE,
      y0 + TILE_SIZE,
      TILE_SIZE,
      (internalDoorTileY - startTileY - 1) * TILE_SIZE
    )
  );
  visionSystem.registerMergedWallOccluder(
    'cabin-sight-divider-bottom',
    new Phaser.Geom.Rectangle(
      dividerTileX * TILE_SIZE,
      (internalDoorTileY + 1) * TILE_SIZE,
      TILE_SIZE,
      yEnd - (internalDoorTileY + 1) * TILE_SIZE
    )
  );

  // 3. Simple static object inside each room + autonomous moving crate across rooms
  const tableX = (startTileX + 2) * TILE_SIZE + TILE_SIZE / 2;
  const tableBaseY = (startTileY + 3) * TILE_SIZE;
  const tableSprite = scene.add.image(tableX, tableBaseY, 'prop-table');
  tableSprite.setOrigin(0.5, 1);
  tableSprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(tableBaseY));
  const tableCollider = scene.add.zone(tableX, tableBaseY - 10, 32, 16);
  scene.physics.add.existing(tableCollider, true);
  movementColliders.add(tableCollider);

  const crateX = (endTileX - 2) * TILE_SIZE + TILE_SIZE / 2;
  const crateBaseY = (startTileY + 3) * TILE_SIZE;
  const crateSprite = scene.add.image(crateX, crateBaseY, 'prop-crate');
  crateSprite.setOrigin(0.5, 1);
  crateSprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(crateBaseY));
  const crateCollider = scene.add.zone(crateX, crateBaseY - 10, 24, 16);
  scene.physics.add.existing(crateCollider, true);
  movementColliders.add(crateCollider);

  // Interactive storage crate inside Room 1
  const storageContainer = new StorageContainer(
    scene,
    movementColliders,
    interactionSystem,
    {
      id: 'cabin-storage-crate',
      name: 'Caixa de armazenamento',
      x: (startTileX + 1) * TILE_SIZE + TILE_SIZE / 2,
      baseY: (startTileY + 5) * TILE_SIZE,
      textureKey: 'prop-storage-crate',
      maxWeight: 12.0,
      initialItems: [
        { itemId: 'canned_food', quantity: 1 },
        { itemId: 'empty_bottle', quantity: 1 },
      ],
      onToggleOpen: hooks.onToggleContainer,
      isContainerOpen: hooks.isContainerOpen,
    }
  );

  // Cabin bed inside Room 2 (northeast corner)
  const bedX = (endTileX - 1) * TILE_SIZE + TILE_SIZE / 2;
  const bedBaseY = (startTileY + 2) * TILE_SIZE + 16;
  const bedSprite = scene.add.image(bedX, bedBaseY, 'prop-bed');
  bedSprite.setOrigin(0.5, 1);
  bedSprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(bedBaseY));
  const bedCollider = scene.add.zone(bedX, bedBaseY - 18, 24, 32);
  scene.physics.add.existing(bedCollider, true);
  movementColliders.add(bedCollider);

  const bedBounds = new Phaser.Geom.Rectangle(bedX - 14, bedBaseY - 38, 28, 36);
  interactionSystem.register({
    id: 'cabin-bed',
    kind: 'bed',
    getBounds: () => bedBounds,
    getInteractionCenter: () => ({ x: bedX, y: bedBaseY - 18 }),
    maxDistancePx: 48,
    getPrompt: () => ({
      text: hooks.isSleeping() ? 'E: Acordar' : 'E: Dormir',
    }),
    onInteract: () => hooks.onToggleSleep(),
  });

  // Scatter a few items inside Room 1 and Room 2 with fixed IDs (visibility governed by FOV & room veils)
  worldItemManager.spawnInitialItem(
    'init-cabin-r1-canned_food',
    'canned_food',
    (startTileX + 3) * TILE_SIZE + 20,
    (startTileY + 2) * TILE_SIZE + 24,
    1
  );
  worldItemManager.spawnInitialItem(
    'init-cabin-r1-empty_bottle',
    'empty_bottle',
    (startTileX + 1) * TILE_SIZE + 16,
    (startTileY + 2) * TILE_SIZE + 20,
    1
  );
  worldItemManager.spawnInitialItem(
    'init-cabin-r2-canned_food',
    'canned_food',
    (endTileX - 1) * TILE_SIZE + 8,
    (startTileY + 4) * TILE_SIZE + 24,
    1
  );
  worldItemManager.spawnInitialItem(
    'init-cabin-r2-branch',
    'branch',
    (dividerTileX + 1) * TILE_SIZE + 20,
    (startTileY + 2) * TILE_SIZE + 20,
    2
  );
  worldItemManager.spawnInitialItem(
    'init-cabin-r2-coconut',
    'coconut',
    (dividerTileX + 2) * TILE_SIZE + 8,
    (startTileY + 2) * TILE_SIZE + 28,
    1
  );

  const movingCrate = new MovingTestCrate(
    scene,
    {
      x: (startTileX + 3) * TILE_SIZE + TILE_SIZE / 2,
      y: (internalDoorTileY + 1) * TILE_SIZE - 2,
    },
    {
      x: (endTileX - 2) * TILE_SIZE + TILE_SIZE / 2,
      y: (internalDoorTileY + 1) * TILE_SIZE - 2,
    },
    56,
    (nextRect) => {
      if (
        !isInternalDoorOpen &&
        Phaser.Geom.Rectangle.Overlaps(nextRect, internalDoorwayRect)
      ) {
        return false;
      }
      return true;
    }
  );

  // 4. Register 2 rooms in RoomSystem (scalable to any number of rooms)
  const interiorLeft = (startTileX + 1) * TILE_SIZE;
  const interiorTop = (startTileY + 1) * TILE_SIZE;
  const interiorWidth = (widthTiles - 2) * TILE_SIZE;
  const interiorHeight = (heightTiles - 2) * TILE_SIZE;
  const interiorBounds = new Phaser.Geom.Rectangle(
    interiorLeft,
    interiorTop,
    interiorWidth,
    interiorHeight
  );
  visionSystem.registerBuildingInterior(interiorBounds);

  const room1VeilX = interiorLeft;
  const room1VeilW = (dividerTileX - (startTileX + 1)) * TILE_SIZE;
  const room2VeilX = (dividerTileX + 1) * TILE_SIZE;
  const room2VeilW = (endTileX - (dividerTileX + 1)) * TILE_SIZE;

  const room1DetectRect = new Phaser.Geom.Rectangle(
    room1VeilX,
    interiorTop,
    room1VeilW + 10,
    interiorHeight + 8
  );
  const room2DetectRect = new Phaser.Geom.Rectangle(
    room2VeilX - 10,
    interiorTop,
    room2VeilW + 10,
    interiorHeight + 8
  );

  roomSystem.registerBuilding({
    id: 'cabin-main',
    interiorBounds,
    rooms: [
      {
        id: 'cabin-room-west',
        detectionBounds: room1DetectRect,
        veilBounds: new Phaser.Geom.Rectangle(
          room1VeilX,
          interiorTop,
          room1VeilW,
          interiorHeight
        ),
        wallSegments: room1WallSegments,
      },
      {
        id: 'cabin-room-east',
        detectionBounds: room2DetectRect,
        veilBounds: new Phaser.Geom.Rectangle(
          room2VeilX,
          interiorTop,
          room2VeilW,
          interiorHeight
        ),
        wallSegments: room2WallSegments,
      },
    ],
    transitionDurationMs: 200,
    hysteresisPx: 10,
  });

  // 5. Separated Roof Covers (Main Roof, Front Porch Eaves, and Chimney)
  const roofCenterX = (x0 + xEnd) / 2;
  const roofTopY = y0 - 16;
  const roofWidth = 360;
  const roofHeight = 228;
  const roofBounds = new Phaser.Geom.Rectangle(
    roofCenterX - roofWidth / 2,
    roofTopY,
    roofWidth,
    roofHeight
  );

  coverSystem.createSpriteCover({
    id: 'house-main-roof',
    kind: 'roof',
    layerKey: 'main',
    x: roofCenterX,
    y: roofTopY,
    textureKey: 'house-roof',
    originX: 0.5,
    originY: 0,
    detectionMode: 'foot',
    detectionRects: [],
    insideAlpha: 0.15,
    outsideAlpha: 1,
    transitionDurationMs: 200,
    hysteresisPx: 6,
    resolveTargetAlpha: (context) => ({
      active: context.isInsideBuilding,
      targetAlpha: context.isInsideBuilding ? 0.15 : 1,
    }),
  });

  coverSystem.createSpriteCover({
    id: 'house-chimney',
    kind: 'chimney',
    layerKey: 'chimney',
    x: xEnd - TILE_SIZE * 1.5,
    y: y0 + 28,
    textureKey: 'house-chimney',
    originX: 0.5,
    originY: 1,
    detectionMode: 'foot',
    detectionRects: [],
    insideAlpha: 0.15,
    outsideAlpha: 1,
    transitionDurationMs: 200,
    hysteresisPx: 6,
    resolveTargetAlpha: (context) => ({
      active: context.isInsideBuilding,
      targetAlpha: context.isInsideBuilding ? 0.15 : 1,
    }),
  });

  const eaveTopY = yEnd - TILE_SIZE + 16;
  const eaveBounds = new Phaser.Geom.Rectangle(
    roofCenterX - 184,
    eaveTopY - 4,
    368,
    60
  );
  const doorSegX1 = doorTileX * TILE_SIZE;
  const doorSegX2 = (doorTileX + 1) * TILE_SIZE;
  const doorSegY = yEnd;
  const maxDoorApproachDist = 1.5 * TILE_SIZE;

  coverSystem.createSpriteCover({
    id: 'house-porch-eave',
    kind: 'eave',
    layerKey: 'eave',
    x: roofCenterX,
    y: eaveTopY,
    textureKey: 'house-porch-eave',
    originX: 0.5,
    originY: 0,
    detectionMode: 'visual',
    detectionRects: [eaveBounds],
    insideAlpha: 0.15,
    outsideAlpha: 1,
    transitionDurationMs: 200,
    hysteresisPx: 6,
    resolveTargetAlpha: (context, currentlyActive, hysteresisPx) => {
      if (context.isInsideBuilding) {
        return { active: true, targetAlpha: 0.15 };
      }

      const margin = currentlyActive ? hysteresisPx : 0;
      const underPorchOrEave = overlapsWithMargin(
        context.visualRect,
        eaveBounds,
        margin
      );
      const nearDoorOutside =
        context.footRect.bottom >= doorSegY - 8 &&
        distanceToHorizontalSegment(
          context.footRect.centerX,
          context.footRect.centerY,
          doorSegX1,
          doorSegX2,
          doorSegY
        ) <=
          maxDoorApproachDist + margin;

      if (underPorchOrEave || nearDoorOutside) {
        return { active: true, targetAlpha: 0.35 };
      }
      return { active: false, targetAlpha: 1 };
    },
  });

  return { roofBounds, movingCrate, storageContainer, doors, windows };
}
