import { SavedNeedsState } from '../save/SaveTypes';
import { ClockTickDelta } from '../time/GameClock';
import { NEEDS_CONFIG } from './NeedsConfig';

export type SurvivalStatKey =
  | 'health'
  | 'hunger'
  | 'thirst'
  | 'energy'
  | 'sleep';

export interface SurvivalNeedsSnapshot {
  health: number;
  hunger: number;
  thirst: number;
  energy: number;
  sleep: number;
  isDead: boolean;
  warnings: string[];
}

export interface NeedsUpdateContext {
  isMoving: boolean;
  isSprinting: boolean;
  isSleeping: boolean;
  isVaulting: boolean;
  clockDelta: ClockTickDelta;
}

export interface InitialNeedsValues {
  health?: number;
  hunger?: number;
  thirst?: number;
  energy?: number;
  sleep?: number;
}

function clampStat(value: number): number {
  return Math.max(0, Math.min(NEEDS_CONFIG.maxStatValue, value));
}

/**
 * Per-character survival needs component (Health, Hunger, Thirst, Energy, Sleep).
 * Frame-rate independent and decoupled from rendering so future NPCs can reuse it.
 */
export class SurvivalNeeds {
  public health: number;
  public hunger: number;
  public thirst: number;
  public energy: number;
  public sleep: number;

  constructor(initial?: InitialNeedsValues) {
    this.health = clampStat(initial?.health ?? 100);
    this.hunger = clampStat(initial?.hunger ?? 100);
    this.thirst = clampStat(initial?.thirst ?? 100);
    this.energy = clampStat(initial?.energy ?? 100);
    this.sleep = clampStat(initial?.sleep ?? 100);
  }

  public isDead(): boolean {
    return this.health <= 0;
  }

  public canSprint(): boolean {
    return !this.isDead() && this.energy >= NEEDS_CONFIG.lowEnergyActionMin;
  }

  public canVault(): boolean {
    return !this.isDead() && this.energy >= NEEDS_CONFIG.lowEnergyActionMin;
  }

  public consumeVaultEnergy(): void {
    this.energy = clampStat(this.energy - NEEDS_CONFIG.vaultEnergyCost);
  }

  public getVisionRangeMultiplier(): number {
    if (this.sleep >= NEEDS_CONFIG.lowSleepThreshold) {
      return 1;
    }
    const t = clampStat(this.sleep) / NEEDS_CONFIG.lowSleepThreshold;
    return (
      NEEDS_CONFIG.lowSleepMinVisionRangeMultiplier +
      (1 - NEEDS_CONFIG.lowSleepMinVisionRangeMultiplier) * t
    );
  }

  public getEnergyRecoveryMultiplier(): number {
    if (this.sleep >= NEEDS_CONFIG.lowSleepThreshold) {
      return 1;
    }
    const t = clampStat(this.sleep) / NEEDS_CONFIG.lowSleepThreshold;
    return (
      NEEDS_CONFIG.lowSleepMinEnergyRecoveryMultiplier +
      (1 - NEEDS_CONFIG.lowSleepMinEnergyRecoveryMultiplier) * t
    );
  }

  public isCriticalForSleep(): boolean {
    return (
      this.hunger <= NEEDS_CONFIG.criticalSleepWakeThreshold ||
      this.thirst <= NEEDS_CONFIG.criticalSleepWakeThreshold
    );
  }

  public setStat(stat: SurvivalStatKey, value: number): void {
    this[stat] = clampStat(value);
  }

  public applyDelta(delta: Partial<Record<SurvivalStatKey, number>>): void {
    if (delta.health !== undefined) {
      this.health = clampStat(this.health + delta.health);
    }
    if (delta.hunger !== undefined) {
      this.hunger = clampStat(this.hunger + delta.hunger);
    }
    if (delta.thirst !== undefined) {
      this.thirst = clampStat(this.thirst + delta.thirst);
    }
    if (delta.energy !== undefined) {
      this.energy = clampStat(this.energy + delta.energy);
    }
    if (delta.sleep !== undefined) {
      this.sleep = clampStat(this.sleep + delta.sleep);
    }
  }

