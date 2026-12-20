import { useEffect, useState } from 'react';
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { useCalorieTracker } from './useCalorieTracker';
import type { HealthReport } from '../services/healthAdvisor';
import { bloodDocId, normalizeBloodTest, type BloodTest } from '../utils/blood';
import { normalizeProfile, PROFILE_ID, type HealthProfile } from '../utils/healthProfile';
import { normalizeHealthDay, type BloodPressureReading, type HealthDay } from '../utils/health';

/** Dane zdrowotne: users/{uid}/health/{YYYY-MM-DD}, posortowane rosnąco po dacie. */
export const useHealth = () => {
  const { user } = useCalorieTracker();
  const [days, setDays] = useState<HealthDay[]>([]);
  const [analysis, setAnalysis] = useState<HealthReport | null>(null);
  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [bloodTests, setBloodTests] = useState<BloodTest[]>([]);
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
        setBloodTests(
          snap.docs
            .map((d) => normalizeBloodTest(d.id, d.data()))
            .filter((t): t is BloodTest => t !== null)
            .sort((a, b) => a.date.localeCompare(b.date)),
        );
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
    bloodTests,
    // bez merge: usunięty wskaźnik ma zniknąć z bazy
    saveBloodTest: async (test: BloodTest) => {
      if (!user || !db) throw new Error('Brak połączenia z bazą');
      await setDoc(doc(db, 'users', user.uid, 'health', bloodDocId(test.date)), JSON.parse(JSON.stringify({ markers: test.markers })));
    },
    deleteBloodTest: async (date: string) => {
      if (!user || !db) throw new Error('Brak połączenia z bazą');
      await deleteDoc(doc(db, 'users', user.uid, 'health', bloodDocId(date)));
    },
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
