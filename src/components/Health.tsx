import React, { useEffect, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { HeartPulse, Smile, Ruler, ClipboardList, Trash2, Watch } from 'lucide-react';
import { auth } from '../services/firebase';
import { useCalorieTracker, toLocalYYYYMMDD, parseLocalDate } from '../hooks/useCalorieTracker';
import { useHealth } from '../hooks/useHealth';
import { HealthAdvisor } from './HealthAdvisor';
import { HealthProfileCard } from './HealthProfileCard';
import { BloodCard } from './BloodCard';
import {
  MOOD_KEYS,
  LIMITS,
  who5Result,
  bpSummary,
  isBpElevated,
  isBpUrgent,
  isValidReading,
  waistRatio,
  daysBetween,
  rollingAverage,
  type Mood,
  type MoodKey,
  type HealthDay,
  type GarminDay,
} from '../utils/health';

const MOOD_LABELS: Record<MoodKey, { label: string; hint: string; color: string }> = {
  energy: { label: 'Energia', hint: '5 = dużo', color: '#f5b21f' },
  mood: { label: 'Nastrój', hint: '5 = bardzo dobry', color: '#34d399' },
  stress: { label: 'Stres', hint: '5 = bardzo duży', color: '#f87171' },
  sleep: { label: 'Sen', hint: '5 = bardzo dobry', color: '#60a5fa' },
};

// Polska wersja WHO-5 (© WHO, CC BY-NC-SA 3.0 IGO)
const WHO5_QUESTIONS = [
  'Czułam się wesoła / czułem się wesoły i w dobrym nastroju',
  'Czułam się spokojna i odprężona / czułem się spokojny i odprężony',
  'Czułam się aktywna i energiczna / czułem się aktywny i energiczny',
  'Budziłam się / budziłem się z uczuciem świeżości i wypoczęta / wypoczęty',
  'Moje życie codzienne było wypełnione interesującymi mnie sprawami',
];
const WHO5_ANSWERS = [
  [5, 'Cały czas'],
  [4, 'Prawie cały czas'],
  [3, 'Więcej niż połowę czasu'],
  [2, 'Mniej niż połowę czasu'],
  [1, 'Od czasu do czasu'],
  [0, 'Nigdy'],
] as const;

const card = 'glass-card rounded-3xl p-5 space-y-4';
const input =
  'w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500';
const primary =
  'w-full py-3 rounded-xl text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const muted = 'text-[11px] text-slate-500 leading-relaxed';

const toNumber = (v: string) => (v.trim() === '' ? NaN : Number(v.replace(',', '.')));
const fmtDate = (date: string) => parseLocalDate(date).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });

const Title: React.FC<{ Icon: React.FC<{ className?: string }>; children: React.ReactNode }> = ({ Icon, children }) => (
  <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
    <Icon className="w-5 h-5 text-emerald-400" />
    {children}
  </h2>
);

/** Zapis z blokadą przycisku i komunikatem o błędzie. */
const useSave = () => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      console.error('Błąd zapisu:', err);
      setError('Nie udało się zapisać. Sprawdź połączenie i spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  };
  return { saving, error, setError, run };
};

const ErrorText: React.FC<{ error: string | null }> = ({ error }) =>
  error ? <p className="text-xs text-red-400 font-semibold" role="alert">{error}</p> : null;

type Store = ReturnType<typeof useHealth>;

