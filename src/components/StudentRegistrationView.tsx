import React, { useEffect, useState } from 'react';
import type { StudentProfile } from '../types/index.ts';
import { ShieldCheck, CheckCircle2, ArrowRight } from 'lucide-react';

interface StudentRegistrationViewProps {
  student: StudentProfile;
  onSave: (updates: Partial<StudentProfile>) => Promise<void>;
  onCompleteRegistration: () => Promise<void>;
  onProceedToScreening: () => void;
}

const FACULTIES = [
  'Engineering & the Built Environment',
  'Health Sciences',
  'Commerce & Law',
  'Humanities & Social Sciences',
  'Science & Computing',
  'Education',
];

const input = 'w-full text-sm p-2.5 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2563EB] bg-white';

export const StudentRegistrationView: React.FC<StudentRegistrationViewProps> = ({ student, onSave, onCompleteRegistration, onProceedToScreening }) => {
  const [form, setForm] = useState(student);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => setForm(student), [student]);

  const dirty = JSON.stringify(form) !== JSON.stringify(student);
  const done = student.registrationStatus === 'completed';

  const run = async (fn: () => Promise<void>, ok: string) => {
    try {
      setSaving(true);
      setMessage(null);
      await fn();
      setMessage({ ok: true, text: ok });
    } catch (err: any) {
      setMessage({ ok: false, text: err?.message || 'Could not save.' });
    } finally {
      setSaving(false);
    }
  };

  const save = () =>
    run(
      () =>
        onSave({
          fullName: form.fullName,
          studentId: form.studentId,
          faculty: form.faculty,
          program: form.program,
          yearOfStudy: form.yearOfStudy,
          residentialStatus: form.residentialStatus,
          preferredPronouns: form.preferredPronouns,
          emergencyContact: form.emergencyContact,
        }),
      'Your details have been saved.'
    );

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="bg-[#0B3B2C] text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-emerald-300 text-xs font-semibold uppercase tracking-wider mb-1">Registration {student.registrationProgressPercent}%</div>
          <h1 className="text-2xl font-bold font-heading">{done ? 'Registration complete' : 'Complete your registration'}</h1>
          <p className="text-xs text-emerald-100/90 mt-1 max-w-2xl leading-relaxed">
            Registration includes an optional, confidential well-being check. Whether you take it, skip it, or what your result
            is never affects your registration or academic record.
          </p>
        </div>
        {done ? (
          <span className="flex items-center gap-2 text-sm font-semibold text-emerald-200 shrink-0">
            <CheckCircle2 className="w-5 h-5" /> Completed
          </span>
        ) : (
          <div className="flex gap-2 shrink-0">
            <button type="button" onClick={onProceedToScreening} className="px-4 py-2.5 bg-white text-[#0B3B2C] font-bold text-xs rounded-lg flex items-center gap-1.5">
              Take well-being check <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={saving || dirty}
              title={dirty ? 'Save your changes first' : undefined}
              onClick={() => run(onCompleteRegistration, 'Registration completed.')}
              className="px-4 py-2.5 bg-emerald-700 text-white font-bold text-xs rounded-lg disabled:opacity-50"
            >
              Skip check & finish
            </button>
          </div>
        )}
      </div>

      {message && (
        <div className={`p-3 rounded-xl border text-xs ${message.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-[#DC2626]'}`}>
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h2 className="text-base font-bold font-heading text-[#172033]">Student details</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="space-y-1 block">
              <span className="text-xs font-semibold">Full name</span>
              <input className={input} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-semibold">Student number</span>
              <input className={input} value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })} />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-semibold">Faculty</span>
              <select className={input} value={form.faculty} onChange={(e) => setForm({ ...form, faculty: e.target.value })}>
                {!FACULTIES.includes(form.faculty) && <option value={form.faculty}>{form.faculty || 'Choose…'}</option>}
                {FACULTIES.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-semibold">Degree programme</span>
              <input className={input} value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value })} />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-semibold">Year of study</span>
              <select className={input} value={form.yearOfStudy} onChange={(e) => setForm({ ...form, yearOfStudy: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((y) => (
                  <option key={y} value={y}>
                    {y === 5 ? 'Postgraduate' : `Year ${y}`}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-semibold">Residence</span>
              <select
                className={input}
                value={form.residentialStatus}
                onChange={(e) => setForm({ ...form, residentialStatus: e.target.value as StudentProfile['residentialStatus'] })}
              >
                <option value="on_campus">On campus / residence</option>
                <option value="off_campus_commuter">Off campus (commuting)</option>
                <option value="international">International student</option>
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-semibold">Pronouns (optional)</span>
              <input className={input} value={form.preferredPronouns} onChange={(e) => setForm({ ...form, preferredPronouns: e.target.value })} />
            </label>
            <label className="space-y-1 block">
              <span className="text-xs font-semibold">Email</span>
              <input className={`${input} bg-slate-50`} value={form.email} disabled />
            </label>
          </div>

          <h3 className="text-sm font-bold text-[#172033] pt-2">Emergency contact</h3>
          <div className="grid sm:grid-cols-3 gap-4">
            {(['name', 'relationship', 'phone'] as const).map((k) => (
              <label key={k} className="space-y-1 block">
                <span className="text-xs font-semibold capitalize">{k}</span>
                <input
                  className={input}
                  value={form.emergencyContact?.[k] || ''}
                  onChange={(e) => setForm({ ...form, emergencyContact: { ...form.emergencyContact, [k]: e.target.value } })}
                />
              </label>
            ))}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={!dirty || saving}
              onClick={save}
              className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl"
            >
              {saving ? 'Saving…' : 'Save details'}
            </button>
          </div>
        </div>

        <div className="bg-slate-50 rounded-2xl border border-slate-200 p-6 space-y-3 text-xs text-slate-600">
          <div className="flex items-center gap-2 text-[#0B3B2C]">
            <ShieldCheck className="w-5 h-5" />
            <h4 className="text-sm font-bold text-[#172033]">Your privacy</h4>
          </div>
          <p>
            Health information is <strong>special personal information</strong> under South Africa's Protection of Personal Information
            Act (POPIA). This platform protects it as follows:
          </p>
          <ul className="space-y-2 list-disc pl-4">
            <li>Screening is voluntary and never blocks or affects registration.</li>
            <li>Only you and a counsellor you book with can see your screening results.</li>
            <li>Administrators only see aggregated numbers, with small groups hidden.</li>
            <li>The model gives a screening indicator, not a diagnosis. Counsellors make all care decisions.</li>
          </ul>
          <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-400">
            Screening consent: {student.consent?.screeningConsent ? 'given' : 'not given'} · Registered {new Date(student.registeredAt).toLocaleDateString('en-GB')}
          </div>
        </div>
      </div>
    </div>
  );
};
