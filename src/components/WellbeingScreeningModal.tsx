import React, { useEffect, useState } from 'react';
import type { DatasetScreeningInput, ScreeningRecord } from '../types/index.ts';
import { X, ArrowRight, ArrowLeft, Check, ShieldCheck, Loader2, Heart, Calendar, AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react';

interface WellbeingScreeningModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: DatasetScreeningInput) => Promise<ScreeningRecord>;
  onBookCounselling: () => void;
  onExploreResources: () => void;
  onOpenPrivacy?: () => void;
  onOpenCrisis?: () => void;
  onOpenMLInfo?: () => void;
  isRegistration?: boolean;
}

type Field = Exclude<keyof DatasetScreeningInput, 'feelingText'>;

interface Question {
  field: Field;
  question: string;
  options: { label: string; value: number }[];
}

interface Section {
  title: string;
  intro: string;
  questions: Question[];
}

/**
 * Questionnaire grouped into the four domains used in the research paper.
 * Each answer maps to a value on the scale of the training dataset.
 */
const SECTIONS: Section[] = [
  {
    title: 'Personal well-being',
    intro: 'Think about the last two weeks.',
    questions: [
      {
        field: 'sleepHours',
        question: 'How many hours do you usually sleep at night?',
        options: [
          { label: 'Less than 5 hours', value: 4.5 },
          { label: '5 to 6 hours', value: 5.5 },
          { label: '6 to 7 hours', value: 6.5 },
          { label: '7 to 8 hours', value: 7.5 },
          { label: 'More than 8 hours', value: 8.5 },
        ],
      },
      {
        field: 'anxietyLevel',
        question: 'How often have you felt nervous, anxious or unable to stop worrying?',
        options: [
          { label: 'Rarely or never', value: 2 },
          { label: 'Some days', value: 4 },
          { label: 'More than half the days', value: 6 },
          { label: 'Nearly every day', value: 8 },
        ],
      },
      {
        field: 'physicalExercise',
        question: 'Do you do some physical activity (walking, sport, gym) most weeks?',
        options: [
          { label: 'Yes', value: 1 },
          { label: 'No', value: 0 },
        ],
      },
    ],
  },
  {
    title: 'Academic and campus life',
    intro: 'About your studies this term.',
    questions: [
      {
        field: 'studyHours',
        question: 'On a typical day, how many hours do you spend studying outside lectures?',
        options: [
          { label: 'Less than 3 hours', value: 2.5 },
          { label: '3 to 5 hours', value: 4 },
          { label: '5 to 7 hours', value: 6 },
          { label: '7 to 9 hours', value: 8 },
          { label: 'More than 9 hours', value: 10 },
        ],
      },
      {
        field: 'classAttendance',
        question: 'How many of your classes have you been able to attend?',
        options: [
          { label: 'Almost all (90% or more)', value: 95 },
          { label: 'Most (75–90%)', value: 82 },
          { label: 'About two-thirds (60–75%)', value: 68 },
          { label: 'Less than 60%', value: 52 },
        ],
      },
      {
        field: 'examFrequency',
        question: 'How often do you have tests or exams at the moment?',
        options: [
          { label: 'Rarely', value: 2 },
          { label: 'Every few weeks', value: 4 },
          { label: 'Most weeks', value: 6 },
          { label: 'Every week or more', value: 8 },
        ],
      },
      {
        field: 'assignmentLoad',
        question: 'How would you describe your assignment and project load?',
        options: [
          { label: 'Light', value: 2 },
          { label: 'Manageable', value: 4 },
          { label: 'Heavy', value: 6 },
          { label: 'Overwhelming', value: 8 },
        ],
      },
    ],
  },
  {
    title: 'Daily environment',
    intro: 'About your daily routine.',
    questions: [
      {
        field: 'screenTime',
        question: 'How many hours a day do you spend on screens (phone, laptop, TV) in total?',
        options: [
          { label: 'Less than 3 hours', value: 2.5 },
          { label: '3 to 5 hours', value: 4 },
          { label: '5 to 7 hours', value: 6 },
          { label: '7 to 9 hours', value: 8 },
          { label: 'More than 9 hours', value: 10 },
        ],
      },
      {
        field: 'socialMediaUse',
        question: 'How much of that time is on social media?',
        options: [
          { label: 'Less than 1 hour', value: 0.8 },
          { label: '1 to 3 hours', value: 2 },
          { label: '3 to 5 hours', value: 4 },
          { label: 'More than 5 hours', value: 6 },
        ],
      },
    ],
  },
  {
    title: 'Social well-being',
    intro: 'About the people around you.',
    questions: [
      {
        field: 'familySupport',
        question: 'How supported do you feel by your family or the people close to you?',
        options: [
          { label: 'Very little support', value: 2 },
          { label: 'Some support', value: 4 },
          { label: 'Good support', value: 6 },
          { label: 'Strong, reliable support', value: 8 },
        ],
      },
      {
        field: 'peerPressure',
        question: 'How much pressure do you feel to keep up with or compare yourself to other students?',
        options: [
          { label: 'Not at all', value: 2 },
          { label: 'A little', value: 4 },
          { label: 'Quite a lot', value: 6 },
          { label: 'Very much', value: 8 },
        ],
      },
    ],
  },
];

