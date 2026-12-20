/** Obliczenia i walidacja danych zakładki „Zdrowie”. Bez Reacta i Firebase – łatwe do testowania. */

export const MOOD_KEYS = ['energy', 'mood', 'stress', 'sleep'] as const;
export type MoodKey = (typeof MOOD_KEYS)[number];
export type Mood = Record<MoodKey, number>;

export interface BloodPressureReading {
  id: string;
  period: 'am' | 'pm';
  sys: number;
  dia: number;
  pulse?: number;
}

export const GARMIN_KEYS = ['restingHr', 'hrv', 'sleepSeconds', 'deepSeconds', 'remSeconds', 'sleepScore', 'stress', 'bbMax', 'bbMin', 'steps'] as const;
export type GarminDay = Partial<Record<(typeof GARMIN_KEYS)[number], number>>;

export interface HealthDay {
  garmin?: GarminDay;
  date: string; // YYYY-MM-DD
  mood?: Mood;
  who5?: number[];
  waistCm?: number;
  bloodPressure?: BloodPressureReading[];
}

export const LIMITS = {
  waist: [40, 200],
  sys: [60, 260],
  dia: [30, 160],
  pulse: [30, 220],
} as const;

const inRange = (v: unknown, [min, max]: readonly [number, number]): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isInt = (v: unknown, min: number, max: number) => Number.isInteger(v) && inRange(v, [min, max]);

export const isValidReading = (r: { sys: unknown; dia: unknown; pulse?: unknown }): boolean =>
  inRange(r.sys, LIMITS.sys) &&
  inRange(r.dia, LIMITS.dia) &&
  r.sys > r.dia &&
  (r.pulse === undefined || inRange(r.pulse, LIMITS.pulse));

/** Czy to istniejąca data w formacie YYYY-MM-DD (odrzuca np. 2026-02-31). */
const isRealDate = (id: string): boolean => {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(id) ? Date.parse(id) : NaN;
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === id;
};

/** Dokument z bazy → poprawny wpis. Błędne pola są pomijane. */
export const normalizeHealthDay = (id: string, raw: unknown): HealthDay | null => {
  if (!isRealDate(id)) return null;
  const data = (raw ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const day: HealthDay = { date: id };
  const mood = data.mood;
  if (mood && MOOD_KEYS.every((k) => isInt(mood[k], 1, 5))) {
    day.mood = { energy: mood.energy, mood: mood.mood, stress: mood.stress, sleep: mood.sleep };
  }
  if (Array.isArray(data.who5) && data.who5.length === 5 && data.who5.every((v: unknown) => isInt(v, 0, 5))) {
    day.who5 = data.who5;
  }
  if (inRange(data.waistCm, LIMITS.waist)) day.waistCm = data.waistCm;
  if (Array.isArray(data.bloodPressure)) {
    const readings = data.bloodPressure.filter(
      (r: BloodPressureReading | null) => !!r && typeof r.id === 'string' && (r.period === 'am' || r.period === 'pm') && isValidReading(r),
    );
    if (readings.length) day.bloodPressure = readings;
  }
  const garmin: GarminDay = {};
  for (const key of GARMIN_KEYS) {
    if (inRange(data.garmin?.[key], [0, 200_000])) garmin[key] = data.garmin[key];
  }
  if (Object.keys(garmin).length) day.garmin = garmin;
  return day;
};

/** WHO-5: suma 0–25 razy 4. Formularz WHO zaleca dalsze badanie przy sumie poniżej 13 lub odpowiedzi 0–1. */
export const who5Result = (answers: number[]) => {
  const raw = answers.reduce((s, v) => s + v, 0);
  return { score: raw * 4, low: raw < 13, weakItem: answers.some((v) => v <= 1) };
};

/** Liczba dni kalendarzowych od `from` do `to` (liczona w UTC, więc bez błędów przy zmianie czasu). */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export const isBpElevated = (sys: number, dia: number) => sys >= 135 || dia >= 85;
export const isBpUrgent = (sys: number, dia: number) => sys >= 180 || dia >= 120;

/**
 * Średnia z 7 dni kończących się ostatnim pomiarem, bez pierwszego dnia z pomiarami w tym oknie.
 * `days` muszą być posortowane rosnąco. Przy mniej niż dwóch dniach zwraca null.
 */
export const bpSummary = (days: HealthDay[]) => {
  const measured = days.filter((d) => d.bloodPressure?.length);
  const last = measured[measured.length - 1];
  if (!last) return null;
  const used = measured.filter((d) => daysBetween(d.date, last.date) < 7).slice(1);
  if (!used.length) return null;
  const readings = used.flatMap((d) => d.bloodPressure!);
  const avg = (key: 'sys' | 'dia') => Math.round(readings.reduce((s, r) => s + r[key], 0) / readings.length);
  return { sys: avg('sys'), dia: avg('dia'), readings: readings.length, from: used[0].date, to: last.date };
};

export const waistRatio = (waistCm: number, heightCm: number): number | null =>
  heightCm > 0 ? waistCm / heightCm : null;

/** Dla każdego punktu średnia z punktów z 7 dni kończących się na jego dacie. */
export const rollingAverage = (points: { date: string; value: number }[]) =>
  points.map((p) => {
    const win = points.filter((x) => {
      const diff = daysBetween(x.date, p.date);
      return diff >= 0 && diff < 7;
    });
    return { date: p.date, value: Math.round((win.reduce((s, x) => s + x.value, 0) / win.length) * 10) / 10 };
  });
