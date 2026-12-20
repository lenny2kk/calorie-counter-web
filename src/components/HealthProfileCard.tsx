import React, { useState } from 'react';
import { Pill } from 'lucide-react';
import { PROFILE_LIMITS, SMOKING_LABELS, cleanText, hasProfileData, parseMedications, type HealthProfile, type Smoking } from '../utils/healthProfile';

const input = 'w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 placeholder-slate-600 focus:outline-none focus:border-emerald-500';
const primary = 'w-full py-3 rounded-xl text-sm font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const label = 'block text-xs text-slate-400 mb-1';

const toNum = (v: string): number | undefined => {
  const n = v.trim() === '' ? NaN : Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};

/** Ankieta zdrowotna: leki, używki, choroby. Pokazuje się na górze, dopóki nie zostanie wypełniona lub pominięta. */
export const HealthProfileCard: React.FC<{
  profile: HealthProfile | null;
  onSave: (profile: HealthProfile) => Promise<void>;
}> = ({ profile, onSave }) => {
  const filled = hasProfileData(profile);
  const skipped = profile?.skipped === true;
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [smoking, setSmoking] = useState<Smoking | ''>(profile?.smoking ?? '');
  const [cigarettes, setCigarettes] = useState(profile?.cigarettesPerDay?.toString() ?? '');
  const [alcohol, setAlcohol] = useState(profile?.alcoholPerWeek?.toString() ?? '');
  const [coffee, setCoffee] = useState(profile?.coffeePerDay?.toString() ?? '');
  const [medications, setMedications] = useState(profile?.medications.join('\n') ?? '');
  const [supplements, setSupplements] = useState(profile?.supplements ?? '');
  const [conditions, setConditions] = useState(profile?.conditions ?? '');
  const [other, setOther] = useState(profile?.otherSubstances ?? '');
  const [share, setShare] = useState(profile?.shareWithAi ?? true);

  const save = async (value: HealthProfile) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(value);
      setEditing(false);
    } catch (err) {
      console.error('Błąd zapisu profilu:', err);
      setError('Nie udało się zapisać. Sprawdź połączenie i spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    const out = (v: number | undefined, [min, max]: readonly number[]) => (v !== undefined && v >= min && v <= max ? v : undefined);
    const invalid = [
      [cigarettes, PROFILE_LIMITS.cigarettes],
      [alcohol, PROFILE_LIMITS.alcohol],
      [coffee, PROFILE_LIMITS.coffee],
    ].some(([v, r]) => (v as string).trim() !== '' && out(toNum(v as string), r as readonly number[]) === undefined);
    if (invalid) {
      setError('Sprawdź liczby: papierosy 0–100 dziennie, alkohol 0–200 porcji tygodniowo, kawa 0–30 dziennie.');
      return;
    }
    void save({
      skipped: false,
      smoking: smoking || undefined,
      cigarettesPerDay: smoking === 'current' ? out(toNum(cigarettes), PROFILE_LIMITS.cigarettes) : undefined,
      alcoholPerWeek: out(toNum(alcohol), PROFILE_LIMITS.alcohol),
      coffeePerDay: out(toNum(coffee), PROFILE_LIMITS.coffee),
      medications: parseMedications(medications),
      supplements: cleanText(supplements, PROFILE_LIMITS.text),
      conditions: cleanText(conditions, PROFILE_LIMITS.text),
      otherSubstances: cleanText(other, PROFILE_LIMITS.text),
      shareWithAi: share,
    });
  };

  if (!editing && (filled || skipped)) {
    return (
      <section className="glass-card rounded-3xl p-5 space-y-2">
        <h2 className="text-base font-bold text-slate-100 flex items-center gap-2"><Pill className="w-5 h-5 text-emerald-400" />Profil zdrowotny</h2>
        {filled ? (
          <p className="text-xs text-slate-400 leading-relaxed">
            {[
              profile.smoking && SMOKING_LABELS[profile.smoking],
              profile.alcoholPerWeek !== undefined && `alkohol: ${profile.alcoholPerWeek}/tydz.`,
              profile.medications.length > 0 && `leki: ${profile.medications.length}`,
              profile.conditions && 'choroby: wpisane',
              !profile.shareWithAi && 'poza analizą AI',
            ].filter(Boolean).join(' · ')}
          </p>
        ) : (
          <p className="text-xs text-slate-400">Ankieta pominięta. Analiza AI nie zna Twoich leków ani nałogów.</p>
        )}
        <button type="button" onClick={() => setEditing(true)} className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer">
          {filled ? 'Edytuj' : 'Uzupełnij teraz'}
        </button>
      </section>
    );
  }

  return (
    <section className="glass-card rounded-3xl p-5 space-y-4">
      <h2 className="text-base font-bold text-slate-100 flex items-center gap-2"><Pill className="w-5 h-5 text-emerald-400" />Ankieta zdrowotna</h2>
      <p className="text-[11px] text-slate-500 leading-relaxed">
        Dzięki niej analiza uwzględni, że np. lek wpływa na tętno albo kawa na sen. Wszystko jest dobrowolne i możesz to później zmienić.
      </p>

      <div>
        <span className={label}>Palenie</span>
        <select className={input} value={smoking} onChange={(e) => setSmoking(e.target.value as Smoking | '')}>
          <option value="">Nie podaję</option>
          {(Object.keys(SMOKING_LABELS) as Smoking[]).map((k) => <option key={k} value={k}>{SMOKING_LABELS[k]}</option>)}
        </select>
        {smoking === 'current' && (
          <input className={`${input} mt-2`} inputMode="numeric" placeholder="Papierosów dziennie" value={cigarettes} onChange={(e) => setCigarettes(e.target.value)} />
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label><span className={label}>Alkohol (porcji / tydzień)</span>
          <input className={input} inputMode="decimal" placeholder="np. 3" value={alcohol} onChange={(e) => setAlcohol(e.target.value)} />
        </label>
        <label><span className={label}>Kawa (filiżanek / dzień)</span>
          <input className={input} inputMode="decimal" placeholder="np. 2" value={coffee} onChange={(e) => setCoffee(e.target.value)} />
        </label>
      </div>
      <p className="text-[11px] text-slate-500 -mt-2">Porcja alkoholu to np. 0,5 l piwa, 150 ml wina albo 40 ml wódki.</p>

      <label className="block"><span className={label}>Inne używki (np. vape, woreczki nikotynowe, inne)</span>
        <input className={input} maxLength={PROFILE_LIMITS.text} value={other} onChange={(e) => setOther(e.target.value)} />
      </label>
      <label className="block"><span className={label}>Przyjmowane leki (jeden w linii, z dawką, jeśli chcesz)</span>
        <textarea className={`${input} min-h-20`} placeholder={'np. Euthyrox 50 µg\nMetformina 500 mg'} value={medications} onChange={(e) => setMedications(e.target.value)} />
      </label>
      <label className="block"><span className={label}>Suplementy</span>
        <input className={input} maxLength={PROFILE_LIMITS.text} value={supplements} onChange={(e) => setSupplements(e.target.value)} />
      </label>
      <label className="block"><span className={label}>Choroby przewlekłe</span>
        <input className={input} maxLength={PROFILE_LIMITS.text} value={conditions} onChange={(e) => setConditions(e.target.value)} />
      </label>

      <label className="flex items-start gap-2 text-xs text-slate-300 leading-relaxed cursor-pointer">
        <input type="checkbox" className="mt-0.5 accent-emerald-500" checked={share} onChange={(e) => setShare(e.target.checked)} />
        Uwzględniaj te dane w analizie AI (zostaną wysłane do Google Gemini razem z liczbami z wykresów, bez imienia i e-maila).
      </label>

      {error && <p className="text-xs text-red-400 font-semibold" role="alert">{error}</p>}
      <button type="button" className={primary} disabled={saving} onClick={submit}>{saving ? 'Zapisuję…' : 'Zapisz ankietę'}</button>
      <button
        type="button"
        disabled={saving}
        className="w-full text-xs font-semibold text-slate-500 hover:text-slate-300 cursor-pointer"
        onClick={() => (filled ? setEditing(false) : void save({ skipped: true, medications: [], supplements: '', conditions: '', otherSubstances: '', shareWithAi: true }))}
      >
        {filled ? 'Anuluj' : 'Pomiń na razie'}
      </button>
    </section>
  );
};