  public update(context: NeedsUpdateContext): void {
    const { clockDelta } = context;
    if (this.isDead() || clockDelta.gameMinutes <= 0) {
      return;
    }

    // Needs & sleep track central GameClock progression (at 24m/day, 1 gameMinute = 1 realSecond at 1x)
    const clockUnits = clockDelta.gameMinutes;
    const actionSec = clockDelta.realScaledSec;

    // 1. Hunger & Thirst decrease with game time (including while sleeping)
    this.hunger = clampStat(
      this.hunger - NEEDS_CONFIG.hungerDecayPerSec * clockUnits
    );
    this.thirst = clampStat(
      this.thirst - NEEDS_CONFIG.thirstDecayPerSec * clockUnits
    );

    // 2. Sleep decreases while awake, recovers while sleeping (using GameClock)
    if (context.isSleeping) {
      this.sleep = clampStat(
        this.sleep + NEEDS_CONFIG.sleepRecoveryPerGameSec * clockUnits
      );
    } else {
      this.sleep = clampStat(
        this.sleep - NEEDS_CONFIG.sleepDecayPerSec * clockUnits
      );
    }

    // 3. Energy: drains when sprinting, recovers when idle/sleeping, unchanged when walking
    const recoveryMult = this.getEnergyRecoveryMultiplier();
    if (context.isSleeping) {
      const sleepEnergyGainPerClockUnit =
        NEEDS_CONFIG.sleepingEnergyRecoveryPerSec / NEEDS_CONFIG.sleepTimeScale;
      this.energy = clampStat(
        this.energy +
          sleepEnergyGainPerClockUnit * recoveryMult * clockUnits
      );
    } else if (context.isSprinting && context.isMoving && !context.isVaulting) {
      this.energy = clampStat(
        this.energy - NEEDS_CONFIG.sprintEnergyDrainPerSec * actionSec
      );
    } else if (!context.isMoving && !context.isVaulting) {
      this.energy = clampStat(
        this.energy +
          NEEDS_CONFIG.idleEnergyRecoveryPerSec * recoveryMult * actionSec
      );
    }

    // 4. Health drains when hunger or thirst are 0 (thirst drains faster)
    if (this.hunger <= 0) {
      this.health = clampStat(
        this.health - NEEDS_CONFIG.starvationHealthDrainPerSec * clockUnits
      );
    }
    if (this.thirst <= 0) {
      this.health = clampStat(
        this.health - NEEDS_CONFIG.dehydrationHealthDrainPerSec * clockUnits
      );
    }
  }

  public serialize(): SavedNeedsState {
    return {
      health: this.health,
      hunger: this.hunger,
      thirst: this.thirst,
      energy: this.energy,
      sleep: this.sleep,
    };
  }

  public restore(saved: SavedNeedsState): void {
    this.health = clampStat(saved.health);
    this.hunger = clampStat(saved.hunger);
    this.thirst = clampStat(saved.thirst);
    this.energy = clampStat(saved.energy);
    this.sleep = clampStat(saved.sleep);
  }

  public getLowWarnings(): string[] {
    const warnings: string[] = [];
    if (this.health <= NEEDS_CONFIG.lowWarningThreshold && this.health > 0) {
      warnings.push('Saúde crítica');
    }
    if (this.hunger <= NEEDS_CONFIG.lowWarningThreshold) {
      warnings.push(this.hunger <= 0 ? 'Faminto (perdendo saúde)' : 'Fome baixa');
    }
    if (this.thirst <= NEEDS_CONFIG.lowWarningThreshold) {
      warnings.push(
        this.thirst <= 0 ? 'Desidratado (perdendo saúde)' : 'Sede baixa'
      );
    }
    if (this.energy < NEEDS_CONFIG.lowEnergyActionMin) {
      warnings.push('Energia baixa (sem correr/pular)');
    }
    if (this.sleep <= NEEDS_CONFIG.lowSleepThreshold) {
      warnings.push('Sono baixo (visão reduzida)');
    }
    return warnings;
  }

  public getSnapshot(): SurvivalNeedsSnapshot {
    return {
      health: Math.round(this.health),
      hunger: Math.round(this.hunger),
      thirst: Math.round(this.thirst),
      energy: Math.round(this.energy),
      sleep: Math.round(this.sleep),
      isDead: this.isDead(),
      warnings: this.getLowWarnings(),
    };
  }
}
