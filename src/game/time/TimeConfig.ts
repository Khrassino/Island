/**
 * Centralized configuration for the world clock and day/night cycle.
 * Default real-time duration of 1 full in-game day is 24 real minutes
 * (1 real second = 1 in-game minute at 1x speed).
 */
export const TIME_CONFIG = {
  minutesPerDay: 24 * 60,
  defaultDayDurationRealMs: 24 * 60 * 1000,
  initialDay: 1,
  initialHour: 8,
  initialMinute: 0,

  // Smooth phase boundaries (in 24h decimal hours)
  dawnStartHour: 5.0,
  dawnPeakHour: 6.0,
  dayStartHour: 7.0,
  duskStartHour: 17.5,
  duskPeakHour: 18.5,
  nightStartHour: 19.5,

  // Ambient colors (desaturated, earthy tones)
  nightTintColor: 0x0d121a,
  dawnTintColor: 0x423328,
  duskTintColor: 0x4d2f20,

  // Ambient darkness overlay alpha (applied across world below interaction/FOV layers)
  dayAmbientAlpha: 0,
  dawnPeakAmbientAlpha: 0.22,
  duskPeakAmbientAlpha: 0.26,
  nightAmbientAlpha: 0.48,

  // Vision range multipliers combined with character sleep multiplier
  dayVisionRangeMultiplier: 1.0,
  midTransitionVisionRangeMultiplier: 0.82,
  nightVisionRangeMultiplier: 0.62,
  minCombinedVisionRangeMultiplier: 0.32,

  // Outside-FOV darkness alpha in VisionSystem (balanced so night remains playable)
  dayOutsideFovAlpha: 0.64,
  midTransitionOutsideFovAlpha: 0.6,
  nightOutsideFovAlpha: 0.54,
} as const;
