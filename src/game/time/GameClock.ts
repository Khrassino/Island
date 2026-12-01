import { TIME_CONFIG } from './TimeConfig';

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface ClockTickDelta {
  realScaledMs: number;
  realScaledSec: number;
  gameMinutes: number;
  day: number;
  minuteOfDay: number;
}

export interface GameClockSnapshot {
  day: number;
  hour: number;
  minute: number;
  minuteOfDay: number;
  formattedDay: string;
  formattedTime: string;
  phase: DayPhase;
  phaseLabel: string;
  dayDurationRealMs: number;
}

export interface SerializedGameClock {
  day: number;
  minuteOfDay: number;
  dayDurationRealMs: number;
}

export interface GameClockOptions {
  day?: number;
  minuteOfDay?: number;
  dayDurationRealMs?: number;
}

/**
 * Central game clock tracking day and 24-hour time.
 * Needs, sleep, day/night transitions, and future survival systems derive time from this clock.
 */
export class GameClock {
  private day: number;
  private minuteOfDay: number;
  private dayDurationRealMs: number;

  constructor(options?: GameClockOptions) {
    this.day = Math.max(1, Math.floor(options?.day ?? TIME_CONFIG.initialDay));
    const defaultMinutes =
      TIME_CONFIG.initialHour * 60 + TIME_CONFIG.initialMinute;
    this.minuteOfDay = this.normalizeMinuteOfDay(
      options?.minuteOfDay ?? defaultMinutes
    );
    this.dayDurationRealMs = Math.max(
      1000,
      options?.dayDurationRealMs ?? TIME_CONFIG.defaultDayDurationRealMs
    );
  }

  public advance(realDeltaMs: number, timeScale = 1): ClockTickDelta {
    const safeDelta = Math.max(0, realDeltaMs);
    const safeScale = Math.max(0, timeScale);
    const realScaledMs = safeDelta * safeScale;
    const realScaledSec = realScaledMs / 1000;
    const gameMinutes =
      (realScaledMs / this.dayDurationRealMs) * TIME_CONFIG.minutesPerDay;

    if (gameMinutes > 0) {
      let nextMinutes = this.minuteOfDay + gameMinutes;
      while (nextMinutes >= TIME_CONFIG.minutesPerDay) {
        nextMinutes -= TIME_CONFIG.minutesPerDay;
        this.day += 1;
      }
      this.minuteOfDay = nextMinutes;
    }

    return {
      realScaledMs,
      realScaledSec,
      gameMinutes,
      day: this.day,
      minuteOfDay: this.minuteOfDay,
    };
  }

  public getDay(): number {
    return this.day;
  }

  public getMinuteOfDay(): number {
    return this.minuteOfDay;
  }

  public getHourFloat(): number {
    return this.minuteOfDay / 60;
  }

  public getDayDurationRealMs(): number {
    return this.dayDurationRealMs;
  }

  public setTimeOfDay(hour: number, minute = 0, day?: number): void {
    if (day !== undefined) {
      this.day = Math.max(1, Math.floor(day));
    }
    this.minuteOfDay = this.normalizeMinuteOfDay(hour * 60 + minute);
  }

  public getPhase(): DayPhase {
    const h = this.getHourFloat();
    if (h >= TIME_CONFIG.dawnStartHour && h < TIME_CONFIG.dayStartHour) {
      return 'dawn';
    }
    if (h >= TIME_CONFIG.dayStartHour && h < TIME_CONFIG.duskStartHour) {
      return 'day';
    }
    if (h >= TIME_CONFIG.duskStartHour && h < TIME_CONFIG.nightStartHour) {
      return 'dusk';
    }
    return 'night';
  }

  public getPhaseLabel(): string {
    const phase = this.getPhase();
    if (phase === 'dawn') return 'Amanhecer';
    if (phase === 'day') return 'Dia';
    if (phase === 'dusk') return 'Entardecer';
    return 'Noite';
  }

  public getSnapshot(): GameClockSnapshot {
    const totalMinutes = Math.floor(this.minuteOfDay) % TIME_CONFIG.minutesPerDay;
    const hour = Math.floor(totalMinutes / 60);
    const minute = totalMinutes % 60;
    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');

    return {
      day: this.day,
      hour,
      minute,
      minuteOfDay: this.minuteOfDay,
      formattedDay: `Dia ${this.day}`,
      formattedTime: `${hh}:${mm}`,
      phase: this.getPhase(),
      phaseLabel: this.getPhaseLabel(),
      dayDurationRealMs: this.dayDurationRealMs,
    };
  }

  public serialize(): SerializedGameClock {
    return {
      day: this.day,
      minuteOfDay: this.minuteOfDay,
      dayDurationRealMs: this.dayDurationRealMs,
    };
  }

  public restore(saved: SerializedGameClock): void {
    this.day = Math.max(1, Math.floor(saved.day));
    this.minuteOfDay = this.normalizeMinuteOfDay(saved.minuteOfDay);
    this.dayDurationRealMs = Math.max(1000, saved.dayDurationRealMs);
  }

  private normalizeMinuteOfDay(minutes: number): number {
    const mod = minutes % TIME_CONFIG.minutesPerDay;
    return mod < 0 ? mod + TIME_CONFIG.minutesPerDay : mod;
  }
}
