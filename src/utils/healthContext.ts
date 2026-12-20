import type { HistoricalDay, WeightEntry } from '../types';
import { bpSummary, daysBetween, waistRatio, who5Result, GARMIN_KEYS, MOOD_KEYS, type GarminDay, type HealthDay } from './health';
import { weeklyWeightPace } from './nutrition';
import { formatProfile, type HealthProfile } from './healthProfile';
import { formatBloodContext, type BloodTest } from './blood';

type Point = { date: string; value: number };
const r1 = (v: number) => Math.round(v * 10) / 10;
const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;

/** Średnia z ostatnich 7 dni (włącznie z dzisiaj) i z 7 dni wcześniej. null, gdy ostatni tydzień jest pusty. */
export const averageChange = (points: Point[], today: string) => {
  const age = (p: Point) => daysBetween(p.date, today);
  const recent = points.filter((p) => age(p) >= 0 && age(p) < 7);
  const previous = points.filter((p) => age(p) >= 7 && age(p) < 14);
  if (!recent.length) return null;
  return {
    recent: r1(mean(recent.map((p) => p.value))),
    previous: previous.length ? r1(mean(previous.map((p) => p.value))) : null,
    nRecent: recent.length,
    nPrevious: previous.length,
  };
};

const GARMIN_LABELS: Record<keyof GarminDay, string> = {
  restingHr: 'tętno spoczynkowe (1/min)',
  hrv: 'HRV nocne (ms)',
  sleepSeconds: 'czas snu (godz.)',
  deepSeconds: 'sen głęboki (godz.)',
  remSeconds: 'sen REM (godz.)',
  sleepScore: 'ocena snu Garmin (0–100)',
  stress: 'średni stres Garmin (0–100)',
  bbMax: 'Body Battery maksimum (0–100)',
  bbMin: 'Body Battery minimum (0–100)',
  steps: 'kroki dziennie',
};
const MOOD_LABELS = { energy: 'energia', mood: 'nastrój', stress: 'stres (5 = bardzo duży)', sleep: 'jakość snu' } as const;
const HOURS = new Set<keyof GarminDay>(['sleepSeconds', 'deepSeconds', 'remSeconds']);

export const buildHealthContext = (args: {
  days: HealthDay[];
  today: string;
  heightCm: number;
  weightLog: WeightEntry[];
  historicalDays: HistoricalDay[];
  profile?: HealthProfile | null;
  bloodTests?: BloodTest[];
}) => {
  const days = args.days.filter((d) => daysBetween(d.date, args.today) >= 0 && daysBetween(d.date, args.today) < 30);

  const garmin = GARMIN_KEYS.flatMap((key) => {
    const scale = HOURS.has(key) ? 3600 : 1;
    const points = days.filter((d) => d.garmin?.[key] !== undefined).map((d) => ({ date: d.date, value: d.garmin![key]! / scale }));
    const change = averageChange(points, args.today);
    return change ? [{ key, label: GARMIN_LABELS[key], ...change }] : [];
  });

  const mood = MOOD_KEYS.flatMap((key) => {
    const change = averageChange(days.filter((d) => d.mood).map((d) => ({ date: d.date, value: d.mood![key] })), args.today);
    return change ? [{ key, label: MOOD_LABELS[key], ...change }] : [];
  });

  const lastWho5 = [...days].reverse().find((d) => d.who5);
  const who5 = lastWho5 ? { ...who5Result(lastWho5.who5!), date: lastWho5.date } : null;
  const lastWaist = [...days].reverse().find((d) => d.waistCm);
  const ratio = lastWaist ? waistRatio(lastWaist.waistCm!, args.heightCm) : null;
  const readings = days.flatMap((d) => d.bloodPressure ?? []);

  const nutrition = args.historicalDays
    .map((h) => ({ date: new Date(h.date).toISOString().slice(0, 10), kcal: h.caloriesEaten, protein: h.protein ?? 0 }))
    .filter((h) => h.kcal > 0 && daysBetween(h.date, args.today) >= 0 && daysBetween(h.date, args.today) < 14);

  return {
    garmin,
    mood,
    who5: who5 ? { score: who5.score, date: who5.date, low: who5.low } : null,
    waist: lastWaist ? { cm: lastWaist.waistCm!, date: lastWaist.date, ratio: ratio === null ? null : Math.floor(ratio * 100) / 100 } : null,
    bloodPressure: { summary: bpSummary(days), readings: readings.length, elevated: readings.filter((r) => r.sys >= 135 || r.dia >= 85).length, maxSys: readings.length ? Math.max(...readings.map((r) => r.sys)) : null },
    weightPacePerWeek: (() => {
      const p = weeklyWeightPace(args.weightLog);
      return p === null ? null : r1(p);
    })(),
    nutrition: nutrition.length ? { days: nutrition.length, avgKcal: Math.round(mean(nutrition.map((n) => n.kcal))), avgProtein: Math.round(mean(nutrition.map((n) => n.protein))) } : null,
    daysWithData: days.length,
    profileLines: formatProfile(args.profile ?? null),
    bloodLines: formatBloodContext(args.bloodTests ?? [], args.today),
  };
};

