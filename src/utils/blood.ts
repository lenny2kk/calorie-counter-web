import { daysBetween } from './health';

export interface BloodMarker {
  /** klucz z listy wskaźników albo "custom:nazwa" */
  key: string;
  name: string;
  value: number;
  unit: string;
  /** zakres referencyjny z laboratorium (nie wymyślamy własnych norm) */
  refLow?: number;
  refHigh?: number;
}
export interface BloodTest {
  date: string;
  markers: BloodMarker[];
}
export type MarkerStatus = 'low' | 'normal' | 'high' | 'unknown';

export const BLOOD_PREFIX = 'blood-';
export const bloodDocId = (date: string) => `${BLOOD_PREFIX}${date}`;

export const BLOOD_LIMITS = { markers: 80, name: 60, unit: 24, value: 1_000_000 } as const;

interface Preset { key: string; name: string; unit: string; aliases: string[] }
/** Typowe wskaźniki; aliasy służą do rozpoznania nazw z wyniku laboratoryjnego. */
export const PRESETS: Preset[] = [
  { key: 'wbc', name: 'Leukocyty (WBC)', unit: '10^3/µl', aliases: ['wbc', 'leukocyty', 'krwinki biale'] },
  { key: 'rbc', name: 'Erytrocyty (RBC)', unit: '10^6/µl', aliases: ['rbc', 'erytrocyty', 'krwinki czerwone'] },
  { key: 'hgb', name: 'Hemoglobina (HGB)', unit: 'g/dl', aliases: ['hgb', 'hb', 'hemoglobina'] },
  { key: 'hct', name: 'Hematokryt (HCT)', unit: '%', aliases: ['hct', 'hematokryt'] },
  { key: 'plt', name: 'Płytki krwi (PLT)', unit: '10^3/µl', aliases: ['plt', 'plytki krwi', 'trombocyty'] },
  { key: 'glu', name: 'Glukoza na czczo', unit: 'mg/dl', aliases: ['glukoza', 'glukoza na czczo', 'glikemia', 'glu'] },
  { key: 'hba1c', name: 'HbA1c', unit: '%', aliases: ['hba1c', 'hemoglobina glikowana', 'hemoglobina glikowana hba1c'] },
  { key: 'chol', name: 'Cholesterol całkowity', unit: 'mg/dl', aliases: ['cholesterol calkowity', 'cholesterol', 'chol'] },
  { key: 'ldl', name: 'Cholesterol LDL', unit: 'mg/dl', aliases: ['ldl', 'cholesterol ldl', 'ldl cholesterol', 'cholesterol ldl c'] },
  { key: 'hdl', name: 'Cholesterol HDL', unit: 'mg/dl', aliases: ['hdl', 'cholesterol hdl', 'hdl cholesterol', 'cholesterol hdl c'] },
  { key: 'tg', name: 'Trójglicerydy', unit: 'mg/dl', aliases: ['trojglicerydy', 'tg', 'triglicerydy'] },
  { key: 'alt', name: 'ALT', unit: 'U/l', aliases: ['alt', 'aminotransferaza alaninowa', 'gpt'] },
  { key: 'ast', name: 'AST', unit: 'U/l', aliases: ['ast', 'aminotransferaza asparaginianowa', 'got'] },
  { key: 'crea', name: 'Kreatynina', unit: 'mg/dl', aliases: ['kreatynina', 'creatinine'] },
  { key: 'egfr', name: 'eGFR', unit: 'ml/min/1,73 m²', aliases: ['egfr', 'gfr'] },
  { key: 'tsh', name: 'TSH', unit: 'µIU/ml', aliases: ['tsh', 'tyreotropina'] },
  { key: 'ferr', name: 'Ferrytyna', unit: 'ng/ml', aliases: ['ferrytyna', 'ferritin'] },
  { key: 'vitd', name: 'Witamina D (25-OH)', unit: 'ng/ml', aliases: ['witamina d', '25 oh witamina d', '25 oh d', '25 ohd', 'witamina d3 25 oh'] },
  { key: 'b12', name: 'Witamina B12', unit: 'pg/ml', aliases: ['witamina b12', 'b12', 'cyjanokobalamina'] },
  { key: 'crp', name: 'CRP', unit: 'mg/l', aliases: ['crp', 'bialko c reaktywne'] },
  { key: 'uric', name: 'Kwas moczowy', unit: 'mg/dl', aliases: ['kwas moczowy', 'uric acid'] },
];

