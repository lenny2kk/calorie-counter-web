import { adminAuth, adminDb, json, secretMatches } from './_lib/firebaseAdmin.js';
import { fetchGarminDays } from './_lib/garmin.js';

export const config = { maxDuration: 60 };

const DAYS = 14;
const bearer = (request: Request) => request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
const isoDate = (time: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' }).format(time);

/** Pobiera ostatnie dni z Garmina i zapisuje je właścicielowi klucza. */
const sync = async () => {
  const apiKey = process.env.GARMIN_PERSONAL_API_KEY?.trim();
  const uid = process.env.GARMIN_OWNER_UID?.trim();
  if (!apiKey || !uid) return json(503, { error: 'Garmin nie jest skonfigurowany na serwerze.' });

  try {
    // Usuniętemu kontu nie tworzymy danych od nowa
    await adminAuth().getUser(uid);
    const now = Date.now();
    const days = await fetchGarminDays(apiKey, isoDate(now - (DAYS - 1) * 86_400_000), isoDate(now));
    const db = adminDb();
    const health = db.collection('users').doc(uid).collection('health');
    const batch = db.batch();
    for (const [date, garmin] of Object.entries(days)) batch.set(health.doc(date), { garmin }, { merge: true });
    // Konto mogło zostać usunięte w trakcie pobierania
    await adminAuth().getUser(uid);
    await batch.commit();
    return json(200, { days: Object.keys(days).length });
  } catch (err) {
    console.error('garmin-sync', err instanceof Error ? err.message : err);
    if ((err as { code?: string }).code === 'auth/user-not-found') {
      return json(503, { error: 'Konto z GARMIN_OWNER_UID nie istnieje.' });
    }
    return json(502, { error: 'Nie udało się pobrać danych z Garmina. Jeśli to się powtarza, sprawdź ważność klucza.' });
  }
};

/** Harmonogram Vercela (vercel.json) – wysyła CRON_SECRET. */
export async function GET(request: Request) {
  if (!secretMatches(bearer(request), process.env.CRON_SECRET)) return json(401, { error: 'Brak autoryzacji' });
  return sync();
}

/** Przycisk w aplikacji – tylko dla właściciela klucza. */
export async function POST(request: Request) {
  const idToken = bearer(request);
  if (!idToken) return json(401, { error: 'Brak autoryzacji' });
  let uid: string;
  try {
    uid = (await adminAuth().verifyIdToken(idToken)).uid;
  } catch {
    return json(401, { error: 'Sesja wygasła – zaloguj się ponownie.' });
  }
  const owner = process.env.GARMIN_OWNER_UID?.trim();
  // Przed konfiguracją pokazujemy zalogowanemu jego własne UID, żeby mógł je wpisać na Vercelu
  if (!owner) return json(503, { error: `Na Vercelu brakuje GARMIN_OWNER_UID. Twoje UID: ${uid}` });
  if (uid !== owner) return json(403, { error: 'Garmin jest podłączony do innego konta.' });
  return sync();
}
