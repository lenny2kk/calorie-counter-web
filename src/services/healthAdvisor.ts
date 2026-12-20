import { BASE_URL, cleanJsonResponse } from './dietitian';
import { formatHealthContext, type HealthContext } from '../utils/healthContext';

export type AreaStatus = 'good' | 'watch' | 'concern';

export interface HealthReport {
  summary: string;
  areas: { name: string; status: AreaStatus; comment: string }[];
  suggestions: string[];
  doctorNote: string;
  generatedAt: string;
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Odpowiedź modelu traktujemy jak niezaufane dane: tylko znane pola, ograniczone długości i liczby elementów. */
export const parseHealthReport = (raw: string, now = new Date()): HealthReport => {
  let parsed: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    parsed = JSON.parse(cleanJsonResponse(raw));
  } catch {
    throw new Error('Nie udało się zinterpretować odpowiedzi AI. Spróbuj ponownie.');
  }
  const statuses: AreaStatus[] = ['good', 'watch', 'concern'];
  const areas = (Array.isArray(parsed?.areas) ? parsed.areas : [])
    .slice(0, 8)
    .map((a: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
      name: text(a?.name, 60),
      status: statuses.includes(a?.status) ? a.status : 'watch',
      comment: text(a?.comment, 400),
    }))
    .filter((a: { name: string; comment: string }) => a.name && a.comment);
  const suggestions = (Array.isArray(parsed?.suggestions) ? parsed.suggestions : [])
    .slice(0, 5)
    .map((s: unknown) => text(s, 300))
    .filter(Boolean);
  const summary = text(parsed?.summary, 600);
  if (!summary && !areas.length) throw new Error('AI nie zwróciło analizy. Spróbuj ponownie.');
  return { summary, areas, suggestions, doctorNote: text(parsed?.doctor_note ?? parsed?.doctorNote, 400), generatedAt: now.toISOString() };
};

export async function fetchHealthReport(params: { apiKey: string; context: HealthContext }): Promise<HealthReport> {
  if (!params.apiKey) throw new Error('Brak klucza API Gemini! Skonfiguruj go w Ustawieniach.');

  const prompt = `Jesteś ostrożnym asystentem zdrowia w aplikacji do monitorowania stylu życia. Na podstawie danych z ostatnich 30 dni oceń wykresy i trendy użytkownika oraz daj praktyczne sugestie.

Zwróć wyłącznie surowy JSON (bez markdownu):
{
  "summary": "2–3 zdania: ogólny obraz, najważniejszy trend.",
  "areas": [ { "name": "np. Sen, Regeneracja (HRV i tętno), Stres, Samopoczucie, Ciśnienie, Aktywność, Waga i sylwetka", "status": "good | watch | concern", "comment": "1–2 zdania z konkretnymi liczbami z danych" } ],
  "suggestions": ["3–4 konkretne, możliwe do zrobienia w tym tygodniu działania, uporządkowane od najważniejszego"],
  "doctor_note": "pusty tekst, chyba że dane uzasadniają kontakt z lekarzem – wtedy jedno zdanie, co pokazać lekarzowi"
}

Zasady:
1. Opieraj się wyłącznie na podanych liczbach. Nie wymyślaj danych. Jeśli czegoś brakuje albo pomiarów jest mało (np. 1–3 w tygodniu), napisz to wprost i nie wyciągaj mocnych wniosków. Pomiń obszary bez danych.
2. To nie jest diagnoza. Nie stawiaj diagnoz, nie zalecaj leków ani suplementów, nie podawaj dawek.
3. Dane z zegarka są przybliżone. HRV i tętno porównuj tylko z własnym tłem użytkownika (ostatnie 7 dni vs poprzednie 7), nie z normami populacyjnymi. Pojedyncze wahania to normalna zmienność.
4. Związki między danymi (np. sen a stres) opisuj jako możliwe, nie jako udowodnione przyczyny.
5. W doctor_note wpisz kontakt z lekarzem tylko wtedy, gdy: ciśnienie domowe jest powtarzalnie od 135/85 albo którykolwiek pomiar od 180/120, WHO-5 jest poniżej progu, albo tętno spoczynkowe i HRV pogarszają się razem przez dłuższy czas. Przy pomiarze od 180/120 napisz, że wymaga to pilnego kontaktu z lekarzem.
6. Jeśli w danych jest profil zdrowotny: nie oceniaj leków ani nie zalecaj zmiany, odstawienia czy dawek. Możesz zauważyć, że lek lub choroba może wpływać na tętno, ciśnienie albo sen i że warto to omówić z lekarzem. Używki (papierosy, alkohol, kawa) uwzględniaj, gdy dane to wspierają (np. sen, HRV, tętno), rzeczowo i bez moralizowania.
7. Badania krwi: porównuj z zakresem laboratorium podanym w danych, nie z własnymi normami. Wynik poza zakresem opisz jako sygnał do omówienia z lekarzem, nie jako chorobę ani diagnozę. Zwróć uwagę na trend względem poprzedniego badania. Jeśli brakuje zakresu referencyjnego, powiedz, że nie da się ocenić wyniku. Badanie sprzed ponad roku wspomnij jako nieaktualne.
8. Pisz po polsku, życzliwie i konkretnie, bez straszenia i bez zawstydzania.

DANE:
${formatHealthContext(params.context)}`;

  const response = await fetch(BASE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': params.apiKey },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }),
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData?.error?.message || `Błąd serwera (${response.status})`);
  }
  const result = await response.json();
  const raw = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw new Error('Brak tekstu w odpowiedzi od Gemini API.');
  return parseHealthReport(raw);
}