const normalizeName = (s: string) =>
  s.toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => ({ ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' })[c] ?? c)
    .replace(/\([^)]*\)/g, (m) => ` ${m.slice(1, -1)} `).replace(/[^a-z0-9]+/g, ' ').trim();

/** Dopasowanie nazwy z wyniku do znanego wskaźnika; tylko pełna zgodność, żeby np. „nie-HDL” nie trafiło w HDL. */
export const matchPreset = (name: string): Preset | null => {
  const n = normalizeName(name);
  return PRESETS.find((p) => p.aliases.includes(n) || normalizeName(p.name) === n) ?? null;
};

export const cleanLabel = (v: unknown, max: number): string =>
  typeof v === 'string' ? [...v].map((c) => (c.charCodeAt(0) < 32 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Liczba z tekstu lub liczby; "5,4" → 5.4; wartości typu "<0,5" są odrzucane. */
export const parseNumber = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(v) ? Number(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= BLOOD_LIMITS.value ? n : undefined;
};

/** Pojedynczy wskaźnik z niezaufanych danych (baza lub odpowiedź AI). null, gdy nie nadaje się do użycia. */
export const normalizeMarker = (raw: unknown): BloodMarker | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const value = parseNumber(r.value);
  const name = cleanLabel(r.name, BLOOD_LIMITS.name);
  if (value === undefined || value < 0 || !name) return null;
  const preset = typeof r.key === 'string' && PRESETS.some((p) => p.key === r.key) ? PRESETS.find((p) => p.key === r.key)! : matchPreset(name);
  const refLow = parseNumber(r.refLow);
  const refHigh = parseNumber(r.refHigh);
  const ok = refLow === undefined || refHigh === undefined || refLow <= refHigh;
  return {
    key: preset?.key ?? `custom:${normalizeName(name).slice(0, BLOOD_LIMITS.name)}`,
    name: preset?.name ?? name,
    value,
    unit: cleanLabel(r.unit, BLOOD_LIMITS.unit),
    ...(ok && refLow !== undefined ? { refLow } : {}),
    ...(ok && refHigh !== undefined ? { refHigh } : {}),
  };
};

const isRealDate = (s: string) => {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(s) : NaN;
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
};
export const isValidBloodDate = isRealDate;

/** Dokument z bazy → badanie; powtórzone wskaźniki w jednym badaniu są scalane (ostatni wygrywa). */
export const normalizeBloodTest = (id: string, raw: unknown): BloodTest | null => {
  if (!id.startsWith(BLOOD_PREFIX)) return null;
  const date = id.slice(BLOOD_PREFIX.length);
  if (!isRealDate(date)) return null;
  const list = Array.isArray((raw as { markers?: unknown } | undefined)?.markers) ? ((raw as { markers: unknown[] }).markers) : [];
  const byKey = new Map<string, BloodMarker>();
  for (const item of list.slice(0, BLOOD_LIMITS.markers)) {
    const m = normalizeMarker(item);
    if (m) byKey.set(m.key, m);
  }
  return byKey.size ? { date, markers: [...byKey.values()] } : null;
};

export const markerStatus = (m: Pick<BloodMarker, 'value' | 'refLow' | 'refHigh'>): MarkerStatus => {
  if (m.refLow !== undefined && m.value < m.refLow) return 'low';
  if (m.refHigh !== undefined && m.value > m.refHigh) return 'high';
  return m.refLow === undefined && m.refHigh === undefined ? 'unknown' : 'normal';
};

/** Wynik odczytu z PDF-a/zdjęcia: data (jeśli poprawna) i wskaźniki. Odpowiedź AI to dane niezaufane. */
export const parseExtraction = (raw: string, today: string): { date: string | null; markers: BloodMarker[]; skipped: number } => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim().replace(/^```(?:json)?/, '').replace(/```$/, '').trim());
  } catch {
    throw new Error('Nie udało się odczytać odpowiedzi AI. Spróbuj ponownie albo wpisz wartości ręcznie.');
  }
  const p = (parsed ?? {}) as { date?: unknown; results?: unknown };
  const results = Array.isArray(p.results) ? p.results.slice(0, BLOOD_LIMITS.markers) : [];
  const byKey = new Map<string, BloodMarker>();
  let skipped = 0;
  for (const item of results) {
    const m = normalizeMarker(item);
    if (m && !byKey.has(m.key)) byKey.set(m.key, m);
    else skipped += 1;
  }
  const date = typeof p.date === 'string' && isRealDate(p.date) && daysBetween(p.date, today) >= 0 ? p.date : null;
  return { date, markers: [...byKey.values()], skipped };
};

/** Serie jednego wskaźnika: tylko badania w tej samej jednostce co najnowsze (różne jednostki nie są porównywalne). */
export const markerSeries = (tests: BloodTest[], key: string) => {
  const points = tests.flatMap((t) => {
    const m = t.markers.find((x) => x.key === key);
    return m ? [{ date: t.date, ...m }] : [];
  });
  const unit = points[points.length - 1]?.unit;
  return points.filter((p) => p.unit === unit);
};

/** Opis dla modelu: najnowsze badanie, wartości poza zakresem laboratorium i zmiana względem poprzedniego. */
export const formatBloodContext = (tests: BloodTest[], today: string): string[] => {
  const sorted = [...tests].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  if (!latest) return [];
  const age = daysBetween(latest.date, today);
  const lines = [`Najnowsze badanie z ${latest.date} (${age} dni temu), wskaźników: ${latest.markers.length}`];
  const label = { low: 'PONIŻEJ normy', high: 'POWYŻEJ normy', normal: 'w normie', unknown: 'bez zakresu referencyjnego' } as const;
  for (const m of latest.markers.slice(0, 40)) {
    const prev = sorted.slice(0, -1).reverse().flatMap((t) => t.markers.filter((x) => x.key === m.key && x.unit === m.unit).map((x) => ({ ...x, date: t.date })))[0];
    const ref = m.refLow !== undefined || m.refHigh !== undefined ? `, norma lab.: ${m.refLow ?? '…'}–${m.refHigh ?? '…'}` : '';
    lines.push(`- ${m.name}: ${m.value} ${m.unit}${ref} → ${label[markerStatus(m)]}${prev ? `; poprzednio ${prev.value} (${prev.date})` : ''}`);
  }
  return lines;
};
