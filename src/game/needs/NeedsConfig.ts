/**
 * Single configuration source for all survival needs rates, thresholds,
 * recovery values, and sleep/sprint modifiers (frame-rate independent).
 */
export const NEEDS_CONFIG = {
  maxStatValue: 100,

  // Passive decay per game-second
  hungerDecayPerSec: 0.35,
  thirstDecayPerSec: 0.55,
  sleepDecayPerSec: 0.28,

  // Health drain per game-second when hunger or thirst reaches 0 (thirst drains faster)
  starvationHealthDrainPerSec: 1.8,
  dehydrationHealthDrainPerSec: 3.2,

  // Energy consumption & recovery
  sprintSpeedMultiplier: 1.55,
  sprintEnergyDrainPerSec: 16.0,
  vaultEnergyCost: 18.0,
  idleEnergyRecoveryPerSec: 9.0,
  sleepingEnergyRecoveryPerSec: 18.0,

  // Sleep recovery & time acceleration
  sleepTimeScale: 6.0,
  sleepRecoveryPerGameSec: 3.5, // With 6x sleepTimeScale => +21 sleep per real second

  // Thresholds
  lowWarningThreshold: 25,
  lowEnergyActionMin: 15,
  lowSleepThreshold: 30,
  criticalSleepWakeThreshold: 15,

  // Effects of low sleep
  lowSleepMinEnergyRecoveryMultiplier: 0.4,
  lowSleepMinVisionRangeMultiplier: 0.5,

  // Consumable effects
  consumables: {
    canned_food: {
      hunger: 38,
      thirst: 0,
      energy: 0,
      sleep: 0,
      health: 0,
    },
    coconut: {
      hunger: 18,
      thirst: 15,
      energy: 0,
      sleep: 0,
      health: 0,
    },
    water_bottle: {
      hunger: 0,
      thirst: 42,
      energy: 0,
      sleep: 0,
      health: 0,
    },
  },
} as const;
