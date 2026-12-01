import Phaser from 'phaser';
import {
  DEPTH_LAYERS,
  MAP_HEIGHT_TILES,
  MAP_WIDTH_TILES,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../constants';
import { CoverSystem } from '../cover/CoverSystem';
import {
  InteractionSystem,
  VaultCheckResult,
} from '../interaction/InteractionSystem';
import { StorageContainer } from '../inventory/StorageContainer';
import { WorldItemManager } from '../items/WorldItem';
import {
  SavedContainerState,
  SavedMovableObjectState,
  SavedToggleableObjectState,
} from '../save/SaveTypes';
import { TileCell, TileTerrain, WorldObjectDescriptor } from '../types';
import { VisionSystem } from '../vision/VisionSystem';
import { buildCabinHouse, ToggleableObjectHandle } from './HousePrefab';
import { MovingTestCrate } from './MovingTestCrate';
import { RoomSystem } from './RoomSystem';

function seededValue(x: number, y: number, salt = 0): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export interface IslandInteractionHooks {
  onToggleContainer: (container: StorageContainer) => void;
  isContainerOpen: (container: StorageContainer) => boolean;
  onToggleSleep: () => boolean;
  isSleeping: () => boolean;
  hasEmptyBottle: () => boolean;
  onFillWaterBottle: () => boolean;
}

export class TestIslandMap {
  public readonly grid: TileCell[][] = [];
  public readonly movementColliders: Phaser.Physics.Arcade.StaticGroup;
  public readonly objectDescriptors: WorldObjectDescriptor[] = [];
  public readonly roofBoundsList: Phaser.Geom.Rectangle[] = [];
  public readonly movingCrates: MovingTestCrate[] = [];
  public readonly storageContainers: StorageContainer[] = [];
  public readonly doors: ToggleableObjectHandle[] = [];
  public readonly windows: ToggleableObjectHandle[] = [];
  public readonly spawnPoint: { x: number; y: number };

  private readonly scene: Phaser.Scene;
  private readonly coverSystem: CoverSystem;
  private readonly roomSystem: RoomSystem;
  private readonly visionSystem: VisionSystem;
  private readonly interactionSystem: InteractionSystem;
  private readonly worldItemManager: WorldItemManager;
  private readonly interactionHooks: IslandInteractionHooks;
  private readonly waterSprites: Array<{
    sprite: Phaser.GameObjects.Image;
    phaseOffset: number;
  }> = [];
  private occupantFootRectProvider?: () => Phaser.Geom.Rectangle | null;
  private waterAnimElapsedMs = 0;
  private lastWaterStep = -1;

  constructor(
    scene: Phaser.Scene,
    coverSystem: CoverSystem,
    roomSystem: RoomSystem,
    visionSystem: VisionSystem,
    interactionSystem: InteractionSystem,
    worldItemManager: WorldItemManager,
    interactionHooks: IslandInteractionHooks
  ) {
    this.scene = scene;
    this.coverSystem = coverSystem;
    this.roomSystem = roomSystem;
    this.visionSystem = visionSystem;
    this.interactionSystem = interactionSystem;
    this.worldItemManager = worldItemManager;
    this.interactionHooks = interactionHooks;
    this.movementColliders = scene.physics.add.staticGroup();

    this.spawnPoint = {
      x: 21 * TILE_SIZE + TILE_SIZE / 2,
      y: 24 * TILE_SIZE + TILE_SIZE / 2,
    };

    this.buildTerrainGrid();
    this.renderTerrainTiles();
    this.renderTransitionBorders();
    this.placeCabin();
    this.placeWaterBarrel();
    this.placeTestFence();
    this.placeNaturalObjects();
    this.placeExteriorItems();
  }

  public setOccupantFootRectProvider(
    provider: () => Phaser.Geom.Rectangle | null
  ): void {
    this.occupantFootRectProvider = provider;
  }

  public isDoorwayOccupied(doorBounds: Phaser.Geom.Rectangle): boolean {
    const playerFoot = this.occupantFootRectProvider?.();
    if (playerFoot && Phaser.Geom.Rectangle.Overlaps(playerFoot, doorBounds)) {
      return true;
    }

    for (const crate of this.movingCrates) {
      if (Phaser.Geom.Rectangle.Overlaps(crate.getFootprintRect(), doorBounds)) {
        return true;
      }
    }

    return false;
  }

  public isRectBlockedByObstacles(
    rect: Phaser.Geom.Rectangle,
    ignoreCollider?: Phaser.GameObjects.Zone
  ): boolean {
    if (
      rect.x < 0 ||
      rect.y < 0 ||
      rect.right > WORLD_WIDTH ||
      rect.bottom > WORLD_HEIGHT
    ) {
      return true;
    }

    const colliders = this.movementColliders.getChildren();
    for (const child of colliders) {
      if (ignoreCollider && child === ignoreCollider) {
        continue;
      }
      const body = child.body as Phaser.Physics.Arcade.StaticBody | undefined;
      if (!body || !body.enable) {
        continue;
      }
      const bodyRect = new Phaser.Geom.Rectangle(
        body.x,
        body.y,
        body.width,
        body.height
      );
      if (Phaser.Geom.Rectangle.Overlaps(rect, bodyRect)) {
        return true;
      }
    }

    for (const crate of this.movingCrates) {
      if (Phaser.Geom.Rectangle.Overlaps(rect, crate.getFootprintRect())) {
        return true;
      }
    }

    return false;
  }

  public isLandingAreaFree(
    landX: number,
    landY: number,
    ignoreCollider: Phaser.GameObjects.Zone
  ): boolean {
    // 2px clearance margin around the 20x12 foot box prevents wedging right against adjacent rocks/walls
    const clearanceRect = new Phaser.Geom.Rectangle(
      landX - 12,
      landY - 14,
      24,
      16
    );
    return !this.isRectBlockedByObstacles(clearanceRect, ignoreCollider);
  }

  private placeCabin(): void {
    const built = buildCabinHouse(
      this.scene,
      this.movementColliders,
      this.coverSystem,
      this.roomSystem,
      this.visionSystem,
      this.interactionSystem,
      this.worldItemManager,
      this.objectDescriptors,
      {
        isDoorwayOccupied: (rect) => this.isDoorwayOccupied(rect),
        isLandingAreaFree: (x, y, ignore) =>
          this.isLandingAreaFree(x, y, ignore),
        onToggleContainer: this.interactionHooks.onToggleContainer,
        isContainerOpen: this.interactionHooks.isContainerOpen,
        onToggleSleep: this.interactionHooks.onToggleSleep,
        isSleeping: this.interactionHooks.isSleeping,
      },
      {
        startTileX: 19,
        startTileY: 14,
        widthTiles: 11,
        heightTiles: 7,
        doorTileX: 21,
        windowTileX: 27,
        dividerTileX: 24,
        internalDoorTileY: 17,
      }
    );
    this.roofBoundsList.push(built.roofBounds);
    this.movingCrates.push(built.movingCrate);
    this.storageContainers.push(built.storageContainer);
    this.doors.push(...built.doors);
    this.windows.push(...built.windows);
  }

  private placeWaterBarrel(): void {
    // Drinking water barrel placed right outside the west end of the cabin porch
    const tileX = 18;
    const tileY = 21;
    const baseX = tileX * TILE_SIZE + TILE_SIZE / 2;
    const baseY = (tileY + 1) * TILE_SIZE;

    const barrelSprite = this.scene.add.image(
      baseX,
      baseY,
      'prop-water-barrel'
    );
    barrelSprite.setOrigin(0.5, 1);
    barrelSprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY));

    const barrelCollider = this.scene.add.zone(baseX, baseY - 10, 20, 16);
    this.scene.physics.add.existing(barrelCollider, true);
    this.movementColliders.add(barrelCollider);

    const barrelBounds = new Phaser.Geom.Rectangle(
      baseX - 10,
      baseY - 30,
      20,
      28
    );

    this.interactionSystem.register({
      id: 'drinking-water-barrel',
      kind: 'barrel',
      getBounds: () => barrelBounds,
      getInteractionCenter: () => ({ x: baseX, y: baseY - 14 }),
      maxDistancePx: 48,
      getPrompt: () => ({
        text: this.interactionHooks.hasEmptyBottle()
          ? 'E: Encher'
          : 'Barril de água potável',
      }),
      onInteract: () => this.interactionHooks.onFillWaterBottle(),
    });
  }

  private placeTestFence(): void {
    // Low wooden fence south-east of the cabin:
    // tiles 25 & 26 are clear on both sides; tile 27 has a rock flush behind it to test blocked landings.
    const fenceTiles = [25, 26, 27];
    const fenceTileY = 26;
    for (const tx of fenceTiles) {
      this.spawnLowFenceSegment(tx, fenceTileY, `fence-${tx}-${fenceTileY}`);
    }
  }

  private spawnLowFenceSegment(
    tileX: number,
    tileY: number,
    id: string
  ): void {
    const baseX = tileX * TILE_SIZE + TILE_SIZE / 2;
    const baseY = (tileY + 1) * TILE_SIZE;

    const fenceSprite = this.scene.add.image(baseX, baseY, 'prop-fence-h');
    fenceSprite.setOrigin(0.5, 1);
    fenceSprite.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY - 4));

    const fenceCollider = this.scene.add.zone(baseX, baseY - 8, TILE_SIZE, 12);
    this.scene.physics.add.existing(fenceCollider, true);
    this.movementColliders.add(fenceCollider);

    const fenceBounds = new Phaser.Geom.Rectangle(
      tileX * TILE_SIZE,
      baseY - 14,
      TILE_SIZE,
      12
    );

    const descriptor: WorldObjectDescriptor = {
      id,
      kind: 'fence',
      tileX,
      tileY,
      worldX: baseX,
      worldY: baseY - 8,
      blocksMovement: true,
      blocksSight: false,
    };
    this.objectDescriptors.push(descriptor);

    const computeFenceVault = (
      footRect: Phaser.Geom.Rectangle
    ): VaultCheckResult => {
      const fromSouth = footRect.centerY >= fenceBounds.centerY;
      const alignX = baseX;
      const alignY = fromSouth ? baseY + 10 : baseY - 18;
      const landX = baseX;
      const landY = fromSouth ? baseY - 18 : baseY + 12;
      const facing = fromSouth ? 'up' : 'down';

      if (!this.isLandingAreaFree(landX, landY, fenceCollider)) {
        return {
          solution: null,
          blockedReason: 'Destino bloqueado!',
        };
      }

      return {
        solution: {
          obstacleCollider: fenceCollider,
          alignX,
          alignY,
          landX,
          landY,
          facing,
        },
      };
    };

    this.interactionSystem.register({
      id,
      kind: 'fence',
      getBounds: () => fenceBounds,
      getInteractionCenter: () => ({
        x: fenceBounds.centerX,
        y: fenceBounds.centerY,
      }),
      getPrompt: (ctx) => {
        const vaultCheck = computeFenceVault(ctx.footRect);
        if (!vaultCheck.solution) {
          return {
            text: 'Destino bloqueado',
            highlightColor: this.interactionSystem.getBlockedHighlightColor(),
          };
        }
        return { text: 'Espaço: Pular' };
      },
      getVaultCheck: (ctx) => computeFenceVault(ctx.footRect),
    });
  }

  public update(deltaMs: number): void {
    this.waterAnimElapsedMs += deltaMs;
    const step = Math.floor(this.waterAnimElapsedMs / 480) % 4;
    if (step !== this.lastWaterStep) {
      this.lastWaterStep = step;
      for (const entry of this.waterSprites) {
        const frame = (step + entry.phaseOffset) % 4;
        entry.sprite.setTexture(`tile-water-${frame}`);
      }
    }
  }

  public updateMovableObjects(
    deltaMs: number,
    visionSystem: VisionSystem
  ): void {
    for (const crate of this.movingCrates) {
      crate.update(deltaMs, visionSystem);
    }
  }

  public serializeMapObjects(): {
    containers: SavedContainerState[];
    doors: SavedToggleableObjectState[];
    windows: SavedToggleableObjectState[];
    movableObjects: SavedMovableObjectState[];
  } {
    return {
      containers: this.storageContainers.map((c) => c.serialize()),
      doors: this.doors.map((d) => ({ id: d.id, isOpen: d.isOpen() })),
      windows: this.windows.map((w) => ({ id: w.id, isOpen: w.isOpen() })),
      movableObjects: this.movingCrates.map((m) => m.serialize()),
    };
  }

  public restoreMapObjects(saved: {
    containers: readonly SavedContainerState[];
    doors: readonly SavedToggleableObjectState[];
    windows: readonly SavedToggleableObjectState[];
    movableObjects: readonly SavedMovableObjectState[];
  }): void {
    for (const cState of saved.containers) {
      const container = this.storageContainers.find((c) => c.id === cState.id);
      container?.restore(cState);
    }
    for (const dState of saved.doors) {
      const door = this.doors.find((d) => d.id === dState.id);
      door?.setOpen(dState.isOpen);
    }
    for (const wState of saved.windows) {
      const win = this.windows.find((w) => w.id === wState.id);
      win?.setOpen(wState.isOpen);
    }
    for (const mState of saved.movableObjects) {
      const crate = this.movingCrates.find((m) => m.id === mState.id);
      crate?.restore(mState, this.visionSystem);
    }
  }

  private buildTerrainGrid(): void {
    for (let y = 0; y < MAP_HEIGHT_TILES; y++) {
      const row: TileCell[] = [];
      for (let x = 0; x < MAP_WIDTH_TILES; x++) {
        const terrain = this.determineTerrain(x, y);
        const variantRoll = seededValue(x, y, 1);
        // Bias towards calmer base tile (0) to avoid noisy visual clutter
        const variant =
          variantRoll < 0.55 ? 0 : Math.floor(((variantRoll - 0.55) / 0.45) * 3) + 1;

        row.push({
          x,
          y,
          terrain,
          variant: Math.min(variant, 3),
          blocksMovement: terrain === 'water',
          blocksSight: false,
        });
      }
      this.grid.push(row);
    }
  }

  private determineTerrain(x: number, y: number): TileTerrain {
    const waveOffset = Math.sin(x * 0.22) * 1.8 + Math.cos(y * 0.19) * 1.4;

    const southWaterStart = 42 + Math.sin(x * 0.18) * 2.2;
    const eastWaterStart = 43 + Math.cos(y * 0.16) * 2.0;

    if (y >= southWaterStart || x >= eastWaterStart) {
      return 'water';
    }

    const pondDx = (x - 12.5) / 4.2;
    const pondDy = (y - 31.5) / 3.1;
    if (pondDx * pondDx + pondDy * pondDy + waveOffset * 0.08 <= 1.0) {
      return 'water';
    }

    if (y >= southWaterStart - 3.6 || x >= eastWaterStart - 3.4) {
      return 'sand';
    }

    if (pondDx * pondDx + pondDy * pondDy + waveOffset * 0.08 <= 1.42) {
      return 'sand';
    }

    if (x <= 3 + Math.sin(y * 0.25) * 1.1 && y >= 8 && y <= 24) {
      return 'sand';
    }

    return 'grass';
  }

  private renderTerrainTiles(): void {
    const groundLayer = this.scene.add.layer();
    groundLayer.setDepth(DEPTH_LAYERS.GROUND);

    for (let y = 0; y < MAP_HEIGHT_TILES; y++) {
      for (let x = 0; x < MAP_WIDTH_TILES; x++) {
        const cell = this.grid[y][x];
        const worldX = x * TILE_SIZE;
        const worldY = y * TILE_SIZE;

        if (cell.terrain === 'water') {
          const phaseOffset = (x + y) % 4;
          const tileSprite = this.scene.add.image(
            worldX,
            worldY,
            `tile-water-${phaseOffset}`
          );
          tileSprite.setOrigin(0, 0);
          groundLayer.add(tileSprite);
          this.waterSprites.push({ sprite: tileSprite, phaseOffset });
        } else {
          const key = `tile-${cell.terrain}-${cell.variant}`;
          const tileSprite = this.scene.add.image(worldX, worldY, key);
          tileSprite.setOrigin(0, 0);
          groundLayer.add(tileSprite);
        }

        if (cell.blocksMovement) {
          this.addStaticWaterCollider(worldX, worldY);
        }
      }
    }
  }

  private renderTransitionBorders(): void {
    const detailLayer = this.scene.add.layer();
    detailLayer.setDepth(DEPTH_LAYERS.GROUND_DETAIL);

    const terrainAt = (x: number, y: number): TileTerrain | null => {
      if (x < 0 || y < 0 || x >= MAP_WIDTH_TILES || y >= MAP_HEIGHT_TILES) {
        return null;
      }
      return this.grid[y][x].terrain;
    };

    for (let y = 0; y < MAP_HEIGHT_TILES; y++) {
      for (let x = 0; x < MAP_WIDTH_TILES; x++) {
        const current = this.grid[y][x].terrain;
        const worldX = x * TILE_SIZE;
        const worldY = y * TILE_SIZE;

        if (current === 'sand') {
          if (terrainAt(x, y - 1) === 'grass') {
            detailLayer.add(
              this.scene.add.image(worldX, worldY, 'edge-grass-n').setOrigin(0, 0)
            );
          }
          if (terrainAt(x, y + 1) === 'grass') {
            detailLayer.add(
              this.scene.add.image(worldX, worldY, 'edge-grass-s').setOrigin(0, 0)
            );
          }
          if (terrainAt(x - 1, y) === 'grass') {
            detailLayer.add(
              this.scene.add.image(worldX, worldY, 'edge-grass-w').setOrigin(0, 0)
            );
          }
          if (terrainAt(x + 1, y) === 'grass') {
            detailLayer.add(
              this.scene.add.image(worldX, worldY, 'edge-grass-e').setOrigin(0, 0)
            );
          }
        } else if (current === 'water') {
          const n = terrainAt(x, y - 1);
          const s = terrainAt(x, y + 1);
          const w = terrainAt(x - 1, y);
          const e = terrainAt(x + 1, y);

          if (n && n !== 'water') {
            detailLayer.add(
              this.scene.add.image(worldX, worldY, 'edge-shore-n').setOrigin(0, 0)
            );
          }
          if (s && s !== 'water') {
            detailLayer.add(
              this.scene.add.image(worldX, worldY, 'edge-shore-s').setOrigin(0, 0)
            );
          }
          if (w && w !== 'water') {
            detailLayer.add(
              this.scene.add.image(worldX, worldY, 'edge-shore-w').setOrigin(0, 0)
            );
          }
          if (e && e !== 'water') {
            detailLayer.add(
              this.scene.add.image(worldX, worldY, 'edge-shore-e').setOrigin(0, 0)
            );
          }
        }
      }
    }
  }

  private addStaticWaterCollider(worldX: number, worldY: number): void {
    const zone = this.scene.add.zone(
      worldX + TILE_SIZE / 2,
      worldY + TILE_SIZE / 2,
      TILE_SIZE,
      TILE_SIZE
    );
    this.scene.physics.add.existing(zone, true);
    this.movementColliders.add(zone);
  }

  private placeNaturalObjects(): void {
    const occupied = new Set<string>();
    const markOccupied = (tx: number, ty: number) => occupied.add(`${tx},${ty}`);

    // Reserve a clear grassy meadow around the 11x7 cabin, front porch, and test fence
    for (let y = 12; y <= 28; y++) {
      for (let x = 17; x <= 31; x++) {
        markOccupied(x, y);
      }
    }

    const canPlaceAt = (tx: number, ty: number, radius = 1): boolean => {
      if (
        tx < 2 ||
        ty < 2 ||
        tx >= MAP_WIDTH_TILES - 2 ||
        ty >= MAP_HEIGHT_TILES - 2
      ) {
        return false;
      }
      if (this.grid[ty][tx].terrain !== 'grass') {
        return false;
      }
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (occupied.has(`${nx},${ny}`)) {
            return false;
          }
          if (
            ny >= 0 &&
            ny < MAP_HEIGHT_TILES &&
            nx >= 0 &&
            nx < MAP_WIDTH_TILES &&
            this.grid[ny][nx].terrain === 'water'
          ) {
            return false;
          }
        }
      }
      return true;
    };

    let treeCounter = 0;
    let rockCounter = 0;

    for (let ty = 3; ty < MAP_HEIGHT_TILES - 3; ty += 2) {
      for (let tx = 3; tx < MAP_WIDTH_TILES - 3; tx += 2) {
        const roll = seededValue(tx, ty, 7);
        const jitterX = Math.floor(seededValue(tx, ty, 11) * 2);
        const jitterY = Math.floor(seededValue(tx, ty, 13) * 2);
        const pxTile = tx + jitterX;
        const pyTile = ty + jitterY;

        const isWoodland =
          pyTile < 16 || pxTile < 14 || (pxTile > 32 && pyTile < 34);
        const threshold = isWoodland ? 0.34 : 0.14;

        if (roll < threshold && canPlaceAt(pxTile, pyTile, 1)) {
          treeCounter += 1;
          const variant = Math.floor(seededValue(pxTile, pyTile, 17) * 3) % 3;
          this.spawnTree(pxTile, pyTile, `tree-${treeCounter}`, variant);
          markOccupied(pxTile, pyTile);
          markOccupied(pxTile + 1, pyTile);
          markOccupied(pxTile - 1, pyTile);
          markOccupied(pxTile, pyTile + 1);
          markOccupied(pxTile, pyTile - 1);
        }
      }
    }

    // Landmark trees showcasing all 3 variations cleanly outside cabin eaves
    const landmarkTrees: Array<{ tx: number; ty: number; variant: number }> = [
      { tx: 16, ty: 18, variant: 0 },
      { tx: 32, ty: 18, variant: 1 },
      { tx: 19, ty: 29, variant: 2 },
      { tx: 29, ty: 29, variant: 0 },
    ];
    for (const t of landmarkTrees) {
      if (this.grid[t.ty]?.[t.tx]?.terrain === 'grass') {
        treeCounter += 1;
        this.spawnTree(t.tx, t.ty, `tree-${treeCounter}`, t.variant);
        markOccupied(t.tx, t.ty);
      }
    }

    // Place 3 rock variations across grass & sandy shorelines
    for (let ty = 2; ty < MAP_HEIGHT_TILES - 2; ty += 2) {
      for (let tx = 2; tx < MAP_WIDTH_TILES - 2; tx += 2) {
        const cell = this.grid[ty][tx];
        if (cell.terrain === 'water' || occupied.has(`${tx},${ty}`)) {
          continue;
        }
        const roll = seededValue(tx, ty, 23);
        const chance = cell.terrain === 'sand' ? 0.12 : 0.08;
        if (roll < chance) {
          rockCounter += 1;
          const variant = Math.floor(seededValue(tx, ty, 29) * 3) % 3;
          this.spawnRock(tx, ty, `rock-${rockCounter}`, variant);
          markOccupied(tx, ty);
        }
      }
    }

    // Landmark rocks: rock at (27, 25) is offset +12px south so its collider sits flush
    // against fence tile (27, 26) and genuinely blocks north-side fence landings.
    const landmarkRocks: Array<{
      tx: number;
      ty: number;
      variant: number;
      baseYOffsetPx?: number;
    }> = [
      { tx: 17, ty: 24, variant: 0 },
      { tx: 31, ty: 23, variant: 1 },
      { tx: 27, ty: 25, variant: 2, baseYOffsetPx: 12 },
    ];
    for (const r of landmarkRocks) {
      rockCounter += 1;
      this.spawnRock(
        r.tx,
        r.ty,
        `rock-${rockCounter}`,
        r.variant,
        r.baseYOffsetPx ?? 0
      );
    }
  }

  private placeExteriorItems(): void {
    const exteriorSpawns: Array<{
      fixedId: string;
      itemId:
        | 'branch'
        | 'small_stone'
        | 'coconut'
        | 'empty_bottle'
        | 'canned_food';
      tx: number;
      ty: number;
      qty?: number;
    }> = [
      { fixedId: 'init-ext-1-branch', itemId: 'branch', tx: 20, ty: 23, qty: 2 },
      { fixedId: 'init-ext-2-small_stone', itemId: 'small_stone', tx: 18, ty: 24, qty: 2 },
      { fixedId: 'init-ext-3-coconut', itemId: 'coconut', tx: 23, ty: 27, qty: 1 },
      { fixedId: 'init-ext-4-empty_bottle', itemId: 'empty_bottle', tx: 23, ty: 23, qty: 1 },
      { fixedId: 'init-ext-5-canned_food', itemId: 'canned_food', tx: 22, ty: 25, qty: 1 },
      { fixedId: 'init-ext-6-branch', itemId: 'branch', tx: 17, ty: 19, qty: 1 },
      { fixedId: 'init-ext-7-small_stone', itemId: 'small_stone', tx: 30, ty: 23, qty: 2 },
      { fixedId: 'init-ext-8-coconut', itemId: 'coconut', tx: 29, ty: 28, qty: 1 },
      { fixedId: 'init-ext-9-coconut', itemId: 'coconut', tx: 16, ty: 29, qty: 1 },
      { fixedId: 'init-ext-10-empty_bottle', itemId: 'empty_bottle', tx: 16, ty: 31, qty: 1 },
    ];

    for (const entry of exteriorSpawns) {
      const wx = entry.tx * TILE_SIZE + TILE_SIZE / 2;
      const wy = entry.ty * TILE_SIZE + 24;
      this.worldItemManager.spawnInitialItem(
        entry.fixedId,
        entry.itemId,
        wx,
        wy,
        entry.qty ?? 1
      );
    }
  }

  private spawnTree(
    tileX: number,
    tileY: number,
    id: string,
    variant: number
  ): void {
    const baseX = tileX * TILE_SIZE + TILE_SIZE / 2;
    const baseY = (tileY + 1) * TILE_SIZE;

    const trunk = this.scene.add.image(baseX, baseY, `tree-trunk-${variant}`);
    trunk.setOrigin(0.5, 1);
    trunk.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY));

    const trunkCollider = this.scene.add.zone(baseX, baseY - 8, 16, 12);
    this.scene.physics.add.existing(trunkCollider, true);
    this.movementColliders.add(trunkCollider);

    const canopyDetectionRect = new Phaser.Geom.Rectangle(
      baseX - 30,
      baseY - 66,
      60,
      60
    );
    this.coverSystem.createSpriteCover({
      id,
      kind: 'canopy',
      x: baseX,
      y: baseY - 24,
      textureKey: `tree-canopy-${variant}`,
      originX: 0.5,
      originY: 0.7,
      detectionMode: 'visual',
      detectionRects: [canopyDetectionRect],
      insideAlpha: 0.35,
      outsideAlpha: 1,
      transitionDurationMs: 200,
    });

    const descriptor: WorldObjectDescriptor = {
      id,
      kind: 'tree',
      tileX,
      tileY,
      worldX: baseX,
      worldY: baseY - 8,
      blocksMovement: true,
      blocksSight: false,
    };
    this.objectDescriptors.push(descriptor);
    this.visionSystem.registerFromObject(descriptor, 16, 12);
  }

  private spawnRock(
    tileX: number,
    tileY: number,
    id: string,
    variant: number,
    baseYOffsetPx = 0
  ): void {
    const baseX = tileX * TILE_SIZE + TILE_SIZE / 2;
    const baseY = (tileY + 1) * TILE_SIZE + baseYOffsetPx;
    const textureKey = `rock-${variant}`;

    const rock = this.scene.add.image(baseX, baseY, textureKey);
    rock.setOrigin(0.5, 1);
    rock.setDepth(DEPTH_LAYERS.ENTITIES_BASE + Math.round(baseY));

    const colliderWidth = variant === 2 ? 32 : variant === 1 ? 26 : 20;
    const colliderHeight = variant === 2 ? 16 : variant === 1 ? 14 : 12;
    const rockCollider = this.scene.add.zone(
      baseX,
      baseY - colliderHeight / 2 - 4,
      colliderWidth,
      colliderHeight
    );
    this.scene.physics.add.existing(rockCollider, true);
    this.movementColliders.add(rockCollider);

    const descriptor: WorldObjectDescriptor = {
      id,
      kind: 'rock',
      tileX,
      tileY,
      worldX: baseX,
      worldY: baseY - colliderHeight / 2 - 4,
      blocksMovement: true,
      blocksSight: false,
    };
    this.objectDescriptors.push(descriptor);
    this.visionSystem.registerFromObject(
      descriptor,
      colliderWidth,
      colliderHeight
    );
  }
}
