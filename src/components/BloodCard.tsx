import React, { useState } from 'react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';
import { Droplet, Trash2, FileUp } from 'lucide-react';
import { useCalorieTracker } from '../hooks/useCalorieTracker';
import type { useHealth } from '../hooks/useHealth';
import { extractBloodResults, EXTRACT_MAX_BYTES, EXTRACT_TYPES } from '../services/bloodExtract';
import {
  BLOOD_LIMITS, PRESETS, isValidBloodDate, markerSeries, markerStatus, normalizeMarker, parseNumber,
  type BloodMarker, type BloodTest, type MarkerStatus,
} from '../utils/blood';
import { daysBetween } from '../utils/health';

type Store = ReturnType<typeof useHealth>;

const input = 'w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-sm text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500';
const primary = 'w-full py-3 rounded-xl text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const secondary = 'w-full py-3 rounded-xl text-sm font-semibold border border-slate-700 text-slate-200 hover:border-emerald-500 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

const STATUS: Record<MarkerStatus, { label: string; style: string }> = {
  low: { label: 'niżej', style: 'text-sky-300 bg-sky-500/15' },
  high: { label: 'wyżej', style: 'text-red-300 bg-red-500/15' },
  normal: { label: 'w normie', style: 'text-emerald-300 bg-emerald-500/15' },
  unknown: { label: 'brak normy', style: 'text-slate-400 bg-slate-500/15' },
};

interface Row { id: string; key: string; name: string; unit: string; value: string; refLow: string; refHigh: string }
let rowSeq = 0;
const newRow = (r: Partial<Row> = {}): Row => ({ id: `r${rowSeq++}`, key: '', name: '', unit: '', value: '', refLow: '', refHigh: '', ...r });
const presetRows = () => PRESETS.map((p) => newRow({ key: p.key, name: p.name, unit: p.unit }));
const fromMarker = (m: BloodMarker): Partial<Row> => ({
  key: m.key, name: m.name, unit: m.unit, value: String(m.value),
  refLow: m.refLow === undefined ? '' : String(m.refLow), refHigh: m.refHigh === undefined ? '' : String(m.refHigh),
});

/** Wiersze formularza: znane wskaźniki zawsze na liście, wartości z badania lub odczytu wypełniają odpowiednie wiersze. */
const rowsFor = (markers: BloodMarker[]): Row[] => {
  const rows = presetRows();
  const extra: Row[] = [];
  for (const m of markers) {
    const row = rows.find((r) => r.key === m.key);
    if (row) Object.assign(row, fromMarker(m));
    else extra.push(newRow(fromMarker(m)));
  }
  return [...rows, ...extra];
};

const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });

