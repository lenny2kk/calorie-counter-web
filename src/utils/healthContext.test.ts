import { describe, it, expect } from 'vitest';
import { buildHealthContext, formatHealthContext, averageChange } from './healthContext';
import type { HealthDay } from './health';

const iso = (daysAgo: number) => {
  const d = new Date(Date.UTC(2026, 11, 20) - daysAgo * 86_400_000);
  return d.toISOString().slice(0, 10);
};
const NOW = '2026-12-20';

describe('averageChange', () => {
  it('porównuje ostatnie 7 dni z poprzednimi 7', () => {
    const points = [
      ...[13, 12, 11].map((n) => ({ date: iso(n), value: 50 })),
      ...[2, 1, 0].map((n) => ({ date: iso(n), value: 60 })),
    ];
    expect(averageChange(points, NOW)).toEqual({ recent: 60, previous: 50, nRecent: 3, nPrevious: 3 });
  });
  it('zwraca null bez danych z ostatniego tygodnia', () => {
    expect(averageChange([{ date: iso(20), value: 1 }], NOW)).toBeNull();
  });
});

describe('buildHealthContext', () => {
  const days: HealthDay[] = [
    { date: iso(10), garmin: { hrv: 70, restingHr: 50 } },
    { date: iso(1), garmin: { hrv: 55, restingHr: 56 }, mood: { energy: 2, mood: 3, stress: 4, sleep: 2 } },
    { date: iso(0), bloodPressure: [{ id: 'a', period: 'am', sys: 150, dia: 95 }], who5: [1, 2, 2, 1, 1] },
  ];
  it('zbiera dane z 30 dni i je opisuje', () => {
    const ctx = buildHealthContext({ days, today: NOW, heightCm: 180, weightLog: [], historicalDays: [] });
    expect(ctx.who5).toEqual({ score: 28, date: NOW, low: true });
    const text = formatHealthContext(ctx);
    expect(text).toContain('HRV');
    expect(text).toContain('WHO-5: 28/100');
    expect(text).toContain('Brak');
  });
  it('pomija dane starsze niż 30 dni', () => {
    const ctx = buildHealthContext({
      days: [{ date: iso(45), garmin: { hrv: 99 } }], today: NOW, heightCm: 180, weightLog: [], historicalDays: [],
    });
    expect(formatHealthContext(ctx)).not.toContain('99');
  });
});
