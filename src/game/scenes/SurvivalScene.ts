import Phaser from 'phaser';
import {
  applyNearestFilterToLoadedPngs,
  preloadOptionalPngAssets,
} from '../assets/PngAssetManifest';
import { WORLD_HEIGHT, WORLD_WIDTH } from '../constants';
import { Character } from '../character/Character';
import { KeyboardInputController } from '../controls/InputController';
import { CoverSystem } from '../cover/CoverSystem';
import { InteractionSystem } from '../interaction/InteractionSystem';
import { InventorySnapshot } from '../inventory/Inventory';
import { StorageContainer } from '../inventory/StorageContainer';
import { getItemDefinition, ItemId } from '../items/ItemData';
import { WorldItemManager } from '../items/WorldItem';
import { RoomSystem } from '../map/RoomSystem';
import { TestIslandMap } from '../map/TestIslandMap';
import { NEEDS_CONFIG } from '../needs/NeedsConfig';
import {
  SurvivalNeedsSnapshot,
  SurvivalStatKey,
} from '../needs/SurvivalNeeds';
import { SaveStorage } from '../save/SaveStorage';
import {
  ManualSaveSlotId,
  SAVE_FORMAT_VERSION,
  SaveFileData,
  SaveSlotId,
  SaveSlotSummary,
} from '../save/SaveTypes';
import { validateSaveFile } from '../save/SaveValidator';
import { DayNightSystem } from '../time/DayNightSystem';
import { GameClock, GameClockSnapshot } from '../time/GameClock';
import { TIME_CONFIG } from '../time/TimeConfig';
import { generateProceduralTextures } from '../textures/ProceduralTextures';
import { VisionSystem } from '../vision/VisionSystem';

export interface OpenContainerSnapshot {
  id: string;
  name: string;
  inventory: InventorySnapshot;
}

export interface SavePanelFeedback {
  kind: 'success' | 'error';
  message: string;
}

export interface GameUiState {
  inventoryOpen: boolean;
  debugPanelOpen: boolean;
  savePanelOpen: boolean;
  debugTimeScale: number;
  isSleeping: boolean;
  isVaulting: boolean;
  clock: GameClockSnapshot;
  needs: SurvivalNeedsSnapshot;
  playerInventory: InventorySnapshot;
  openContainer: OpenContainerSnapshot | null;
  notice: string | null;
  saveSlots: SaveSlotSummary[];
  savePanelBusy: boolean;
  savePanelFeedback: SavePanelFeedback | null;
}

export interface GameUiActions {
  toggleInventory: () => void;
  closeContainer: () => void;
  useItem: (slotIndex: number) => void;
  dropItem: (slotIndex: number, mode: 'one' | 'all') => void;
  transferToContainer: (slotIndex: number, mode: 'one' | 'all') => void;
  transferFromContainer: (slotIndex: number, mode: 'one' | 'all') => void;
  wakeUp: () => void;
  restartGame: () => void;
  toggleDebugPanel: () => void;
  setDebugStat: (stat: SurvivalStatKey, value: number) => void;
  setDebugTimeScale: (scale: number) => void;
  setDebugTimeOfDay: (hour: number, minute?: number) => void;
  debugAddItem: (itemId: ItemId, quantity?: number) => void;
  toggleSavePanel: () => void;
  refreshSaveSlots: () => void;
  saveToSlot: (slotId: ManualSaveSlotId) => void;
  loadFromSlot: (slotId: SaveSlotId) => void;
  deleteSlot: (slotId: SaveSlotId) => void;
  exportSlotJson: (slotId: SaveSlotId) => void;
  importSaveJson: (rawJson: string) => void;
  startNewGame: () => void;
}

interface SurvivalSceneInitData {
  saveData?: SaveFileData;
  postLoadNotice?: string;
}

const DEFAULT_SAVE_SLOTS: SaveSlotSummary[] = [
  { slotId: 'slot-1', label: 'Espaço 1', isAutosave: false, occupied: false },
  { slotId: 'slot-2', label: 'Espaço 2', isAutosave: false, occupied: false },
  { slotId: 'slot-3', label: 'Espaço 3', isAutosave: false, occupied: false },
  {
    slotId: 'autosave',
    label: 'Salvamento automático (ao acordar)',
    isAutosave: true,
    occupied: false,
  },
];

