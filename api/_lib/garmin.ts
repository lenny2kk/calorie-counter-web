/** Odczyt danych z Garmin Connect Personal API (tylko GET). */
const BASE = 'https://personal.connectapi.garmin.com';

export type GarminDay = Partial<Record<
  'restingHr' | 'hrv' | 'sleepSeconds' | 'deepSeconds' | 'remSeconds' | 'sleepScore' | 'stress' | 'bbMax' | 'bbMin' | 'steps',
  number
>>;

/* eslint-disable @typescript-eslint/no-explicit-any */
const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);

/** Łączy odpowiedzi Garmina w mapę data → wartości. Braki i liczby ujemne (Garmin: „brak danych”) pomija. */
export const toGarminDays = (summaries: any, hrv: any, sleep: any): Record<string, GarminDay> => {
  const days: Record<string, GarminDay> = {};
  const add = (date: unknown, values: Record<string, unknown>) => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    for (const [key, value] of Object.entries(values)) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        (days[date] ??= {})[key as keyof GarminDay] = value;
      }
    }
  };
  for (const d of list(summaries?.data)) {
    add(d?.calendarDate, {
      restingHr: d?.heartRate?.restingValue,
      stress: d?.stress?.avgLevel,
      bbMax: d?.bodyBattery?.maxValue,
      bbMin: d?.bodyBattery?.minValue,
      steps: d?.movement?.steps?.value,
    });
  }
  for (const d of list(hrv?.hrvSummaries)) add(d?.calendarDate, { hrv: d?.lastNightAvg });
  for (const d of list(sleep)) {
    add(d?.calendarDate, {
      sleepSeconds: d?.sleepTimeSeconds,
      deepSeconds: d?.deepSleepSeconds,
      remSeconds: d?.remSleepSeconds,
      sleepScore: d?.sleepScores?.overall?.value,
    });
  }
  return days;
};

const call = async (path: string, authorization: string, method = 'GET') => {
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: authorization, Accept: '*/*', 'User-Agent': 'health-monitor/1.0' },
    signal: AbortSignal.timeout(20_000),
  });
  // Tylko kod błędu – treści odpowiedzi nie logujemy
  if (!res.ok) throw new Error(`Garmin HTTP ${res.status}`);
  return res.text();
};

export const fetchGarminDays = async (apiKey: string, start: string, end: string) => {
  const token = (await call('/personalapitoken-service/personal-api/personal-api-key/token', `ApiKey ${apiKey}`, 'POST')).trim();
  const get = async (path: string) => {
    const body = await call(path, `Bearer ${token}`);
    return body.trim() ? JSON.parse(body) : null;
  };
  // Błąd jednego zestawu (np. brak HRV) nie może zablokować pozostałych
  const results = await Promise.allSettled([
    get(`/usersummary-service/v2/dailysummaries?startDate=${start}&endDate=${end}`),
    get(`/hrv-service/hrv/daily/${start}/${end}`),
    get(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${start}&endDate=${end}`),
  ]);
  const failed = results.filter((r) => r.status === 'rejected');
  for (const r of failed) console.error('garmin', r.reason instanceof Error ? r.reason.message : r.reason);
  if (failed.length === results.length) throw new Error('Garmin: żaden zestaw danych nie odpowiedział');
  const [summaries, hrv, sleep] = results.map((r) => (r.status === 'fulfilled' ? r.value : null));
  return toGarminDays(summaries, hrv, sleep);
};
