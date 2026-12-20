export type Smoking = 'never' | 'former' | 'current';

/** Jednorazowa ankieta: leki, używki, choroby. Zapisana w users/{uid}/health/profile. */
export interface HealthProfile {
  /** true = użytkownik pominął ankietę (nie pytamy ponownie, ale można ją uzupełnić) */
  skipped: boolean;
  smoking?: Smoking;
  cigarettesPerDay?: number;
  alcoholPerWeek?: number;
  coffeePerDay?: number;
  medications: string[];
  supplements: string;
  conditions: string;
  otherSubstances: string;
  /** zgoda na wysyłanie tych danych do Gemini w analizie AI */
  shareWithAi: boolean;
}

export const PROFILE_ID = 'profile';
export const PROFILE_LIMITS = { medications: 15, medicationLength: 80, text: 300, cigarettes: [0, 100], alcohol: [0, 200], coffee: [0, 30] } as const;

const SMOKING: Smoking[] = ['never', 'former', 'current'];
export const SMOKING_LABELS: Record<Smoking, string> = { never: 'Nigdy nie paliłem/am', former: 'Paliłem/am, rzuciłem/am', current: 'Palę' };

/** Jedna linia tekstu bez znaków sterujących, przycięta do limitu. */
export const cleanText = (v: unknown, max: number): string =>
  typeof v === 'string'
    ? [...v].map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('').replace(/\s+/g, ' ').trim().slice(0, max)
    : '';

const num = (v: unknown, [min, max]: readonly [number, number] | readonly number[]): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;

export const parseMedications = (v: unknown): string[] => {
  const items = Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : [];
  const out: string[] = [];
  for (const item of items) {
    const name = cleanText(item, PROFILE_LIMITS.medicationLength);
    if (name && !out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name);
    if (out.length >= PROFILE_LIMITS.medications) break;
  }
  return out;
};

/** Dokument z bazy → poprawny profil; błędne pola są pomijane. null, gdy dokument nie istnieje. */
export const normalizeProfile = (raw: unknown): HealthProfile | null => {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  const smoking = SMOKING.includes(d.smoking as Smoking) ? (d.smoking as Smoking) : undefined;
  return {
    skipped: d.skipped === true,
    smoking,
    cigarettesPerDay: smoking === 'current' ? num(d.cigarettesPerDay, PROFILE_LIMITS.cigarettes) : undefined,
    alcoholPerWeek: num(d.alcoholPerWeek, PROFILE_LIMITS.alcohol),
    coffeePerDay: num(d.coffeePerDay, PROFILE_LIMITS.coffee),
    medications: parseMedications(d.medications),
    supplements: cleanText(d.supplements, PROFILE_LIMITS.text),
    conditions: cleanText(d.conditions, PROFILE_LIMITS.text),
    otherSubstances: cleanText(d.otherSubstances, PROFILE_LIMITS.text),
    shareWithAi: d.shareWithAi !== false,
  };
};

/** Czy użytkownik cokolwiek wpisał. */
export const hasProfileData = (p: HealthProfile | null): p is HealthProfile =>
  !!p && !p.skipped && (p.smoking !== undefined || p.alcoholPerWeek !== undefined || p.coffeePerDay !== undefined || p.medications.length > 0 || !!p.supplements || !!p.conditions || !!p.otherSubstances);

/** Opis dla modelu, tylko gdy użytkownik zgodził się na przekazanie danych. */
export const formatProfile = (p: HealthProfile | null): string[] => {
  if (!hasProfileData(p) || !p.shareWithAi) return [];
  const lines: string[] = [];
  if (p.smoking) lines.push(`- Palenie: ${SMOKING_LABELS[p.smoking]}${p.smoking === 'current' && p.cigarettesPerDay !== undefined ? `, ${p.cigarettesPerDay} papierosów dziennie` : ''}`);
  if (p.alcoholPerWeek !== undefined) lines.push(`- Alkohol: ${p.alcoholPerWeek} standardowych porcji tygodniowo`);
  if (p.coffeePerDay !== undefined) lines.push(`- Kawa: ${p.coffeePerDay} filiżanek dziennie`);
  if (p.otherSubstances) lines.push(`- Inne używki (wpisane przez użytkownika): ${p.otherSubstances}`);
  if (p.conditions) lines.push(`- Choroby przewlekłe (wpisane przez użytkownika): ${p.conditions}`);
  if (p.medications.length) lines.push(`- Przyjmowane leki (wpisane przez użytkownika): ${p.medications.join('; ')}`);
  if (p.supplements) lines.push(`- Suplementy (wpisane przez użytkownika): ${p.supplements}`);
  return lines;
};