export const BloodCard: React.FC<{ store: Store; today: string }> = ({ store, today }) => {
  const { apiKey } = useCalorieTracker();
  const tests = store.bloodTests;
  const [form, setForm] = useState<{ date: string; rows: Row[]; note: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [chartKey, setChartKey] = useState('');

  const latest = tests[tests.length - 1];
  const keys = [...new Map(tests.flatMap((t) => t.markers).map((m) => [m.key, m.name])).entries()];
  const selected = keys.some(([k]) => k === chartKey) ? chartKey : (keys[0]?.[0] ?? '');
  const series = selected ? markerSeries(tests, selected) : [];
  const last = series[series.length - 1];

  const start = (test?: BloodTest) => {
    setError(null);
    setForm({ date: test?.date ?? today, rows: rowsFor(test?.markers ?? []), note: null });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const out = await extractBloodResults({ apiKey, file, today });
      if (!out.markers.length) throw new Error('Nie znalazłem wyników liczbowych w tym pliku. Wpisz wartości ręcznie.');
      setForm({
        date: out.date ?? today,
        rows: rowsFor(out.markers),
        note: `Odczytano ${out.markers.length} wskaźników${out.skipped ? `, pominięto ${out.skipped}` : ''}${out.date ? '' : '. Nie znalazłem daty, ustaw ją sam'}. Sprawdź każdą wartość z papierowym wynikiem, zanim zapiszesz.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się odczytać pliku.');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!form) return;
    if (!isValidBloodDate(form.date) || daysBetween(form.date, today) < 0) {
      setError('Podaj poprawną datę badania (nie z przyszłości).');
      return;
    }
    const markers: BloodMarker[] = [];
    for (const r of form.rows) {
      if (r.value.trim() === '') continue;
      const m = normalizeMarker({ key: r.key, name: r.name, value: parseNumber(r.value), unit: r.unit, refLow: parseNumber(r.refLow), refHigh: parseNumber(r.refHigh) });
      if (!m) {
        setError(`Popraw wiersz „${r.name || 'bez nazwy'}”: potrzebna nazwa i wartość liczbowa (np. 5,4).`);
        return;
      }
      markers.push(m);
    }
    if (!markers.length) {
      setError('Wpisz przynajmniej jedną wartość.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await store.saveBloodTest({ date: form.date, markers });
      setForm(null);
    } catch (err) {
      console.error('Błąd zapisu badania krwi:', err);
      setError('Nie udało się zapisać. Sprawdź połączenie i spróbuj ponownie.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (date: string) => {
    if (!window.confirm(`Usunąć badanie z ${fmtDate(date)}?`)) return;
    try {
      await store.deleteBloodTest(date);
    } catch (err) {
      console.error('Błąd usuwania badania:', err);
      setError('Nie udało się usunąć badania.');
    }
  };

  const setRow = (id: string, patch: Partial<Row>) => setForm((f) => (f ? { ...f, rows: f.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) } : f));

  return (
    <section className="glass-card rounded-3xl p-5 space-y-4">
      <h2 className="text-base font-bold text-slate-100 flex items-center gap-2"><Droplet className="w-5 h-5 text-emerald-400" />Badania krwi</h2>

      {!form && (
        <>
          {latest ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-400">Ostatnie badanie: {fmtDate(latest.date)}{daysBetween(latest.date, today) > 365 ? ' (starsze niż rok)' : ''}</p>
              <ul className="divide-y divide-slate-800/70">
                {latest.markers.map((m) => {
                  const s = markerStatus(m);
                  return (
                    <li key={m.key} className="py-1.5 flex items-center justify-between gap-2 text-sm">
                      <span className="text-slate-300">{m.name}</span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-slate-100 font-semibold">{m.value} <span className="text-[11px] text-slate-500 font-normal">{m.unit}</span></span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[s].style}`}>{STATUS[s].label}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="text-[11px] text-slate-500 leading-relaxed">Normy pochodzą z Twojego laboratorium. „Wyżej” i „niżej” to sygnał do omówienia z lekarzem, nie diagnoza.</p>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Dodaj wyniki, a pokażę trendy i uwzględnię je w analizie AI.</p>
          )}

          {keys.length > 0 && series.length > 1 && last && (
            <div className="space-y-2">
              <select className={input} value={selected} onChange={(e) => setChartKey(e.target.value)} aria-label="Wskaźnik na wykresie">
                {keys.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              </select>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series.map((p) => ({ x: p.date.slice(2), v: p.value }))} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                    <XAxis dataKey="x" tick={{ fill: '#64748b', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} domain={['auto', 'auto']} />
                    <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12 }} />
                    {last.refHigh !== undefined && <ReferenceLine y={last.refHigh} stroke="#ef4444" strokeDasharray="4 4" />}
                    {last.refLow !== undefined && <ReferenceLine y={last.refLow} stroke="#38bdf8" strokeDasharray="4 4" />}
                    <Line type="monotone" dataKey="v" name={`${last.name} (${last.unit})`} stroke="#34d399" strokeWidth={2} dot />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[11px] text-slate-500">Linie przerywane: zakres z ostatniego badania. Porównuję tylko wyniki w tej samej jednostce.</p>
            </div>
          )}

          {tests.length > 0 && (
            <ul className="space-y-1">
              {[...tests].reverse().map((t) => (
                <li key={t.date} className="flex items-center justify-between text-xs text-slate-400">
                  <button type="button" className="hover:text-emerald-300 cursor-pointer" onClick={() => start(t)}>{fmtDate(t.date)} · {t.markers.length} wskaźników · edytuj</button>
                  <button type="button" aria-label={`Usuń badanie z ${fmtDate(t.date)}`} className="p-1 text-slate-600 hover:text-red-400 cursor-pointer" onClick={() => remove(t.date)}><Trash2 className="w-4 h-4" /></button>
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-xl border border-slate-800 p-3 space-y-2">
            <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5"><FileUp className="w-4 h-4" />Odczyt z PDF-a lub zdjęcia</p>
            <p className="text-[11px] text-amber-300/90 leading-relaxed">
              Cały plik zostanie wysłany do Google Gemini razem z danymi osobowymi z nagłówka wyniku (imię, PESEL, adres). Jeśli to Ci przeszkadza, przytnij zdjęcie do tabeli z wynikami albo wpisz wartości ręcznie.
            </p>
            <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox" className="mt-0.5 accent-emerald-500" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              Rozumiem i zgadzam się wysłać ten plik do Google Gemini.
            </label>
            <label className={`${secondary} block text-center ${!consent || busy ? 'opacity-40 pointer-events-none' : ''}`}>
              {busy ? 'Odczytuję…' : 'Wybierz plik z wynikami'}
              <input
                type="file"
                className="sr-only"
                accept={EXTRACT_TYPES.join(',')}
                disabled={!consent || busy}
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void onFile(f); }}
              />
            </label>
            <p className="text-[11px] text-slate-500">PDF, JPG, PNG lub WebP, do {EXTRACT_MAX_BYTES / 1024 / 1024} MB.</p>
          </div>
          <button type="button" className={primary} onClick={() => start()}>Wpisz wyniki ręcznie</button>
        </>
      )}

      {form && (
        <div className="space-y-3">
          {form.note && <p className="text-xs text-amber-300 border border-amber-500/30 rounded-xl p-3 leading-relaxed">{form.note}</p>}
          <label className="block">
            <span className="block text-xs text-slate-500 mb-1">Data pobrania krwi</span>
            <input type="date" className={input} value={form.date} max={today} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </label>
          <p className="text-[11px] text-slate-500">Wypełnij tylko te wskaźniki, które masz w wyniku. Zakres z laboratorium (od–do) pozwala ocenić, czy wynik jest w normie.</p>
          <div className="space-y-2">
            {form.rows.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-800 p-2 space-y-1.5">
                {r.key === '' || r.key.startsWith('custom:') ? (
                  <input className={input} placeholder="Nazwa wskaźnika" aria-label="Nazwa wskaźnika" maxLength={BLOOD_LIMITS.name} value={r.name} onChange={(e) => setRow(r.id, { name: e.target.value })} />
                ) : (
                  <p className="text-xs font-semibold text-slate-300">{r.name}</p>
                )}
                <div className="grid grid-cols-4 gap-1.5">
                  <input className={input} inputMode="decimal" placeholder="Wynik" aria-label={`Wynik: ${r.name}`} value={r.value} onChange={(e) => setRow(r.id, { value: e.target.value })} />
                  <input className={input} placeholder="Jedn." aria-label={`Jednostka: ${r.name}`} maxLength={BLOOD_LIMITS.unit} value={r.unit} onChange={(e) => setRow(r.id, { unit: e.target.value })} />
                  <input className={input} inputMode="decimal" placeholder="Norma od" aria-label={`Norma od: ${r.name}`} value={r.refLow} onChange={(e) => setRow(r.id, { refLow: e.target.value })} />
                  <input className={input} inputMode="decimal" placeholder="do" aria-label={`Norma do: ${r.name}`} value={r.refHigh} onChange={(e) => setRow(r.id, { refHigh: e.target.value })} />
                </div>
              </div>
            ))}
          </div>
          <button type="button" className={secondary} onClick={() => setForm({ ...form, rows: [...form.rows, newRow()] })}>Dodaj własny wskaźnik</button>
          <button type="button" className={primary} disabled={busy} onClick={save}>{busy ? 'Zapisuję…' : 'Zapisz badanie'}</button>
          <button type="button" className="w-full text-xs font-semibold text-slate-500 hover:text-slate-300 cursor-pointer" onClick={() => { setForm(null); setError(null); }}>Anuluj</button>
        </div>
      )}
      {error && <p className="text-xs text-red-400 font-semibold" role="alert">{error}</p>}
    </section>
  );
};
