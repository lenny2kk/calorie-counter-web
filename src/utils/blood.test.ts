import { describe, it, expect } from 'vitest';
import { matchPreset, normalizeMarker, normalizeBloodTest, markerStatus, parseExtraction, markerSeries, formatBloodContext, parseNumber, bloodDocId } from './blood';

describe('matchPreset', () => {
  it('rozpoznaje nazwy z laboratorium', () => {
    expect(matchPreset('Cholesterol HDL')?.key).toBe('hdl');
    expect(matchPreset('Witamina D (25-OH)')?.key).toBe('vitd');
    expect(matchPreset('Hemoglobina glikowana (HbA1c)')?.key).toBe('hba1c');
  });
  it('nie myli podobnych nazw', () => {
    expect(matchPreset('Cholesterol nie-HDL')).toBeNull();
    expect(matchPreset('Hemoglobina glikowana A1c extra')).toBeNull();
  });
});

describe('parseNumber', () => {
  it('przyjmuje przecinek, odrzuca nierówności i śmieci', () => {
    expect(parseNumber('5,4')).toBe(5.4);
    expect(parseNumber('<0,5')).toBeUndefined();
    expect(parseNumber('Infinity')).toBeUndefined();
    expect(parseNumber(1e9)).toBeUndefined();
  });
});

describe('normalizeMarker', () => {
  it('odrzuca ujemne, bez nazwy i bez liczby', () => {
    expect(normalizeMarker({ name: 'x', value: -1 })).toBeNull();
    expect(normalizeMarker({ name: '', value: 1 })).toBeNull();
    expect(normalizeMarker({ name: 'TSH', value: 'brak' })).toBeNull();
  });
  it('porzuca odwrócony zakres referencyjny', () => {
    const m = normalizeMarker({ name: 'TSH', value: 2, unit: 'µIU/ml', refLow: 5, refHigh: 1 });
    expect(m?.refLow).toBeUndefined();
    expect(m?.refHigh).toBeUndefined();
  });
  it('nieznany wskaźnik dostaje klucz custom', () => {
    expect(normalizeMarker({ name: 'Magnez', value: 2 })?.key).toBe('custom:magnez');
  });
});

describe('normalizeBloodTest', () => {
  it('czyta tylko dokumenty blood-DATA i scala powtórzenia', () => {
    expect(normalizeBloodTest('2026-12-01', { markers: [] })).toBeNull();
    expect(normalizeBloodTest(bloodDocId('2026-13-40'), { markers: [{ name: 'TSH', value: 1 }] })).toBeNull();
    const t = normalizeBloodTest(bloodDocId('2026-12-01'), { markers: [{ name: 'TSH', value: 1 }, { name: 'tsh', value: 2 }, { name: 'zły' }] });
    expect(t?.markers).toHaveLength(1);
    expect(t?.markers[0].value).toBe(2);
  });
});

describe('markerStatus', () => {
  it('porównuje z zakresem laboratorium', () => {
    expect(markerStatus({ value: 3, refLow: 4, refHigh: 6 })).toBe('low');
    expect(markerStatus({ value: 7, refHigh: 6 })).toBe('high');
    expect(markerStatus({ value: 5, refLow: 4, refHigh: 6 })).toBe('normal');
    expect(markerStatus({ value: 5 })).toBe('unknown');
  });
});

describe('parseExtraction', () => {
  const today = '2026-12-20';
  it('wyciąga wskaźniki, liczy pominięte i sprawdza datę', () => {
    const raw = '```json\n' + JSON.stringify({ date: '2026-12-01', results: [{ name: 'TSH', value: '2,1', unit: 'µIU/ml' }, { name: 'CRP', value: '<0,5' }, { name: 'TSH', value: 3 }] }) + '\n```';
    const r = parseExtraction(raw, today);
    expect(r.date).toBe('2026-12-01');
    expect(r.markers.map((m) => m.key)).toEqual(['tsh']);
    expect(r.skipped).toBe(2);
  });
  it('odrzuca datę z przyszłości lub nieistniejącą', () => {
    expect(parseExtraction(JSON.stringify({ date: '2027-01-01', results: [] }), today).date).toBeNull();
    expect(parseExtraction(JSON.stringify({ date: '2026-02-31', results: [] }), today).date).toBeNull();
  });
  it('rzuca błąd dla nie-JSON', () => {
    expect(() => parseExtraction('nie json', today)).toThrow();
  });
});

describe('markerSeries i kontekst AI', () => {
  const tests = [
    { date: '2026-06-01', markers: [{ key: 'ldl', name: 'Cholesterol LDL', value: 3.5, unit: 'mmol/l' }] },
    { date: '2026-09-01', markers: [{ key: 'ldl', name: 'Cholesterol LDL', value: 130, unit: 'mg/dl', refHigh: 115 }] },
    { date: '2026-12-01', markers: [{ key: 'ldl', name: 'Cholesterol LDL', value: 120, unit: 'mg/dl', refHigh: 115 }] },
  ];
  it('porównuje tylko te same jednostki', () => {
    expect(markerSeries(tests, 'ldl').map((p) => p.date)).toEqual(['2026-09-01', '2026-12-01']);
  });
  it('opisuje najnowsze badanie z poprzednią wartością', () => {
    const text = formatBloodContext(tests, '2026-12-20').join('\n');
    expect(text).toContain('POWYŻEJ normy');
    expect(text).toContain('poprzednio 130');
    expect(text).not.toContain('3.5');
  });
  it('zwraca pustą listę bez badań', () => {
    expect(formatBloodContext([], '2026-12-20')).toEqual([]);
  });
});