export class SurvivalScene extends Phaser.Scene {
  private player?: Character;
  private inputController?: KeyboardInputController;
  private islandMap?: TestIslandMap;
  private coverSystem?: CoverSystem;
  private roomSystem?: RoomSystem;
  private visionSystem?: VisionSystem;
  private interactionSystem?: InteractionSystem;
  private worldItemManager?: WorldItemManager;
  private gameClock = new GameClock();
  private dayNightSystem?: DayNightSystem;
  private readonly saveStorage = new SaveStorage();

  private debugToggleKey?: Phaser.Input.Keyboard.Key;
  private resizeHandler?: (gameSize: Phaser.Structs.Size) => void;

  private inventoryOpen = false;
  private debugPanelOpen = false;
  private savePanelOpen = false;
  private debugTimeScale = 1;
  private previousSleepingState = false;
  private openContainer: StorageContainer | null = null;
  private uiNotice: string | null = null;
  private uiNoticeTimerMs = 0;
  private saveSlots: SaveSlotSummary[] = [...DEFAULT_SAVE_SLOTS];
  private savePanelBusy = false;
  private savePanelFeedback: SavePanelFeedback | null = null;
  private lastUiSignature = '';
  private queuedPngKeys: string[] = [];
  private onUiStateChange?: (state: GameUiState) => void;

  constructor(onUiStateChange?: (state: GameUiState) => void) {
    super({ key: 'SurvivalScene' });
    this.onUiStateChange = onUiStateChange;
  }

  public setUiStateListener(listener: (state: GameUiState) => void): void {
    this.onUiStateChange = listener;
    this.emitUiState();
  }

  public getUiActions(): GameUiActions {
    return {
      toggleInventory: () => {
        if (this.savePanelOpen) {
          return;
        }
        this.inventoryOpen = !this.inventoryOpen;
        this.emitUiState();
      },
      closeContainer: () => {
        if (this.openContainer) {
          this.openContainer = null;
          this.emitUiState();
        }
      },
      useItem: (slotIndex) => this.handleUseItem(slotIndex),
      dropItem: (slotIndex, mode) => this.handleDropItem(slotIndex, mode),
      transferToContainer: (slotIndex, mode) =>
        this.handleTransferToContainer(slotIndex, mode),
      transferFromContainer: (slotIndex, mode) =>
        this.handleTransferFromContainer(slotIndex, mode),
      wakeUp: () => {
        if (this.savePanelOpen || !this.player?.isSleeping()) {
          return;
        }
        this.player.wakeUp();
        this.handleSleepEndedIfNeeded();
        this.emitUiState();
      },
      restartGame: () => this.performNewGameRestart(),
      toggleDebugPanel: () => {
        this.debugPanelOpen = !this.debugPanelOpen;
        this.emitUiState();
      },
      setDebugStat: (stat, value) => {
        if (!this.player) {
          return;
        }
        this.player.needs.setStat(stat, value);
        this.emitUiState();
      },
      setDebugTimeScale: (scale) => {
        this.debugTimeScale = Phaser.Math.Clamp(scale, 1, 50);
        this.emitUiState();
      },
      setDebugTimeOfDay: (hour, minute = 0) => {
        this.gameClock.setTimeOfDay(hour, minute);
        this.dayNightSystem?.update(this.gameClock.getHourFloat());
        this.syncWorldVisuals(0);
        this.emitUiState();
      },
      debugAddItem: (itemId, quantity = 1) => {
        if (!this.player) {
          return;
        }
        const added = this.player.inventory.addItem(itemId, quantity);
        if (added === 0) {
          this.setUiNotice('Peso máximo atingido!');
        } else {
          this.emitUiState();
        }
      },
      toggleSavePanel: () => this.setSavePanelOpen(!this.savePanelOpen),
      refreshSaveSlots: () => {
        void this.refreshSaveSlotsAsync();
      },
      saveToSlot: (slotId) => {
        void this.handleManualSave(slotId);
      },
      loadFromSlot: (slotId) => {
        void this.handleLoadFromSlot(slotId);
      },
      deleteSlot: (slotId) => {
        void this.handleDeleteSlot(slotId);
      },
      exportSlotJson: (slotId) => {
        void this.handleExportSlotJson(slotId);
      },
      importSaveJson: (rawJson) => {
        this.handleImportSaveJson(rawJson);
      },
      startNewGame: () => this.performNewGameRestart(),
    };
  }

  public preload(): void {
    this.queuedPngKeys = preloadOptionalPngAssets(this);
  }

