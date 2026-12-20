import { describe, it, expect } from 'vitest';
import { toGarminDays } from './garmin.js';

describe('toGarminDays', () => {
  it('łączy trzy odpowiedzi po dacie', () => {
    const out = toGarminDays(
      { data: [{ calendarDate: '2026-12-19', heartRate: { restingValue: 52 }, stress: { avgLevel: 30 }, bodyBattery: { maxValue: 88, minValue: 20 }, movement: { steps: { value: 8000 } } }] },
      { hrvSummaries: [{ calendarDate: '2026-12-19', lastNightAvg: 61 }] },
      [{ calendarDate: '2026-12-19', sleepTimeSeconds: 25200, deepSleepSeconds: 3600, remSleepSeconds: 5400, sleepScores: { overall: { value: 80 } } }],
    );
    expect(out).toEqual({
      '2026-12-19': { restingHr: 52, stress: 30, bbMax: 88, bbMin: 20, steps: 8000, hrv: 61, sleepSeconds: 25200, deepSeconds: 3600, remSeconds: 5400, sleepScore: 80 },
    });
  });
  it('pomija braki, wartości ujemne i złe daty', () => {
    expect(toGarminDays(
      { data: [{ calendarDate: '2026-12-19', stress: { avgLevel: -1 }, heartRate: {} }, { calendarDate: 'x/y' }, null] },
      null,
      { error: 'x' },
    )).toEqual({});
  });
});