const ALL_FIELDS = SECTIONS.flatMap((s) => s.questions.map((q) => q.field));

const BAND_UI: Record<string, { label: string; cls: string; text: string }> = {
  low: {
    label: 'LOW STRESS INDICATOR',
    cls: 'bg-emerald-100 text-[#15803D] border-emerald-200',
    text: 'Your responses do not currently suggest a high level of stress. You can still use any university support at any time.',
  },
  moderate: {
    label: 'MEDIUM STRESS INDICATOR',
    cls: 'bg-amber-100 text-[#B45309] border-amber-200',
    text: 'Your responses suggest you may be under some pressure. Support is available, and talking to someone early can help.',
  },
  high: {
    label: 'HIGH STRESS INDICATOR',
    cls: 'bg-rose-100 text-[#B91C1C] border-rose-200',
    text: 'Your responses suggest you are under a lot of pressure right now. We recommend talking to a university counsellor. You do not have to manage this alone.',
  },
  neutral: {
    label: 'CHECK-IN RECORDED',
    cls: 'bg-blue-100 text-[#1D4ED8] border-blue-200',
    text: 'Your responses were recorded, but an automatic result is not available right now. All support services remain open to you.',
  },
};

export const WellbeingScreeningModal: React.FC<WellbeingScreeningModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  onBookCounselling,
  onExploreResources,
  onOpenPrivacy,
  onOpenCrisis,
  onOpenMLInfo,
  isRegistration,
}) => {
  const [sectionIndex, setSectionIndex] = useState(0);
  const [answers, setAnswers] = useState<Partial<Record<Field, number>>>({});
  const [note, setNote] = useState('');
  const [stage, setStage] = useState<'intro' | 'questions' | 'note' | 'processing' | 'result'>('intro');
  const [record, setRecord] = useState<ScreeningRecord | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStage('intro');
      setSectionIndex(0);
      setAnswers({});
      setNote('');
      setRecord(null);
      setSubmitError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const section = SECTIONS[sectionIndex];
  const sectionComplete = section.questions.every((q) => answers[q.field] !== undefined);
  const answeredCount = ALL_FIELDS.filter((f) => answers[f] !== undefined).length;

  const submit = async () => {
    setStage('processing');
    setSubmitError(null);
    const payload = {
      ...Object.fromEntries(ALL_FIELDS.map((f) => [f, answers[f]])),
      physicalExercise: answers.physicalExercise === 1,
      feelingText: note.trim() || undefined,
    } as DatasetScreeningInput;
    try {
      const [rec] = await Promise.all([onSubmit(payload), new Promise((r) => setTimeout(r, 900))]);
      setRecord(rec);
      setStage('result');
    } catch (err: any) {
      setSubmitError(err?.message || 'Your answers could not be submitted.');
      setStage('note');
    }
  };

  const band = BAND_UI[record?.stressBand || 'neutral'];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" role="dialog" aria-modal="true" aria-label="Well-being check">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-[#F8FAFC]">
          <span className="text-xs font-semibold text-[#173B57] uppercase tracking-wider">
            {isRegistration ? 'Registration · Well-being check (optional)' : 'Well-being check'}
          </span>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-lg text-[#64748B] hover:text-[#172033] hover:bg-slate-200/60">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Crisis link is reachable at every stage */}
        {onOpenCrisis && stage !== 'result' && (
          <div className="px-6 py-2 bg-rose-50/70 border-b border-rose-100 text-[11px] text-rose-900 flex items-center justify-between">
            <span>Need help right now?</span>
            <button type="button" onClick={onOpenCrisis} className="font-semibold text-[#DC2626] hover:underline">
              24-hour crisis line 0800 567 567 →
            </button>
          </div>
        )}

        {stage === 'intro' && (
          <div className="p-6 sm:p-8 overflow-y-auto space-y-5">
            <div>
              <h2 className="text-2xl font-bold font-heading text-[#172033]">Well-being check</h2>
              <p className="text-sm text-[#64748B] mt-1">11 short questions in four parts. It takes about 3 minutes.</p>
            </div>
            <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-100 space-y-2 text-xs text-[#172033] leading-relaxed">
              <div className="font-bold text-[#173B57] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#2563EB]" /> Before you start
              </div>
              <ul className="list-disc pl-4 space-y-1">
                <li>This is a screening tool that estimates your stress level as Low, Medium or High. It is not a diagnosis.</li>
                <li>A machine-learning model trained on 3,000 student responses makes the estimate. A counsellor, not the model, decides on any care.</li>
                <li>Your answers are confidential. Only you and a counsellor you book with can see them.</li>
                <li>Taking part is voluntary and never affects your registration or academic record.</li>
              </ul>
              <div className="flex gap-4 pt-1">
                {onOpenPrivacy && (
                  <button type="button" onClick={onOpenPrivacy} className="font-semibold text-[#2563EB] hover:underline">
                    Privacy & safety
                  </button>
                )}
                {onOpenMLInfo && (
                  <button type="button" onClick={onOpenMLInfo} className="font-semibold text-[#2563EB] hover:underline">
                    How the model works
                  </button>
                )}
              </div>
            </div>
            <div className="flex justify-between items-center pt-2">
              <button type="button" onClick={onClose} className="text-xs text-[#64748B] hover:text-[#172033]">
                {isRegistration ? 'Skip for now' : 'Not now'}
              </button>
              <button
                type="button"
                onClick={() => setStage('questions')}
                className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl flex items-center gap-1.5"
              >
                Start <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {stage === 'questions' && (
          <div className="p-6 sm:p-8 overflow-y-auto space-y-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[#64748B]">
                <span className="text-[#173B57]">
                  Part {sectionIndex + 1} of {SECTIONS.length}: {section.title}
                </span>
                <span>
                  {answeredCount}/{ALL_FIELDS.length} answered
                </span>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                <div className="bg-[#2563EB] h-full rounded-full transition-all duration-300" style={{ width: `${(answeredCount / ALL_FIELDS.length) * 100}%` }} />
              </div>
              <p className="text-xs text-[#64748B]">{section.intro}</p>
            </div>

            {section.questions.map((q) => (
              <fieldset key={q.field} className="space-y-2">
                <legend className="text-sm font-bold text-[#172033] mb-2 leading-snug">{q.question}</legend>
                <div className={`grid gap-2 ${q.options.length === 2 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  {q.options.map((opt) => {
                    const selected = answers[q.field] === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setAnswers((a) => ({ ...a, [q.field]: opt.value }))}
                        className={`text-left px-3.5 py-2.5 rounded-xl border text-sm transition-all flex items-center justify-between gap-2 ${
                          selected
                            ? 'border-[#2563EB] bg-blue-50/70 text-[#173B57] ring-1 ring-[#2563EB] font-semibold'
                            : 'border-slate-200 bg-white text-[#172033] hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {selected && <Check className="w-4 h-4 text-[#2563EB] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}

            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => (sectionIndex === 0 ? setStage('intro') : setSectionIndex((i) => i - 1))}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-[#172033] hover:bg-slate-50 flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
              <button
                type="button"
                disabled={!sectionComplete}
                onClick={() => (sectionIndex < SECTIONS.length - 1 ? setSectionIndex((i) => i + 1) : setStage('note'))}
                className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl flex items-center gap-1.5"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {stage === 'note' && (
          <div className="p-6 sm:p-8 overflow-y-auto space-y-5">
            <div>
              <h3 className="text-lg font-bold font-heading text-[#172033]">Anything else on your mind?</h3>
              <p className="text-xs text-[#64748B] mt-1">Optional. This is only shared with a counsellor if you book a session.</p>
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              maxLength={2000}
              placeholder="e.g. worried about upcoming tests and money for transport…"
              className="w-full text-sm p-3.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2563EB] text-[#172033]"
            />
            {submitError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#DC2626]">
                {submitError} Your answers are still here, so you can try again.
              </div>
            )}
            <div className="pt-2 flex items-center justify-between border-t border-slate-100">
              <button
                type="button"
                onClick={() => setStage('questions')}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-[#172033] hover:bg-slate-50 flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
              <button type="button" onClick={submit} className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl">
                See my result
              </button>
            </div>
          </div>
        )}

        {stage === 'processing' && (
          <div className="p-12 text-center space-y-4">
            <Loader2 className="w-8 h-8 animate-spin text-[#2563EB] mx-auto" />
            <h3 className="text-lg font-bold font-heading text-[#172033]">Reviewing your responses…</h3>
          </div>
        )}

        {stage === 'result' && record && (
          <div className="p-6 sm:p-8 overflow-y-auto space-y-5">
            {record.safetyFlag && (
              <div role="alert" className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 space-y-2 text-sm text-rose-950">
                <div className="font-bold text-[#B91C1C] flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5" /> You mentioned something that worries us
                </div>
                <p className="text-xs leading-relaxed">
                  If you are thinking about harming yourself, please reach out now. Call the free 24-hour SADAG Suicide Crisis Line on{' '}
                  <a href="tel:0800567567" className="font-bold underline">0800 567 567</a> or, in an emergency,{' '}
                  <a href="tel:10111" className="font-bold underline">10111</a>.
                </p>
                {onOpenCrisis && (
                  <button type="button" onClick={onOpenCrisis} className="px-4 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-semibold">
                    See all crisis contacts
                  </button>
                )}
              </div>
            )}

            <div className="text-center space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Your screening result</div>
              <div className={`inline-block px-4 py-1.5 rounded-full text-sm font-bold border ${band.cls}`}>{band.label}</div>
              <p className="text-sm text-[#172033] max-w-md mx-auto leading-relaxed">{band.text}</p>
              {typeof record.previousScoreDelta === 'number' && (
                <p className="text-xs text-[#64748B] flex items-center justify-center gap-1">
                  {record.previousScoreDelta <= 0 ? (
                    <TrendingDown className="w-4 h-4 text-[#16A34A]" />
                  ) : (
                    <TrendingUp className="w-4 h-4 text-[#DC2626]" />
                  )}
                  Stress index {record.previousScoreDelta <= 0 ? 'down' : 'up'} {Math.abs(record.previousScoreDelta)} points since your last check-in
                </p>
              )}
            </div>

            {record.contributingFactors && record.contributingFactors.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-[#B45309]">Adding to your stress</div>
                  {record.contributingFactors.filter((f) => f.impact === 'elevating').length ? (
                    record.contributingFactors
                      .filter((f) => f.impact === 'elevating')
                      .map((f) => <div key={f.feature}>• {f.description}</div>)
                  ) : (
                    <div className="text-[#64748B]">Nothing stood out.</div>
                  )}
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="font-bold text-[#15803D]">Helping you cope</div>
                  {record.contributingFactors.filter((f) => f.impact === 'protective').length ? (
                    record.contributingFactors
                      .filter((f) => f.impact === 'protective')
                      .map((f) => <div key={f.feature}>• {f.description}</div>)
                  ) : (
                    <div className="text-[#64748B]">Nothing stood out.</div>
                  )}
                </div>
              </div>
            )}

            {record.aiAnalysis?.actionItems?.length > 0 && (
              <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-100 text-xs space-y-1">
                <div className="font-bold text-[#173B57]">Suggested next steps</div>
                {record.aiAnalysis.actionItems.map((a) => (
                  <div key={a}>• {a}</div>
                ))}
              </div>
            )}

            <div className="space-y-2.5 max-w-md mx-auto">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBookCounselling();
                }}
                className="w-full py-3 px-6 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2"
              >
                <Calendar className="w-4 h-4" /> Book counselling
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onExploreResources();
                }}
                className="w-full py-3 px-6 bg-slate-100 hover:bg-slate-200/80 text-[#172033] text-sm font-semibold rounded-xl flex items-center justify-center gap-2"
              >
                <Heart className="w-4 h-4" /> Explore support resources
              </button>
              <button type="button" onClick={onClose} className="w-full py-2.5 text-xs font-medium text-[#64748B] hover:text-[#172033]">
                {isRegistration ? 'Finish registration' : 'Done'}
              </button>
            </div>

            <p className="pt-3 border-t border-slate-100 text-center text-[11px] text-[#64748B] leading-relaxed">
              This result is a screening indicator based on your answers, not a medical diagnosis. You can contact a university
              counsellor regardless of your result.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
