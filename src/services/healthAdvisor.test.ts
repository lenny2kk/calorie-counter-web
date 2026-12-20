import { describe, it, expect } from 'vitest';
import { parseHealthReport } from './healthAdvisor';

const NOW = new Date('2026-12-20T10:00:00Z');

describe('parseHealthReport', () => {
  it('czyści odpowiedź i poprawia nieznany status', () => {
    const raw = '```json\n' + JSON.stringify({
      summary: ' Ogólnie dobrze ',
      areas: [{ name: 'Sen', status: 'great', comment: 'ok' }, { name: '', status: 'good', comment: 'x' }, { name: 'Stres', status: 'concern', comment: 'wysoki' }],
      suggestions: ['a', 5, '', 'b'],
      doctor_note: '',
    }) + '\n```';
    expect(parseHealthReport(raw, NOW)).toEqual({
      summary: 'Ogólnie dobrze',
      areas: [{ name: 'Sen', status: 'watch', comment: 'ok' }, { name: 'Stres', status: 'concern', comment: 'wysoki' }],
      suggestions: ['a', 'b'],
      doctorNote: '',
      generatedAt: NOW.toISOString(),
    });
  });
  it('odrzuca śmieci i pustą analizę', () => {
    expect(() => parseHealthReport('nie json')).toThrow();
    expect(() => parseHealthReport('{}')).toThrow();
  });
  it('ucina zbyt długie teksty i liczbę elementów', () => {
    const out = parseHealthReport(JSON.stringify({ summary: 'x'.repeat(5000), suggestions: Array(20).fill('s') }), NOW);
    expect(out.summary).toHaveLength(600);
    expect(out.suggestions).toHaveLength(5);
  });
});