const MoodCard: React.FC<{ store: Store; date: string }> = ({ store, date }) => {
  const saved = store.days.find((d) => d.date === date)?.mood;
  const [draft, setDraft] = useState<Partial<Mood>>({});
  const value = { ...saved, ...draft };
  const complete = MOOD_KEYS.every((k) => value[k]);
  const { saving, error, run } = useSave();

  return (
    <section className={card}>
      <Title Icon={Smile}>Samopoczucie</Title>
      {MOOD_KEYS.map((key) => (
        <div key={key}>
          <p className="text-xs text-slate-300 mb-1">
            {MOOD_LABELS[key].label} <span className="text-slate-500">({MOOD_LABELS[key].hint})</span>
          </p>
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={MOOD_LABELS[key].label}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={value[key] === n}
                onClick={() => setDraft((d) => ({ ...d, [key]: n }))}
                className={`py-2 rounded-xl text-sm font-bold border cursor-pointer ${
                  value[key] === n ? 'bg-emerald-500 border-emerald-500 text-slate-950' : 'border-slate-800 text-slate-400'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      ))}
      <ErrorText error={error} />
      <button
        type="button"
        className={primary}
        disabled={saving || !complete || Object.keys(draft).length === 0}
        onClick={() => run(async () => {
          await store.saveDay(date, { mood: value as Mood });
          setDraft({});
        })}
      >
        {saving ? 'Zapisywanie…' : saved && Object.keys(draft).length === 0 ? 'Zapisane' : 'Zapisz'}
      </button>
    </section>
  );
};

const Who5Card: React.FC<{ store: Store; today: string }> = ({ store, today }) => {
  const last = [...store.days].reverse().find((d) => d.who5);
  const due = !last || daysBetween(last.date, today) >= 7;
  const [editing, setEditing] = useState(false);
  const [answers, setAnswers] = useState<(number | undefined)[]>([]);
  const complete = WHO5_QUESTIONS.every((_, i) => answers[i] !== undefined);
  const { saving, error, run } = useSave();
  const result = last?.who5 ? who5Result(last.who5) : null;

  return (
    <section className={card}>
      <Title Icon={ClipboardList}>Dobrostan (WHO-5)</Title>
      {result && last && (
        <div className="space-y-1.5">
          <p className="text-slate-100">
            <span className="font-display text-3xl font-extrabold">{result.score}</span>
            <span className="text-slate-500"> / 100 · {fmtDate(last.date)}</span>
          </p>
          {result.low ? (
            <p className="text-xs text-amber-300">
              Wynik wskazuje na słabe samopoczucie. Porozmawiaj z lekarzem lub psychologiem – warto zrobić test w kierunku depresji.
            </p>
          ) : result.weakItem && (
            <p className="text-xs text-amber-300">
              Któraś odpowiedź to 0 lub 1. Jeśli tak się utrzymuje, porozmawiaj z lekarzem lub psychologiem.
            </p>
          )}
        </div>
      )}
      {due || editing ? (
        <>
          <p className="text-xs text-slate-400">W ciągu ostatnich dwóch tygodni:</p>
          {WHO5_QUESTIONS.map((q, i) => (
            <label key={q} className="block">
              <span className="block text-xs text-slate-300 mb-1">{q}</span>
              <select
                className={input}
                value={answers[i] ?? ''}
                onChange={(e) => setAnswers((a) => {
                  const next = [...a];
                  next[i] = Number(e.target.value);
                  return next;
                })}
              >
                <option value="" disabled>Wybierz…</option>
                {WHO5_ANSWERS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </label>
          ))}
          <ErrorText error={error} />
          <button
            type="button"
            className={primary}
            disabled={saving || !complete}
            onClick={() => run(async () => {
              await store.saveDay(today, { who5: answers as number[] });
              setAnswers([]);
              setEditing(false);
            })}
          >
            {saving ? 'Zapisywanie…' : 'Zapisz ankietę'}
          </button>
        </>
      ) : (
        <button type="button" className="text-xs text-emerald-400 cursor-pointer" onClick={() => setEditing(true)}>
          Wypełnij ponownie (kolejna ankieta za {7 - daysBetween(last!.date, today)} dni)
        </button>
      )}
      <p className={muted}>WHO-5 © WHO, licencja CC BY-NC-SA 3.0 IGO. To przesiew, nie diagnoza.</p>
    </section>
  );
};

const WaistCard: React.FC<{ store: Store; date: string; today: string; height: number }> = ({ store, date, today, height }) => {
  const last = [...store.days].reverse().find((d) => d.waistCm);
  const ratio = last?.waistCm ? waistRatio(last.waistCm, height) : null;
  const [value, setValue] = useState('');
  const { saving, error, setError, run } = useSave();

  return (
    <form
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        const cm = Math.round(toNumber(value) * 10) / 10;
        const [min, max] = LIMITS.waist;
        if (!(cm >= min && cm <= max)) return setError(`Podaj obwód od ${min} do ${max} cm.`);
        run(async () => {
          await store.saveDay(date, { waistCm: cm });
          setValue('');
        });
      }}
    >
      <Title Icon={Ruler}>Obwód pasa</Title>
      {last && (
        <p className="text-sm text-slate-300">
          {last.waistCm} cm · {fmtDate(last.date)}
          {ratio !== null && (
            <span className={ratio >= 0.5 ? 'text-amber-300' : 'text-emerald-300'}>
              {' '}· pas/wzrost {(Math.floor(ratio * 100) / 100).toFixed(2).replace('.', ',')} {ratio >= 0.5 ? '(od 0,50 ryzyko rośnie)' : '(poniżej 0,50)'}
            </span>
          )}
        </p>
      )}
      {(!last || daysBetween(last.date, today) >= 28) && <p className="text-xs text-amber-300">Czas na pomiar.</p>}
      <input className={input} inputMode="decimal" aria-label="Obwód pasa w cm" placeholder="cm" value={value} onChange={(e) => setValue(e.target.value)} />
      <ErrorText error={error} />
      <button type="submit" className={primary} disabled={saving || !value.trim()}>{saving ? 'Zapisywanie…' : 'Zapisz obwód'}</button>
    </form>
  );
};

const PressureCard: React.FC<{ store: Store; date: string; today: string }> = ({ store, date, today }) => {
  const [period, setPeriod] = useState<'am' | 'pm'>(() => (new Date().getHours() < 14 ? 'am' : 'pm'));
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [pulse, setPulse] = useState('');
  const { saving, error, setError, run } = useSave();
  const summary = bpSummary(store.days);
  const readings = store.days.find((d) => d.date === date)?.bloodPressure ?? [];
  const urgent = store.days
    .filter((d) => d.date === date || daysBetween(d.date, today) <= 1)
    .some((d) => d.bloodPressure?.some((r) => isBpUrgent(r.sys, r.dia)));

  return (
    <form
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        const reading = {
          id: crypto.randomUUID(),
          period,
          sys: toNumber(sys),
          dia: toNumber(dia),
          ...(pulse.trim() ? { pulse: toNumber(pulse) } : {}),
        };
        if (!isValidReading(reading)) return setError('Sprawdź liczby: skurczowe musi być wyższe od rozkurczowego.');
        run(async () => {
          await store.addReading(date, reading);
          setSys('');
          setDia('');
          setPulse('');
        });
      }}
    >
      <Title Icon={HeartPulse}>Ciśnienie</Title>
      {urgent && (
        <p className="text-sm font-semibold text-red-400 border border-red-500/40 rounded-xl p-3" role="alert">
          Bardzo wysoki pomiar. Powtórz po kilku minutach i pilnie skontaktuj się z lekarzem. Przy bólu w klatce, duszności,
          zaburzeniach mowy lub widzenia dzwoń pod 112.
        </p>
      )}
      {summary ? (
        <p className="text-sm text-slate-300">
          Średnia: <span className="font-bold text-slate-100">{summary.sys}/{summary.dia}</span> ({fmtDate(summary.from)} – {fmtDate(summary.to)}, pomiarów: {summary.readings})
          {isBpElevated(summary.sys, summary.dia) && <span className="text-amber-300"> · podwyższone, pokaż lekarzowi</span>}
        </p>
      ) : (
        <p className="text-xs text-slate-500">Średnia pojawi się po pomiarach z co najmniej 2 dni (pierwszy dzień jest pomijany).</p>
      )}
      <div className="grid grid-cols-3 gap-2">
        <select className={`${input} col-span-3`} aria-label="Pora dnia" value={period} onChange={(e) => setPeriod(e.target.value as 'am' | 'pm')}>
          <option value="am">Rano</option>
          <option value="pm">Wieczorem</option>
        </select>
        <input className={input} inputMode="numeric" aria-label="Ciśnienie skurczowe" placeholder="skurcz." value={sys} onChange={(e) => setSys(e.target.value)} />
        <input className={input} inputMode="numeric" aria-label="Ciśnienie rozkurczowe" placeholder="rozk." value={dia} onChange={(e) => setDia(e.target.value)} />
        <input className={input} inputMode="numeric" aria-label="Tętno" placeholder="tętno" value={pulse} onChange={(e) => setPulse(e.target.value)} />
      </div>
      <ErrorText error={error} />
      <button type="submit" className={primary} disabled={saving || !sys.trim() || !dia.trim()}>{saving ? 'Zapisywanie…' : 'Dodaj pomiar'}</button>
      {readings.length > 0 && (
        <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800">
          {readings.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2 text-sm text-slate-300">
              <span className="flex-1">{r.period === 'am' ? 'Rano' : 'Wieczorem'}</span>
              <span className="tabular-nums">{r.sys}/{r.dia}{r.pulse ? ` · ${r.pulse}` : ''}</span>
              <button type="button" aria-label="Usuń pomiar" className="p-1 text-slate-600 hover:text-red-400 cursor-pointer" onClick={() => run(() => store.removeReading(date, r))}>
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className={muted}>Mierz na siedząco, po 5 minutach odpoczynku, po 2 pomiary rano i wieczorem przez 7 dni.</p>
    </form>
  );
};

const GarminCard: React.FC<{ days: HealthDay[] }> = ({ days }) => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Dane z jednego dnia bywają niepełne, więc każdą wartość bierzemy z ostatniego dnia, który ją ma
  const latest = (key: keyof GarminDay) => [...days].reverse().find((d) => d.garmin?.[key] !== undefined);
  const rows: [string, keyof GarminDay, (v: number) => string][] = [
    ['Sen', 'sleepSeconds', (v) => `${Math.floor(v / 3600)} h ${Math.floor((v % 3600) / 60)} min`],
    ['Ocena snu', 'sleepScore', (v) => `${v}/100`],
    ['HRV (noc)', 'hrv', (v) => `${v} ms`],
    ['Tętno spocz.', 'restingHr', (v) => `${v}/min`],
    ['Stres', 'stress', (v) => `${v}/100`],
    ['Body Battery (max)', 'bbMax', (v) => `${v}/100`],
    ['Kroki', 'steps', (v) => v.toLocaleString('pl-PL')],
  ];

  const refresh = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const token = await auth?.currentUser?.getIdToken();
      const res = await fetch('/api/garmin-sync', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      setMessage(res.ok ? `Pobrano dni: ${body.days}` : body.error ?? 'Nie udało się pobrać danych.');
    } catch {
      setMessage('Brak połączenia z serwerem.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={card}>
      <Title Icon={Watch}>Garmin</Title>
      <ul className="grid grid-cols-2 gap-2">
        {rows.map(([label, key, format]) => {
          const day = latest(key);
          return day && (
            <li key={key} className="rounded-xl border border-slate-800 px-3 py-2">
              <p className="text-[11px] text-slate-500">{label} · {fmtDate(day.date)}</p>
              <p className="text-base font-bold text-slate-100">{format(day.garmin![key]!)}</p>
            </li>
          );
        })}
      </ul>
      <button type="button" className={primary} disabled={busy} onClick={refresh}>
        {busy ? 'Pobieranie…' : 'Pobierz z Garmina'}
      </button>
      {message && <p className="text-xs text-slate-300 break-all" role="status">{message}</p>}
    </section>
  );
};

type Point = { date: string; [key: string]: number | string };

const fmtShort = (t: number) => new Date(t).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' });

const Chart: React.FC<{ title: string; data: Point[]; lines: { key: string; name: string; color: string }[] }> = ({ title, data, lines }) =>
  data.length === 0 ? null : (
    <div>
      <p className="text-xs font-semibold text-slate-400 mb-1">{title}</p>
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data.map((d) => ({ ...d, t: parseLocalDate(d.date).getTime() }))} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
            <CartesianGrid stroke="#2d2637" strokeDasharray="3 4" vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} fontSize={10} stroke="#5a5067" minTickGap={24} tickFormatter={fmtShort} />
            <YAxis fontSize={10} stroke="#5a5067" domain={['auto', 'auto']} />
            <Tooltip labelFormatter={(t) => fmtShort(Number(t))} contentStyle={{ backgroundColor: '#1f1a27', borderColor: '#2d2637', borderRadius: 12, fontSize: 12 }} />
            {lines.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
            {lines.map((l) => (
              <Line key={l.key} dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );

const Charts: React.FC<{ days: HealthDay[]; today: string }> = ({ days, today }) => {
  const [range, setRange] = useState(30);
  const inRange = (d: { date: string }) => daysBetween(d.date, today) < range;

  // Średnie liczymy z całej historii, a dopiero potem przycinamy do zakresu
  const moodDays = days.filter((d) => d.mood);
  const averages = MOOD_KEYS.map((k) => rollingAverage(moodDays.map((d) => ({ date: d.date, value: d.mood![k] }))));
  const mood: Point[] = moodDays
    .map((d, i) => ({ date: d.date, ...Object.fromEntries(MOOD_KEYS.map((k, j) => [k, averages[j][i].value])) }))
    .filter(inRange);
  const who5 = days.filter((d) => d.who5 && inRange(d)).map((d) => ({ date: d.date, score: who5Result(d.who5!).score }));
  const waist = days.filter((d) => d.waistCm && inRange(d)).map((d) => ({ date: d.date, cm: d.waistCm! }));
  const pressure = days.filter((d) => d.bloodPressure && inRange(d)).map((d) => {
    const avg = (key: 'sys' | 'dia') => Math.round(d.bloodPressure!.reduce((s, r) => s + r[key], 0) / d.bloodPressure!.length);
    return { date: d.date, sys: avg('sys'), dia: avg('dia') };
  });

  const garmin = (key: keyof GarminDay, scale = (v: number) => v) =>
    days.filter((d) => d.garmin?.[key] !== undefined && inRange(d)).map((d) => ({ date: d.date, v: scale(d.garmin![key]!) }));

  if (!days.length) return null;
  return (
    <section className={card}>
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-slate-100">Wykresy</h2>
        <div className="inline-flex rounded-full bg-slate-950/60 border border-slate-800 p-0.5" role="group" aria-label="Zakres wykresów">
          {[30, 90].map((r) => (
            <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}
              className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${range === r ? 'bg-slate-800 text-slate-100' : 'text-slate-500'}`}>
              {r} dni
            </button>
          ))}
        </div>
      </div>
      <Chart title="Samopoczucie (średnia z 7 dni)" data={mood} lines={MOOD_KEYS.map((k) => ({ key: k, name: MOOD_LABELS[k].label, color: MOOD_LABELS[k].color }))} />
      <Chart title="WHO-5" data={who5} lines={[{ key: 'score', name: 'WHO-5', color: '#34d399' }]} />
      <Chart title="Obwód pasa (cm)" data={waist} lines={[{ key: 'cm', name: 'Pas', color: '#f5b21f' }]} />
      <Chart title="Ciśnienie (średnia z dnia)" data={pressure} lines={[{ key: 'sys', name: 'Skurczowe', color: '#f87171' }, { key: 'dia', name: 'Rozkurczowe', color: '#60a5fa' }]} />
      <Chart title="Sen (godziny, Garmin)" data={garmin('sleepSeconds', (v) => Math.round(v / 360) / 10)} lines={[{ key: 'v', name: 'Sen', color: '#60a5fa' }]} />
      <Chart title="HRV w nocy (ms)" data={garmin('hrv')} lines={[{ key: 'v', name: 'HRV', color: '#34d399' }]} />
      <Chart title="Tętno spoczynkowe" data={garmin('restingHr')} lines={[{ key: 'v', name: 'Tętno', color: '#f87171' }]} />
      <Chart title="Stres (Garmin)" data={garmin('stress')} lines={[{ key: 'v', name: 'Stres', color: '#f5b21f' }]} />
      <Chart title="Kroki" data={garmin('steps')} lines={[{ key: 'v', name: 'Kroki', color: '#a095ad' }]} />
    </section>
  );
};

