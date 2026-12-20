import { useEffect, useState } from 'react';
import { arrayRemove, arrayUnion, collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { useCalorieTracker } from './useCalorieTracker';
import type { HealthReport } from '../services/healthAdvisor';
import { normalizeProfile, PROFILE_ID, type HealthProfile } from '../utils/healthProfile';
import { normalizeHealthDay, type BloodPressureReading, type HealthDay } from '../utils/health';

/** Dane zdrowotne: users/{uid}/health/{YYYY-MM-DD}, posortowane rosnąco po dacie. */
export const useHealth = () => {
  const { user } = useCalorieTracker();
  const [days, setDays] = useState<HealthDay[]>([]);
  const [analysis, setAnalysis] = useState<HealthReport | null>(null);
  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!user || !db) return;
    return onSnapshot(
      collection(db, 'users', user.uid, 'health'),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeHealthDay(d.id, d.data()))
          .filter((d): d is HealthDay => d !== null)
          .sort((a, b) => a.date.localeCompare(b.date));
        setDays(list);
        // Ostatnia analiza AI leży w tej samej kolekcji (id „analysis”), więc kasuje się razem z resztą danych
        const saved = snap.docs.find((d) => d.id === 'analysis')?.data();
        setAnalysis(saved && typeof saved.summary === 'string' ? (saved as HealthReport) : null);
        setProfile(normalizeProfile(snap.docs.find((d) => d.id === PROFILE_ID)?.data()));
        setLoading(false);
        setLoadError(false);
      },
      (err) => {
        console.error('Błąd odczytu danych zdrowotnych:', err);
        setLoadError(true);
        setLoading(false);
      },
    );
  }, [user]);

  const write = async (date: string, data: Record<string, unknown>) => {
    if (!user || !db) throw new Error('Brak połączenia z bazą');
    await setDoc(doc(db, 'users', user.uid, 'health', date), data, { merge: true });
  };

  return {
    days,
    analysis,
    profile,
    // bez merge: usunięty lek ma zniknąć z bazy
    saveProfile: async (value: HealthProfile) => {
      if (!user || !db) throw new Error('Brak połączenia z bazą');
      await setDoc(doc(db, 'users', user.uid, 'health', PROFILE_ID), JSON.parse(JSON.stringify(value)));
    },
    saveAnalysis: (report: HealthReport) => write('analysis', { ...report }),
    loading,
    loadError,
    saveDay: (date: string, data: Partial<Omit<HealthDay, 'date' | 'bloodPressure'>>) => write(date, data),
    addReading: (date: string, reading: BloodPressureReading) => write(date, { bloodPressure: arrayUnion(reading) }),
    removeReading: (date: string, reading: BloodPressureReading) => write(date, { bloodPressure: arrayRemove(reading) }),
  };
};
