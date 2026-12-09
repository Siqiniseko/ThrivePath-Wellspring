import React, { useState, useEffect } from 'react';
import { X, Cpu, ShieldCheck, RefreshCw, AlertTriangle } from 'lucide-react';
import { fetchModelInfo } from '../lib/api.ts';

interface MLTransparencyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const LABEL: Record<string, string> = { Low: 'Low', Moderate: 'Medium', High: 'High' };
const FEATURE_LABEL: Record<string, string> = {
  studyHours: 'Study hours per day',
  classAttendance: 'Class attendance',
  examFrequency: 'Exam frequency',
  assignmentLoad: 'Assignment load',
  sleepHours: 'Sleep hours',
  physicalExercise: 'Physical exercise',
  screenTime: 'Screen time',
  socialMediaUse: 'Social media use',
  familySupport: 'Family support',
  peerPressure: 'Peer pressure',
  anxietyLevel: 'Anxiety level',
};
const pct = (v: number | undefined) => (typeof v === 'number' ? `${(v * 100).toFixed(1)}%` : '—');

/** Shows the trained model's dataset, method and held-out evaluation, loaded from the server. */
export const MLTransparencyModal: React.FC<MLTransparencyModalProps> = ({ isOpen, onClose }) => {
  const [m, setM] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && !m) {
      fetchModelInfo()
        .then(setM)
        .catch((e) => setError(e.message));
    }
  }, [isOpen, m]);

  if (!isOpen) return null;

  const test = m?.evaluation?.test;
  const labels: string[] = test?.confusion_matrix?.labels || [];
  const matrix: number[][] = test?.confusion_matrix?.matrix || [];
  const maxImp = Math.max(...((m?.feature_importance || []).map((f: any) => f.importance) as number[]), 1);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="ml-title">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-100 text-[#2563EB] flex items-center justify-center">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h2 id="ml-title" className="text-xl font-bold font-heading text-[#172033]">
                How the screening model works
              </h2>
              <p className="text-xs text-[#64748B]">{m ? `${m.model_name} · v${m.model_version}` : 'Loading…'}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-200/50">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-sm text-[#172033]">
          {error ? (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#DC2626]">{error}</div>
          ) : !m ? (
            <div className="py-12 text-center text-[#64748B]">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#2563EB]" />
            </div>
          ) : (
            <>
              <p className="text-xs leading-relaxed text-[#475569]">
                <strong>{m.algorithm}</strong>, trained on the {m.dataset.name}. It sorts answers into Low, Medium or High stress.
                It supports screening only: it does not diagnose and does not predict self-harm. Counsellors make all care decisions.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                {[
                  ['Records', m.dataset.total_samples, 'complete responses'],
                  ['Training set', m.dataset.train_samples, '80% stratified'],
                  ['Test set', m.dataset.test_samples, 'held out, never trained on'],
                  ['Test accuracy', pct(test?.accuracy), `macro F1 ${pct(test?.macro_f1)}`],
                ].map(([t, v, s]) => (
                  <div key={String(t)} className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-[#64748B]">{t}</div>
                    <div className="text-xl font-bold font-heading text-[#173B57]">{typeof v === 'number' ? v.toLocaleString() : v}</div>
                    <div className="text-[10px] text-[#64748B]">{s}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Per-class results on the test set</h3>
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-[#64748B]">
                      <tr>
                        <th className="p-2.5 text-left">Class</th>
                        <th className="p-2.5 text-right">Precision</th>
                        <th className="p-2.5 text-right">Recall</th>
                        <th className="p-2.5 text-right">F1-score</th>
                        <th className="p-2.5 text-right">Records</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {labels.map((c) => (
                        <tr key={c}>
                          <td className="p-2.5 font-semibold">{LABEL[c]}</td>
                          <td className="p-2.5 text-right tabular-nums">{pct(test.per_class[c].precision)}</td>
                          <td className="p-2.5 text-right tabular-nums">{pct(test.per_class[c].recall)}</td>
                          <td className="p-2.5 text-right tabular-nums">{pct(test.per_class[c].f1)}</td>
                          <td className="p-2.5 text-right tabular-nums">{test.per_class[c].support}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Confusion matrix (rows = actual, columns = predicted)</h3>
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-[#64748B]">
                      <tr>
                        <th className="p-2.5 text-left">Actual \ Predicted</th>
                        {labels.map((c) => (
                          <th key={c} className="p-2.5 text-center">
                            {LABEL[c]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {labels.map((r, i) => (
                        <tr key={r}>
                          <td className="p-2.5 font-semibold">{LABEL[r]}</td>
                          {labels.map((c, j) => (
                            <td
                              key={c}
                              className={`p-2.5 text-center tabular-nums ${
                                i === j ? 'bg-emerald-50 font-bold text-emerald-800' : matrix[i][j] > 0 ? 'text-amber-700' : 'text-slate-400'
                              }`}
                            >
                              {matrix[i][j]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Off-diagonal cells are mistakes. Missed High-stress students (false negatives) matter most for a screening tool, which is
                  why every result screen links to counselling and crisis support regardless of the outcome.
                </p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Algorithms compared (5-fold cross-validation on the training set)</h3>
                <div className="space-y-1.5">
                  {m.model_comparison.map((r: any, i: number) => (
                    <div key={r.model} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-50 border border-slate-200">
                      <span className={i === 0 ? 'font-bold' : ''}>{r.model}</span>
                      <span className="tabular-nums text-[#64748B]">
                        accuracy {pct(r.cv_accuracy)} · macro F1 {pct(r.cv_macro_f1)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">What influences the result most</h3>
                <div className="space-y-1.5">
                  {m.feature_importance.map((f: any) => (
                    <div key={f.feature} className="flex items-center gap-3 text-xs">
                      <span className="w-40 shrink-0">{FEATURE_LABEL[f.feature] || f.feature}</span>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${f.direction === 'protective' ? 'bg-[#16A34A]' : 'bg-[#F59E0B]'}`}
                          style={{ width: `${(f.importance / maxImp) * 100}%` }}
                        />
                      </div>
                      <span className={`w-24 text-right ${f.direction === 'protective' ? 'text-[#15803D]' : 'text-[#B45309]'}`}>{f.direction}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-1 text-xs">
                <div className="font-bold text-[#15803D] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> No target leakage
                </div>
                <p>
                  The dataset's Stress_Score column was excluded from the inputs because the Stress_Level label was derived from it. Data quality
                  checks found {m.dataset.quality_report.missing_values} missing values and {m.dataset.quality_report.duplicate_rows} duplicate rows.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-1 text-xs">
                <div className="font-bold text-[#B45309] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" /> Limitations
                </div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {m.limitations.map((l: string) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between text-xs text-[#64748B]">
          <span>
            Training script: <code>ml/train_model.py</code>
          </span>
          <button type="button" onClick={onClose} className="px-5 py-2 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
