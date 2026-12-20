import { describe, it, expect } from 'vitest';
import { normalizeProfile, parseMedications, formatProfile, hasProfileData, cleanText } from './healthProfile';

describe('parseMedications', () => {
  it('dzieli linie, usuwa puste i powtórzenia, ogranicza liczbę', () => {
    expect(parseMedications('Euthyrox 50\n\n euthyrox 50 \nMetformina')).toEqual(['Euthyrox 50', 'Metformina']);
    expect(parseMedications(Array.from({ length: 40 }, (_, i) => `lek${i}`))).toHaveLength(15);
  });
  it('ucina długie nazwy i ignoruje nie-teksty', () => {
    expect(parseMedications(['x'.repeat(500), 7, null])[0]).toHaveLength(80);
  });
});

describe('cleanText', () => {
  it('zamienia znaki sterujące i wielokrotne spacje', () => {
    expect(cleanText('a\n\nb\u0000   c', 50)).toBe('a b c');
  });
});

describe('normalizeProfile', () => {
  it('odrzuca wartości spoza zakresu i pola obce', () => {
    const p = normalizeProfile({ smoking: 'current', cigarettesPerDay: 500, alcoholPerWeek: -1, coffeePerDay: 3, evil: 1 });
    expect(p?.cigarettesPerDay).toBeUndefined();
    expect(p?.alcoholPerWeek).toBeUndefined();
    expect(p?.coffeePerDay).toBe(3);
  });
  it('ignoruje papierosy, gdy nie pali', () => {
    expect(normalizeProfile({ smoking: 'never', cigarettesPerDay: 10 })?.cigarettesPerDay).toBeUndefined();
  });
  it('zwraca null dla braku dokumentu', () => {
    expect(normalizeProfile(undefined)).toBeNull();
  });
});

describe('formatProfile', () => {
  const full = normalizeProfile({ smoking: 'current', cigarettesPerDay: 10, alcoholPerWeek: 4, medications: ['Euthyrox 50'], conditions: 'niedoczynność tarczycy' });
  it('opisuje dane tylko przy zgodzie', () => {
    expect(formatProfile(full).join('\n')).toContain('Euthyrox 50');
    expect(formatProfile({ ...full!, shareWithAi: false })).toEqual([]);
  });
  it('pomija pominiętą i pustą ankietę', () => {
    expect(formatProfile(normalizeProfile({ skipped: true, medications: ['x'] }))).toEqual([]);
    expect(hasProfileData(normalizeProfile({}))).toBe(false);
  });
});
