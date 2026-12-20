import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useCalorieTracker } from '../hooks/useCalorieTracker';
import { fetchHealthReport, type AreaStatus, type HealthReport } from '../services/healthAdvisor';
import { buildHealthContext } from '../utils/healthContext';
import type { HealthDay } from '../utils/health';
import type { HealthProfile } from '../utils/healthProfile';
import type { BloodTest } from '../utils/blood';

const STATUS: Record<AreaStatus, { label: string; style: string }> = {
  good: { label: 'W normie', style: 'bg-emerald-500/15 text-emerald-300' },
  watch: { label: 'Obserwuj', style: 'bg-amber-500/15 text-amber-300' },
  concern: { label: 'Zwróć uwagę', style: 'bg-red-500/15 text-red-300' },
};

/** Analiza wykresów zdrowia przez Gemini: ocena obszarów, sugestie, a przy niepokojących danych wskazówka o lekarzu. */
export const HealthAdvisor: React.FC<{
  days: HealthDay[];
  today: string;
  report: HealthReport | null;
  profile: HealthProfile | null;
  bloodTests: BloodTest[];
  onSave: (report: HealthReport) => Promise<void>;
}> = ({ days, today, report, profile, bloodTests, onSave }) => {
  const { apiKey, height, weightLog, historicalDays } = useCalorieTracker();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const context = buildHealthContext({ days, today, heightCm: height, weightLog, historicalDays, profile, bloodTests });
      if (context.daysWithData === 0 && context.bloodLines.length === 0) throw new Error('Za mało danych – wpisz samopoczucie albo pobierz dane z Garmina.');
      await onSave(await fetchHealthReport({ apiKey, context }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nie udało się wygenerować analizy.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass-card rounded-3xl p-5 space-y-4">
      <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
        <Sparkles className="w-5 h-5 text-emerald-400" />
        Analiza AI
      </h2>
      {report && (
        <div className="space-y-3">
          <p className="text-sm text-slate-200 leading-relaxed">{report.summary}</p>
          {report.areas.map((a) => (
            <div key={a.name} className="rounded-xl border border-slate-800 p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-100">{a.name}</p>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[a.status].style}`}>{STATUS[a.status].label}</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{a.comment}</p>
            </div>
          ))}
          {report.suggestions.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-400 mb-1">Co możesz zrobić</p>
              <ol className="list-decimal pl-5 space-y-1 text-sm text-slate-200">
                {report.suggestions.map((s) => <li key={s}>{s}</li>)}
              </ol>
            </div>
          )}
          {report.doctorNote && (
            <p className="text-sm text-amber-300 border border-amber-500/30 rounded-xl p-3">{report.doctorNote}</p>
          )}
          <p className="text-[11px] text-slate-500">
            Wygenerowano {new Date(report.generatedAt).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>
      )}
      {error && <p className="text-xs text-red-400 font-semibold" role="alert">{error}</p>}
      <button
        type="button"
        onClick={generate}
        disabled={busy}
        className="w-full py-3 rounded-xl text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {busy ? 'Analizuję…' : report ? 'Odśwież analizę' : 'Przeanalizuj moje dane'}
      </button>
      <p className="text-[11px] text-slate-500 leading-relaxed">
        Do analizy wysyłane są same liczby z ostatnich 30 dni i z ostatnich badań krwi (bez imienia i adresu e-mail) do Google Gemini. To nie jest porada medyczna ani diagnoza.
      </p>
    </section>
  );
};