  public create(data?: SurvivalSceneInitData): void {
    applyNearestFilterToLoadedPngs(this, this.queuedPngKeys);
    generateProceduralTextures(this);

    this.physics.world.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    if (this.physics.world.isPaused) {
      this.physics.world.resume();
    }

    this.gameClock = new GameClock();
    this.dayNightSystem = new DayNightSystem(this);
    this.coverSystem = new CoverSystem(this);
    this.roomSystem = new RoomSystem(this);
    this.visionSystem = new VisionSystem(this, {
      coneAngleDeg: 120,
      coneRangePx: 384,
      perceptionRadiusPx: 56,
    });
    this.interactionSystem = new InteractionSystem(this, this.visionSystem);

    this.worldItemManager = new WorldItemManager(
      this,
      this.visionSystem,
      this.interactionSystem,
      this.roomSystem,
      {
        isRectBlockedByObstacles: (rect) =>
          this.islandMap?.isRectBlockedByObstacles(rect) ?? false,
      }
    );

    this.islandMap = new TestIslandMap(
      this,
      this.coverSystem,
      this.roomSystem,
      this.visionSystem,
      this.interactionSystem,
      this.worldItemManager,
      {
        onToggleContainer: (container) => this.handleToggleContainer(container),
        isContainerOpen: (container) => this.openContainer === container,
        onToggleSleep: () => this.handleToggleSleep(),
        isSleeping: () => this.player?.isSleeping() ?? false,
        hasEmptyBottle: () =>
          (this.player?.inventory.countItem('empty_bottle') ?? 0) > 0,
        onFillWaterBottle: () => this.handleFillWaterBottle(),
      }
    );

    this.inputController = new KeyboardInputController(this);
    this.player = new Character(this, {
      id: 'player',
      x: this.islandMap.spawnPoint.x,
      y: this.islandMap.spawnPoint.y,
      controller: this.inputController,
      maxInventoryWeight: 4.0,
    });

    this.player.setOnCriticalWake(() => {
      this.setUiNotice('Acordou: fome ou sede crítica!');
    });

    this.worldItemManager.bindInventoryProvider(
      () => this.player?.inventory ?? null,
      (notice) => {
        if (notice) {
          this.setUiNotice(notice);
        } else {
          this.emitUiState();
        }
      }
    );

    this.islandMap.setOccupantFootRectProvider(
      () => this.player?.getDetectionRect() ?? null
    );

    this.physics.add.collider(
      this.player.sprite,
      this.islandMap.movementColliders,
      undefined,
      (_playerObj, colliderObj) =>
        !this.player?.shouldIgnoreCollider(colliderObj)
    );

    if (this.input.keyboard) {
      this.debugToggleKey = this.input.keyboard.addKey(
        Phaser.Input.Keyboard.KeyCodes.V
      );
    }

    const camera = this.cameras.main;
    camera.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    camera.setRoundPixels(true);
    camera.startFollow(this.player.sprite, true, 0.25, 0.25);

    this.applyIntegerZoom(this.scale.width, this.scale.height);
    this.resizeHandler = (gameSize: Phaser.Structs.Size) => {
      this.applyIntegerZoom(gameSize.width, gameSize.height);
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, this.resizeHandler);

    this.previousSleepingState = false;

    if (data?.saveData) {
      this.applySaveData(data.saveData);
    }

    if (data?.postLoadNotice) {
      this.uiNotice = data.postLoadNotice;
      this.uiNoticeTimerMs = 2500;
    }

    this.dayNightSystem.update(this.gameClock.getHourFloat());
    this.syncWorldVisuals(0);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.resizeHandler) {
        this.scale.off(Phaser.Scale.Events.RESIZE, this.resizeHandler);
      }
      this.player?.destroy();
      this.inputController?.destroy();
      this.worldItemManager?.destroy();
      this.interactionSystem?.destroy();
      this.coverSystem?.destroy();
      this.roomSystem?.destroy();
      this.dayNightSystem?.destroy();
      this.visionSystem?.clear();
    });

    void this.refreshSaveSlotsAsync();
    this.emitUiState();
  }

  public update(_time: number, delta: number): void {
    const clampedDelta = Math.min(delta, 50);

    if (this.uiNoticeTimerMs > 0) {
      this.uiNoticeTimerMs = Math.max(0, this.uiNoticeTimerMs - clampedDelta);
      if (this.uiNoticeTimerMs === 0) {
        this.uiNotice = null;
        this.emitUiState();
      }
    }

    if (this.inputController?.consumeSavePanelTogglePress()) {
      this.setSavePanelOpen(!this.savePanelOpen);
      return;
    }

    if (this.savePanelOpen) {
      // Discard buffered single-press inputs while paused so they don't fire on resume
      this.inputController?.consumeInteractPress();
      this.inputController?.consumeVaultPress();
      this.inputController?.consumeInventoryTogglePress();
      this.inputController?.consumeDebugTogglePress();
      return;
    }

    if (
      this.debugToggleKey &&
      Phaser.Input.Keyboard.JustDown(this.debugToggleKey)
    ) {
      this.visionSystem?.toggleDebug();
    }

    if (this.inputController?.consumeDebugTogglePress()) {
      this.debugPanelOpen = !this.debugPanelOpen;
      this.emitUiState();
    }

    if (this.inputController?.consumeInventoryTogglePress()) {
      this.inventoryOpen = !this.inventoryOpen;
      this.emitUiState();
    }

    const interactPressed = this.inputController?.consumeInteractPress() ?? false;
    const vaultPressed = this.inputController?.consumeVaultPress() ?? false;

    const wasSleeping = this.player?.isSleeping() ?? false;
    const effectiveTimeScale =
      this.debugTimeScale * (wasSleeping ? NEEDS_CONFIG.sleepTimeScale : 1);
    const clockDelta = this.gameClock.advance(clampedDelta, effectiveTimeScale);

    this.dayNightSystem?.update(this.gameClock.getHourFloat());
    this.islandMap?.update(clockDelta.realScaledMs);
    this.player?.update(clampedDelta, this.cameras.main, clockDelta);

    if (
      this.player &&
      this.roomSystem &&
      this.coverSystem &&
      this.visionSystem &&
      this.interactionSystem &&
      this.islandMap
    ) {
      const isDead = this.player.isDead();
      const isSleepingNow = this.player.isSleeping();

      if (isDead && this.openContainer) {
        this.openContainer = null;
      }

      if (isSleepingNow && (interactPressed || vaultPressed)) {
        this.player.wakeUp();
      }

      this.handleSleepEndedIfNeeded();

      const footRect = this.player.getDetectionRect();
      const eye = this.player.getVisionOrigin();
      const isVaulting = this.player.isVaulting();
      const stillSleeping = this.player.isSleeping();

      if (
        this.openContainer &&
        (!this.openContainer.isWithinOpenRange(eye.x, eye.y) ||
          !this.visionSystem.hasLineOfSight(
            eye.x,
            eye.y,
            this.openContainer.centerX,
            this.openContainer.centerY
          ))
      ) {
        this.openContainer = null;
        this.emitUiState();
      }

      const interactionContext = {
        eyeX: eye.x,
        eyeY: eye.y,
        aimAngle: this.player.getAimAngle(),
        footRect,
        isVaulting: isVaulting || stillSleeping || isDead,
      };

      this.interactionSystem.update(
        clampedDelta,
        interactionContext,
        this.cameras.main.zoom
      );

      if (!isVaulting && !stillSleeping && !isDead) {
        if (interactPressed) {
          this.interactionSystem.tryInteract(interactionContext);
        } else if (vaultPressed) {
          const vaultCheck =
            this.interactionSystem.getSelectedVaultCheck(interactionContext);
          if (vaultCheck?.solution) {
            if (!this.player.needs.canVault()) {
              this.interactionSystem.showTransientFeedback('Energia baixa!');
              this.setUiNotice('Energia baixa para pular!');
            } else {
              this.player.startVault(vaultCheck.solution);
            }
          }
        }
      }

      this.syncWorldVisuals(clampedDelta);
      this.islandMap.updateMovableObjects(
        clockDelta.realScaledMs,
        this.visionSystem
      );
      this.worldItemManager?.updateVisibility();

      this.previousSleepingState = this.player.isSleeping();
      this.emitUiStateIfChanged();
    }
  }

  private syncWorldVisuals(deltaMs: number): void {
    if (
      !this.player ||
      !this.roomSystem ||
      !this.coverSystem ||
      !this.visionSystem ||
      !this.islandMap
    ) {
      return;
    }

    const updatedFootRect = this.player.getDetectionRect();
    const updatedVisualRect = this.player.getVisualRect();
    const updatedEye = this.player.getVisionOrigin();

    const isInsideBuilding =
      this.roomSystem.updateActiveRooms(updatedFootRect);

    const dayNightVisionMult =
      this.dayNightSystem?.getVisionRangeMultiplier() ?? 1;
    const sleepVisionMult = this.player.needs.getVisionRangeMultiplier();
    const combinedVisionMult = Math.max(
      TIME_CONFIG.minCombinedVisionRangeMultiplier,
      dayNightVisionMult * sleepVisionMult
    );
    const outsideFovAlpha = this.dayNightSystem?.getOutsideFovAlpha() ?? 0.64;

    this.visionSystem.update(
      updatedEye.x,
      updatedEye.y,
      this.player.getAimAngle(),
      isInsideBuilding,
      combinedVisionMult,
      outsideFovAlpha
    );

    this.roomSystem.renderVeils(
      deltaMs,
      this.visionSystem.getConePolygon(),
      this.visionSystem.getCirclePolygon()
    );

    this.coverSystem.update(deltaMs, {
      footRect: updatedFootRect,
      visualRect: updatedVisualRect,
      isInsideBuilding,
    });

    this.player.updateRoofSilhouette(
      this.islandMap.roofBoundsList,
      isInsideBuilding
    );
  }

  private setSavePanelOpen(open: boolean): void {
    this.savePanelOpen = open;
    this.savePanelFeedback = null;
    this.inputController?.resetKeys();

    if (open) {
      this.physics.world.pause();
      void this.refreshSaveSlotsAsync();
    } else if (this.physics.world.isPaused) {
      this.physics.world.resume();
    }

    this.emitUiState();
  }

  private handleSleepEndedIfNeeded(): void {
    if (!this.player) {
      return;
    }
    const sleepingNow = this.player.isSleeping();
    if (this.previousSleepingState && !sleepingNow) {
      this.previousSleepingState = false;
      if (!this.player.isDead() && !this.player.isVaulting()) {
        void this.triggerWakeAutosave();
      }
    }
  }

  private async triggerWakeAutosave(): Promise<void> {
    const saveData = this.buildSaveFileData();
    if (!saveData) {
      return;
    }

    const result = await this.saveStorage.saveToSlot('autosave', saveData);
    if (!result.ok) {
      this.setUiNotice(
        `Falha no salvamento automático: ${result.error}`,
        3500
      );
      return;
    }

    await this.refreshSaveSlotsAsync();
    this.setUiNotice('Salvamento automático ao acordar concluído.', 2000);
  }

  private async refreshSaveSlotsAsync(): Promise<void> {
    const result = await this.saveStorage.listSlots();
    if (result.ok) {
      this.saveSlots = result.value;
    } else {
      this.savePanelFeedback = {
        kind: 'error',
        message: `Erro ao acessar salvamentos: ${result.error}`,
      };
    }
    this.emitUiState();
  }

  private buildSaveFileData(): SaveFileData | null {
    if (
      !this.player ||
      !this.islandMap ||
      !this.worldItemManager ||
      this.player.isDead() ||
      this.player.isVaulting()
    ) {
      return null;
    }

    const worldState = this.worldItemManager.serialize();
    const mapState = this.islandMap.serializeMapObjects();

    return {
      version: SAVE_FORMAT_VERSION,
      savedAt: new Date().toISOString(),
      clock: this.gameClock.serialize(),
      characters: [this.player.serialize()],
      worldItems: worldState.worldItems,
      collectedFixedItemIds: worldState.collectedFixedItemIds,
      nextDroppedItemSeq: worldState.nextDroppedItemSeq,
      containers: mapState.containers,
      doors: mapState.doors,
      windows: mapState.windows,
      movableObjects: mapState.movableObjects,
    };
  }

  private async handleManualSave(slotId: ManualSaveSlotId): Promise<void> {
    if (!this.player) {
      return;
    }
    if (this.player.isDead()) {
      this.savePanelFeedback = {
        kind: 'error',
        message: 'Não é possível salvar após a morte.',
      };
      this.setUiNotice('Não é possível salvar após a morte.');
      return;
    }
    if (this.player.isVaulting()) {
      this.savePanelFeedback = {
        kind: 'error',
        message: 'Não é possível salvar no meio de um salto.',
      };
      this.setUiNotice('Não é possível salvar no meio de um salto.');
      return;
    }

    const saveData = this.buildSaveFileData();
    if (!saveData) {
      this.savePanelFeedback = {
        kind: 'error',
        message: 'Não foi possível preparar os dados para salvamento.',
      };
      this.emitUiState();
      return;
    }

    this.savePanelBusy = true;
    this.emitUiState();

    const result = await this.saveStorage.saveToSlot(slotId, saveData);
    this.savePanelBusy = false;

    if (!result.ok) {
      this.savePanelFeedback = {
        kind: 'error',
        message: `Falha ao salvar: ${result.error}`,
      };
      this.setUiNotice(`Falha ao salvar: ${result.error}`, 3500);
      return;
    }

    await this.refreshSaveSlotsAsync();
    this.savePanelFeedback = {
      kind: 'success',
      message: `${result.value.label} salvo com sucesso.`,
    };
    this.emitUiState();
  }

  private async handleLoadFromSlot(slotId: SaveSlotId): Promise<void> {
    this.savePanelBusy = true;
    this.emitUiState();

    const result = await this.saveStorage.loadFromSlot(slotId);
    this.savePanelBusy = false;

    if (!result.ok) {
      this.savePanelFeedback = {
        kind: 'error',
        message: `Falha ao carregar: ${result.error}`,
      };
      this.setUiNotice(`Falha ao carregar: ${result.error}`, 3500);
      return;
    }

    this.restartWithSaveData(result.value, 'Jogo carregado.');
  }

  private async handleDeleteSlot(slotId: SaveSlotId): Promise<void> {
    this.savePanelBusy = true;
    this.emitUiState();

    const result = await this.saveStorage.deleteSlot(slotId);
    this.savePanelBusy = false;

    if (!result.ok) {
      this.savePanelFeedback = {
        kind: 'error',
        message: `Falha ao apagar: ${result.error}`,
      };
      this.emitUiState();
      return;
    }

    await this.refreshSaveSlotsAsync();
    this.savePanelFeedback = {
      kind: 'success',
      message: 'Salvamento apagado.',
    };
    this.emitUiState();
  }

  private async handleExportSlotJson(slotId: SaveSlotId): Promise<void> {
    const result = await this.saveStorage.loadFromSlot(slotId);
    if (!result.ok) {
      this.savePanelFeedback = {
        kind: 'error',
        message: `Falha ao exportar: ${result.error}`,
      };
      this.emitUiState();
      return;
    }

    try {
      const jsonText = JSON.stringify(result.value, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `ilha-sobrevivencia-${slotId}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      this.savePanelFeedback = {
        kind: 'success',
        message: `Arquivo JSON de ${slotId === 'autosave' ? 'salvamento automático' : slotId} exportado.`,
      };
    } catch {
      this.savePanelFeedback = {
        kind: 'error',
        message: 'Não foi possível gerar o download do arquivo JSON.',
      };
    }
    this.emitUiState();
  }

  private handleImportSaveJson(rawJson: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      this.savePanelFeedback = {
        kind: 'error',
        message: 'Arquivo JSON inválido (erro de sintaxe).',
      };
      this.emitUiState();
      return;
    }

    const validation = validateSaveFile(parsed);
    if (!validation.ok) {
      this.savePanelFeedback = {
        kind: 'error',
        message: `Salvamento inválido: ${validation.error}`,
      };
      this.emitUiState();
      return;
    }

    const notice =
      validation.migratedFromVersion === 1
        ? 'Salvamento JSON v1 migrado para 32x32.'
        : 'Salvamento JSON importado.';
    this.restartWithSaveData(validation.data, notice);
  }

  private restartWithSaveData(
    saveData: SaveFileData,
    postLoadNotice: string
  ): void {
    this.inventoryOpen = false;
    this.debugPanelOpen = false;
    this.savePanelOpen = false;
    this.debugTimeScale = 1;
    this.openContainer = null;
    this.savePanelFeedback = null;
    this.uiNotice = null;
    this.uiNoticeTimerMs = 0;
    this.lastUiSignature = '';
    if (this.physics.world.isPaused) {
      this.physics.world.resume();
    }
    this.scene.restart({ saveData, postLoadNotice });
  }

  private performNewGameRestart(): void {
    this.inventoryOpen = false;
    this.debugPanelOpen = false;
    this.savePanelOpen = false;
    this.debugTimeScale = 1;
    this.openContainer = null;
    this.savePanelFeedback = null;
    this.uiNotice = null;
    this.uiNoticeTimerMs = 0;
    this.lastUiSignature = '';
    if (this.physics.world.isPaused) {
      this.physics.world.resume();
    }
    this.scene.restart({});
  }

  private applySaveData(saveData: SaveFileData): void {
    this.gameClock.restore(saveData.clock);

    const savedPlayer = saveData.characters.find((c) => c.id === 'player');
    if (savedPlayer && this.player) {
      this.player.restoreState(savedPlayer);
    }

    this.worldItemManager?.restoreState(
      saveData.worldItems,
      saveData.collectedFixedItemIds,
      saveData.nextDroppedItemSeq
    );

    this.islandMap?.restoreMapObjects({
      containers: saveData.containers,
      doors: saveData.doors,
      windows: saveData.windows,
      movableObjects: saveData.movableObjects,
    });
  }

  private handleToggleSleep(): boolean {
    if (!this.player || this.player.isDead()) {
      return false;
    }
    if (this.player.isSleeping()) {
      this.player.wakeUp();
      this.handleSleepEndedIfNeeded();
      this.emitUiState();
      return true;
    }
    if (this.player.needs.isCriticalForSleep()) {
      this.interactionSystem?.showTransientFeedback('Fome ou sede crítica!');
      this.setUiNotice('Fome ou sede crítica! Coma ou beba antes de dormir.');
      return false;
    }
    const started = this.player.startSleeping();
    if (started) {
      this.previousSleepingState = true;
      this.openContainer = null;
      this.emitUiState();
    }
    return started;
  }

  private handleFillWaterBottle(): boolean {
    if (!this.player || this.player.isDead()) {
      return false;
    }
    if (this.player.inventory.countItem('empty_bottle') <= 0) {
      this.interactionSystem?.showTransientFeedback(
        'Precisa de garrafa vazia!'
      );
      this.setUiNotice('Precisa de uma garrafa vazia para encher.');
      return false;
    }

    const emptyWeight = getItemDefinition('empty_bottle').weight;
    const filledWeight = getItemDefinition('water_bottle').weight;
    const extraWeight = filledWeight - emptyWeight;
    if (
      this.player.inventory.getCurrentWeight() + extraWeight >
      this.player.inventory.getMaxWeight() + 1e-6
    ) {
      this.interactionSystem?.showTransientFeedback('Peso máximo atingido!');
      this.setUiNotice('Peso máximo atingido ao tentar encher a garrafa!');
      return false;
    }

    const consumed = this.player.inventory.consumeItem('empty_bottle', 1);
    if (consumed > 0) {
      this.player.inventory.addItem('water_bottle', 1);
      this.interactionSystem?.showTransientFeedback('Garrafa cheia!');
      this.emitUiState();
      return true;
    }
    return false;
  }

  private handleUseItem(slotIndex: number): void {
    if (!this.player || this.player.isDead() || this.savePanelOpen) {
      return;
    }
    const slot = this.player.inventory.getSlot(slotIndex);
    if (!slot) {
      return;
    }

    const effectsMap = NEEDS_CONFIG.consumables;
    if (!(slot.itemId in effectsMap)) {
      return;
    }

    const itemId = slot.itemId as keyof typeof effectsMap;
    const effect = effectsMap[itemId];

    const removed = this.player.inventory.removeFromSlot(slotIndex, 1);
    if (removed <= 0) {
      return;
    }

    this.player.needs.applyDelta({
      hunger: effect.hunger,
      thirst: effect.thirst,
      energy: effect.energy,
      sleep: effect.sleep,
      health: effect.health,
    });

    if (itemId === 'water_bottle') {
      this.player.inventory.addItem('empty_bottle', 1);
    }

    this.emitUiState();
  }

  private handleToggleContainer(container: StorageContainer): void {
    if (this.player?.isDead()) {
      return;
    }
    if (this.openContainer === container) {
      this.openContainer = null;
    } else {
      this.openContainer = container;
      this.inventoryOpen = true;
    }
    this.emitUiState();
  }

  private handleDropItem(slotIndex: number, mode: 'one' | 'all'): void {
    if (
      !this.player ||
      !this.worldItemManager ||
      this.player.isVaulting() ||
      this.player.isDead() ||
      this.savePanelOpen
    ) {
      return;
    }

    const slot = this.player.inventory.getSlot(slotIndex);
    if (!slot) {
      return;
    }

    const footRect = this.player.getDetectionRect();
    const eye = this.player.getVisionOrigin();
    const dropPos = this.worldItemManager.findDropPosition(
      footRect.centerX,
      footRect.centerY,
      eye.x,
      eye.y,
      this.player.getAimAngle()
    );

    if (!dropPos) {
      this.setUiNotice('Sem espaço livre para largar aqui!');
      return;
    }

    const qtyToDrop = mode === 'one' ? 1 : slot.quantity;
    const removed = this.player.inventory.removeFromSlot(slotIndex, qtyToDrop);
    if (removed > 0) {
      this.worldItemManager.spawnItem(
        slot.itemId,
        dropPos.x,
        dropPos.y,
        removed
      );
      this.worldItemManager.updateVisibility();
      this.emitUiState();
    }
  }

  private handleTransferToContainer(
    slotIndex: number,
    mode: 'one' | 'all'
  ): void {
    if (
      !this.player ||
      !this.openContainer ||
      this.player.isDead() ||
      this.savePanelOpen
    ) {
      return;
    }
    const slot = this.player.inventory.getSlot(slotIndex);
    if (!slot) {
      return;
    }
    const desired = mode === 'one' ? 1 : slot.quantity;
    const moved = this.player.inventory.transferTo(
      this.openContainer.inventory,
      slotIndex,
      desired
    );
    if (moved === 0) {
      this.setUiNotice('Caixa cheia (limite de peso)!');
    } else if (moved < desired) {
      this.setUiNotice('Transferência parcial: limite de peso da caixa!');
    } else {
      this.emitUiState();
    }
  }

  private handleTransferFromContainer(
    slotIndex: number,
    mode: 'one' | 'all'
  ): void {
    if (
      !this.player ||
      !this.openContainer ||
      this.player.isDead() ||
      this.savePanelOpen
    ) {
      return;
    }
    const slot = this.openContainer.inventory.getSlot(slotIndex);
    if (!slot) {
      return;
    }
    const desired = mode === 'one' ? 1 : slot.quantity;
    const moved = this.openContainer.inventory.transferTo(
      this.player.inventory,
      slotIndex,
      desired
    );
    if (moved === 0) {
      this.setUiNotice('Peso máximo atingido!');
    } else if (moved < desired) {
      this.setUiNotice('Pegou parcial: peso máximo atingido!');
    } else {
      this.emitUiState();
    }
  }

  private setUiNotice(message: string, durationMs = 2000): void {
    this.uiNotice = message;
    this.uiNoticeTimerMs = durationMs;
    this.emitUiState();
  }

  private buildUiSnapshot(): GameUiState | null {
    if (!this.player) {
      return null;
    }
    return {
      inventoryOpen: this.inventoryOpen,
      debugPanelOpen: this.debugPanelOpen,
      savePanelOpen: this.savePanelOpen,
      debugTimeScale: this.debugTimeScale,
      isSleeping: this.player.isSleeping(),
      isVaulting: this.player.isVaulting(),
      clock: this.gameClock.getSnapshot(),
      needs: this.player.needs.getSnapshot(),
      playerInventory: this.player.inventory.getSnapshot(),
      openContainer: this.openContainer
        ? {
            id: this.openContainer.id,
            name: this.openContainer.name,
            inventory: this.openContainer.inventory.getSnapshot(),
          }
        : null,
      notice: this.uiNotice,
      saveSlots: this.saveSlots,
      savePanelBusy: this.savePanelBusy,
      savePanelFeedback: this.savePanelFeedback,
    };
  }

  private computeDynamicSignature(snapshot: GameUiState): string {
    const n = snapshot.needs;
    const c = snapshot.clock;
    return `${c.day}|${c.hour}|${c.minute}|${c.phase}|${n.health}|${n.hunger}|${n.thirst}|${n.energy}|${n.sleep}|${n.isDead}|${snapshot.isSleeping}|${snapshot.isVaulting}|${n.warnings.join(',')}`;
  }

  private emitUiStateIfChanged(): void {
    const snapshot = this.buildUiSnapshot();
    if (!snapshot) {
      return;
    }
    const signature = this.computeDynamicSignature(snapshot);
    if (signature !== this.lastUiSignature) {
      this.lastUiSignature = signature;
      this.onUiStateChange?.(snapshot);
    }
  }

  private emitUiState(): void {
    const snapshot = this.buildUiSnapshot();
    if (!snapshot || !this.onUiStateChange) {
      return;
    }
    this.lastUiSignature = this.computeDynamicSignature(snapshot);
    this.onUiStateChange(snapshot);
  }

  private applyIntegerZoom(viewWidth: number, viewHeight: number): void {
    const targetZoomX = Math.floor(viewWidth / 640);
    const targetZoomY = Math.floor(viewHeight / 360);
    const integerZoom = Phaser.Math.Clamp(
      Math.min(targetZoomX, targetZoomY),
      1,
      2
    );
    this.cameras.main.setZoom(integerZoom);
  }
}