/** Dzisiejsza data, odświeżana po powrocie do aplikacji i co minutę. */
const useToday = () => {
  const [today, setToday] = useState(() => toLocalYYYYMMDD(new Date()));
  useEffect(() => {
    const update = () => setToday(toLocalYYYYMMDD(new Date()));
    const timer = window.setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return today;
};

export const Health: React.FC = () => {
  const { height } = useCalorieTracker();
  const store = useHealth();
  const today = useToday();
  // null = dzisiaj, dzięki temu po północy wpisy nie trafiają do poprzedniego dnia
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;

  if (store.loading) return <p className="py-24 text-center text-sm text-slate-500">Wczytywanie…</p>;
  if (store.loadError) {
    return <p className="py-24 text-center text-sm text-red-400" role="alert">Nie udało się wczytać danych zdrowotnych. Sprawdź połączenie i otwórz zakładkę ponownie.</p>;
  }

  return (
    <div className="space-y-4">
      <HealthProfileCard profile={store.profile} onSave={store.saveProfile} />
      <label className="block">
        <span className="block text-xs text-slate-500 mb-1">Dzień wpisu</span>
        <input type="date" className={input} value={date} max={today} onChange={(e) => e.target.value && setPicked(e.target.value < today ? e.target.value : null)} />
      </label>
      {/* key: zmiana dnia czyści niezapisane pola */}
      <MoodCard key={`mood-${date}`} store={store} date={date} />
      <Who5Card store={store} today={today} />
      <WaistCard key={`waist-${date}`} store={store} date={date} today={today} height={height} />
      <PressureCard key={`bp-${date}`} store={store} date={date} today={today} />
      <BloodCard store={store} today={today} />
      <GarminCard days={store.days} />
      <Charts days={store.days} today={today} />
      <HealthAdvisor days={store.days} today={today} report={store.analysis} profile={store.profile} bloodTests={store.bloodTests} onSave={store.saveAnalysis} />
    </div>
  );
};
