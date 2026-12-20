import { describe, it, expect } from 'vitest';
import { normalizeHealthDay, who5Result, bpSummary, isBpElevated, isBpUrgent, waistRatio, daysBetween, rollingAverage } from './health';

const bp = (id: string, sys: number, dia: number) => ({ id, period: 'am' as const, sys, dia });

describe('normalizeHealthDay', () => {
  it('odrzuca wartości spoza zakresu i zły identyfikator', () => {
    expect(normalizeHealthDay('data', {})).toBeNull();
    expect(normalizeHealthDay('2026-13-45', {})).toBeNull();
    expect(normalizeHealthDay('2026-02-31', {})).toBeNull();
    expect(normalizeHealthDay('2026-12-20', {
      mood: { energy: 6, mood: 3, stress: 2, sleep: 4 },
      who5: [5, 5, 5, 5],
      waistCm: 10,
      bloodPressure: [bp('a', 80, 120), bp('b', 120, 80), { id: 'c' }, null],
    })).toEqual({ date: '2026-12-20', bloodPressure: [bp('b', 120, 80)] });
  });
  it('zachowuje poprawne dane', () => {
    const raw = { mood: { energy: 1, mood: 2, stress: 3, sleep: 5 }, who5: [0, 1, 2, 3, 5], waistCm: 84.5, bloodPressure: [{ ...bp('a', 120, 80), pulse: 60 }] };
    expect(normalizeHealthDay('2026-12-20', raw)).toEqual({ date: '2026-12-20', ...raw });
  });
});

describe('dane z Garmina', () => {
  it('zostawia tylko znane, poprawne liczby', () => {
    expect(normalizeHealthDay('2026-12-20', { garmin: { restingHr: 52, hrv: '60', steps: -1, other: 5 } }))
      .toEqual({ date: '2026-12-20', garmin: { restingHr: 52 } });
  });
});

describe('who5Result', () => {
  it('liczy wynik 0–100', () => {
    expect(who5Result([5, 5, 5, 5, 5])).toEqual({ score: 100, low: false, weakItem: false });
  });
  it('suma 12 to niski wynik, 13 już nie', () => {
    expect(who5Result([3, 3, 2, 2, 2]).low).toBe(true);
    expect(who5Result([3, 3, 3, 2, 2]).low).toBe(false);
  });
  it('oznacza odpowiedź 0 lub 1', () => {
    expect(who5Result([5, 5, 5, 5, 1]).weakItem).toBe(true);
  });
});

describe('ciśnienie', () => {
  it('pomija pierwszy dzień serii i bierze 7 dni do ostatniego pomiaru', () => {
    const days = [
      { date: '2026-12-01', bloodPressure: [bp('x', 200, 110)] },
      { date: '2026-12-10', bloodPressure: [bp('a', 160, 100)] },
      { date: '2026-12-11', bloodPressure: [bp('b', 130, 80), bp('c', 120, 70)] },
      { date: '2026-12-16', bloodPressure: [bp('d', 140, 90)] },
    ];
    expect(bpSummary(days)).toEqual({ sys: 130, dia: 80, readings: 3, from: '2026-12-11', to: '2026-12-16' });
  });
  it('nie liczy średniej z jednego dnia', () => {
    expect(bpSummary([{ date: '2026-12-16', bloodPressure: [bp('a', 120, 80)] }])).toBeNull();
    expect(bpSummary([])).toBeNull();
  });
  it('progi', () => {
    expect(isBpElevated(134, 84)).toBe(false);
    expect(isBpElevated(135, 70)).toBe(true);
    expect(isBpElevated(120, 85)).toBe(true);
    expect(isBpUrgent(179, 119)).toBe(false);
    expect(isBpUrgent(180, 80)).toBe(true);
    expect(isBpUrgent(130, 120)).toBe(true);
  });
});

describe('pozostałe', () => {
  it('pas/wzrost', () => {
    expect(waistRatio(90, 180)).toBe(0.5);
    expect(waistRatio(89.2, 180)!).toBeLessThan(0.5);
    expect(waistRatio(90, 0)).toBeNull();
  });
  it('dni między datami, także przez zmianę czasu', () => {
    expect(daysBetween('2026-10-24', '2026-10-31')).toBe(7);
  });
  it('średnia z 7 dni pomija braki', () => {
    expect(rollingAverage([{ date: '2026-12-01', value: 1 }, { date: '2026-12-07', value: 3 }, { date: '2026-12-08', value: 5 }])
      .map((p) => p.value)).toEqual([1, 2, 4]);
  });
});