export type HealthContext = ReturnType<typeof buildHealthContext>;

/** Tekst dla modelu – same liczby, bez danych osobowych. */
export const formatHealthContext = (c: HealthContext): string => {
  const line = (label: string, v: { recent: number; previous: number | null; nRecent: number; nPrevious: number }) =>
    `- ${label}: ostatnie 7 dni ${v.recent} (pomiarów: ${v.nRecent}), poprzednie 7 dni ${v.previous ?? 'brak danych'}`;
  const out: string[] = [`Dni z jakimikolwiek danymi w ostatnich 30 dniach: ${c.daysWithData}`, '', 'ZEGAREK GARMIN:'];
  out.push(...(c.garmin.length ? c.garmin.map((g) => line(g.label, g)) : ['- Brak danych']));
  out.push('', 'SAMOPOCZUCIE (skala 1–5, wpisywane ręcznie):');
  out.push(...(c.mood.length ? c.mood.map((m) => line(m.label, m)) : ['- Brak danych']));
  out.push('', 'DOBROSTAN:');
  out.push(c.who5 ? `- WHO-5: ${c.who5.score}/100 (${c.who5.date})${c.who5.low ? ' – poniżej progu przesiewowego WHO' : ''}` : '- WHO-5: brak ankiety');
  out.push('', 'SYLWETKA:');
  out.push(c.waist ? `- Obwód pasa ${c.waist.cm} cm (${c.waist.date})${c.waist.ratio !== null ? `, pas/wzrost ${c.waist.ratio}` : ''}` : '- Obwód pasa: brak pomiaru');
  out.push(c.weightPacePerWeek !== null ? `- Tempo zmiany wagi: ${c.weightPacePerWeek} kg/tydzień` : '- Tempo wagi: za mało pomiarów');
  out.push('', 'CIŚNIENIE (domowe):');
  const bp = c.bloodPressure;
  out.push(
    bp.readings
      ? `- Pomiarów: ${bp.readings}, w tym podwyższonych (od 135/85): ${bp.elevated}, najwyższe skurczowe: ${bp.maxSys}${bp.summary ? `; średnia z serii ${bp.summary.sys}/${bp.summary.dia}` : ''}`
      : '- Brak pomiarów',
  );
  out.push('', 'ODŻYWIANIE (14 dni):');
  out.push(c.nutrition ? `- Dni z wpisami: ${c.nutrition.days}, średnio ${c.nutrition.avgKcal} kcal i ${c.nutrition.avgProtein} g białka` : '- Brak wpisów');
  if (c.bloodLines.length) out.push('', 'BADANIA KRWI (wartości i zakresy z laboratorium użytkownika):', ...c.bloodLines);
  if (c.profileLines.length) out.push('', 'PROFIL ZDROWOTNY (ankieta użytkownika):', ...c.profileLines);
  return out.join('\n');
};
