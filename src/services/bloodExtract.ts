import { BASE_URL } from './dietitian';
import { parseExtraction, type BloodMarker } from '../utils/blood';

export const EXTRACT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
export const EXTRACT_MAX_BYTES = 8 * 1024 * 1024;

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Nie udało się wczytać pliku.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(file);
  });

/** Odczytuje wyniki z PDF-a lub zdjęcia. Zwrócone wartości muszą zostać sprawdzone przez użytkownika przed zapisem. */
export async function extractBloodResults(params: { apiKey: string; file: File; today: string }): Promise<{ date: string | null; markers: BloodMarker[]; skipped: number }> {
  const { apiKey, file, today } = params;
  if (!apiKey) throw new Error('Brak klucza API Gemini! Skonfiguruj go w Ustawieniach.');
  if (!EXTRACT_TYPES.includes(file.type)) throw new Error('Obsługuję PDF oraz zdjęcia JPG, PNG i WebP.');
  if (file.size > EXTRACT_MAX_BYTES) throw new Error('Plik jest za duży (maksymalnie 8 MB).');

  const prompt = `Odczytaj wyniki badań laboratoryjnych krwi z załączonego dokumentu. Zwróć wyłącznie surowy JSON:
{"date": "RRRR-MM-DD data pobrania materiału albo pusty tekst, jeśli jej nie ma", "results": [{"name": "nazwa wskaźnika dokładnie jak w dokumencie", "value": "wartość liczbowa", "unit": "jednostka", "refLow": "dolna granica zakresu referencyjnego z dokumentu lub pusty tekst", "refHigh": "górna granica zakresu referencyjnego z dokumentu lub pusty tekst"}]}

Zasady:
1. Przepisuj liczby dokładnie, nic nie przeliczaj i nie zgaduj. Jeśli nie jesteś pewien wartości, pomiń wskaźnik.
2. Uwzględniaj tylko wyniki liczbowe. Pomiń wyniki opisowe i wartości typu "<0,5".
3. Zakres referencyjny podawaj tylko wtedy, gdy jest wprost w dokumencie. Dla zakresu "do 5" ustaw tylko refHigh.
4. Nie zwracaj imienia, nazwiska, PESEL-u, adresu ani żadnych innych danych osobowych.
5. Nie dodawaj komentarzy ani interpretacji.`;

  const response = await fetch(BASE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: file.type, data: await toBase64(file) } }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData?.error?.message || `Błąd serwera (${response.status})`);
  }
  const result = await response.json();
  const raw = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw new Error('Brak tekstu w odpowiedzi od Gemini API.');
  return parseExtraction(raw, today);
}
