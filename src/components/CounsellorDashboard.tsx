import React, { useMemo, useState } from 'react';
import type { Appointment, ScreeningRecord, UserAccount } from '../types/index.ts';
import { Lock, UserCheck, UserX, FileText, CalendarPlus, Star, AlertTriangle, X } from 'lucide-react';

interface CounsellorDashboardProps {
  appointments: Appointment[];
  screenings: ScreeningRecord[];
  currentUser: UserAccount | null;
  onRecordAttendance: (id: string, status: 'attended' | 'no_show') => Promise<void>;
  onSaveNotes: (id: string, notes: { counsellorSessionNotes: string; followUpRecommended: string; rescreeningRequested: boolean }) => Promise<void>;
  onBookFollowUp: (apt: Appointment) => void;
  onReschedule: (apt: Appointment) => void;
  onCancel: (id: string) => Promise<void>;
}

const BAND: Record<string, { label: string; cls: string }> = {
  low: { label: 'Low', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  moderate: { label: 'Medium', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  high: { label: 'High', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  neutral: { label: 'Not screened', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const STATUS: Record<string, { label: string; cls: string }> = {
  booked: { label: 'Upcoming', cls: 'bg-slate-100 text-[#172033] border-slate-200' },
  rescheduled: { label: 'Rescheduled', cls: 'bg-blue-100 text-[#1D4ED8] border-blue-200' },
  attended: { label: 'Attended', cls: 'bg-emerald-100 text-[#15803D] border-emerald-200' },
  no_show: { label: 'No-show', cls: 'bg-amber-100 text-[#B45309] border-amber-200' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const sastDay = (iso: string) => new Date(new Date(iso).getTime() + 2 * 3600 * 1000).toISOString().slice(0, 10);

export const CounsellorDashboard: React.FC<CounsellorDashboardProps> = ({
  appointments,
  screenings,
  currentUser,
  onRecordAttendance,
  onSaveNotes,
  onBookFollowUp,
  onReschedule,
  onCancel,
}) => {
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [notes, setNotes] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [rescreen, setRescreen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'upcoming' | 'needs_action' | 'past'>('upcoming');

  const now = Date.now();
  const today = sastDay(new Date().toISOString());
  const isUpcoming = (a: Appointment) => a.status === 'booked' || a.status === 'rescheduled';
  const needsAttendance = (a: Appointment) => isUpcoming(a) && new Date(a.dateTime).getTime() <= now + 60 * 60 * 1000;

  const lists = useMemo(
    () => ({
      upcoming: appointments.filter((a) => isUpcoming(a) && !needsAttendance(a)),
      needs_action: appointments.filter(needsAttendance),
      past: appointments.filter((a) => !isUpcoming(a)).sort((a, b) => b.dateTime.localeCompare(a.dateTime)),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appointments]
  );

  const todayCount = appointments.filter((a) => isUpcoming(a) && sastDay(a.dateTime) === today).length;
  const followUps = appointments.filter((a) => a.followUpOf && isUpcoming(a)).length;
  const noShows = appointments.filter((a) => a.status === 'no_show').length;
  const ratings = appointments.filter((a) => a.rating);
  const avgRating = ratings.length ? (ratings.reduce((n, a) => n + (a.rating || 0), 0) / ratings.length).toFixed(1) : '—';

  const latestFor = (studentId: string) => screenings.find((s) => s.studentId === studentId);

  const act = async (key: string, fn: () => Promise<void>) => {
    try {
      setBusy(key);
      setError(null);
      await fn();
    } catch (err: any) {
      setError(err?.message || 'Action failed.');
    } finally {
      setBusy(null);
    }
  };

  const openNotes = (a: Appointment) => {
    setSelected(a);
    setNotes(a.counsellorSessionNotes || '');
    setFollowUp(a.followUpRecommended || '');
    setRescreen(Boolean(a.rescreeningRequested));
    setError(null);
  };

  const list = lists[filter];
  const selectedScreenings = selected ? screenings.filter((s) => s.studentId === selected.studentId) : [];

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold font-heading text-[#172033]">Hello, {currentUser?.fullName || 'Counsellor'}</h1>
        <p className="text-sm text-[#64748B] mt-1">Your counselling appointments, attendance and follow-ups.</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          ['Today', todayCount, 'sessions booked today', 'text-[#173B57]'],
          ['Needs attendance', lists.needs_action.length, 'past sessions to record', 'text-[#DC2626]'],
          ['Follow-ups', followUps, 'upcoming follow-up sessions', 'text-[#2563EB]'],
          ['Student rating', avgRating, `${ratings.length} feedback responses`, 'text-[#16A34A]'],
        ].map(([title, value, sub, cls]) => (
          <div key={String(title)} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
            <div className="text-xs font-bold uppercase tracking-wider text-[#64748B]">{title}</div>
            <div className={`text-3xl font-bold font-heading ${cls}`}>{value}</div>
            <div className="text-xs text-[#64748B] pt-1">{sub}</div>
          </div>
        ))}
      </div>
      {noShows > 0 && <p className="text-xs text-[#64748B] -mt-4">{noShows} missed session(s) recorded. Consider reaching out to those students.</p>}

      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#DC2626]">{error}</div>}

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex gap-1.5" role="tablist">
            {(
              [
                ['upcoming', `Upcoming (${lists.upcoming.length})`],
                ['needs_action', `Record attendance (${lists.needs_action.length})`],
                ['past', `Past (${lists.past.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={filter === key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${filter === key ? 'bg-[#173B57] text-white' : 'bg-slate-100 text-[#172033] hover:bg-slate-200'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
            <Lock className="w-3.5 h-3.5 text-[#16A34A]" /> Only your own students are shown
          </div>
        </div>

        {list.length === 0 ? (
          <p className="text-sm text-[#64748B] py-6 text-center">Nothing here right now.</p>
        ) : (
          <div className="space-y-3">
            {list.map((apt) => {
              const latest = latestFor(apt.studentId);
              const band = BAND[latest?.stressBand || apt.stressBand || 'neutral'];
              const status = STATUS[apt.status];
              return (
                <div key={apt.id} className="p-4 rounded-xl border border-slate-200 bg-[#F8FAFC] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-[#173B57]">
                        {apt.formattedDate} · {apt.formattedTime} ·{' '}
                        {apt.modality === 'video' ? 'Video' : apt.modality === 'walk_and_talk' ? 'Walk & talk' : 'In person'}
                      </div>
                      <div className="text-sm font-bold text-[#172033] flex items-center gap-2 flex-wrap">
                        {apt.studentName}
                        <span className={`text-[10px] px-2 py-0.5 rounded-full border ${band.cls}`}>Stress: {band.label}</span>
                        {latest?.safetyFlag && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full border bg-rose-600 text-white border-rose-700 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Safety concern noted
                          </span>
                        )}
                        {apt.followUpOf && <span className="text-[10px] px-2 py-0.5 rounded-full border bg-blue-50 text-blue-800 border-blue-200">Follow-up</span>}
                      </div>
                      <div className="text-xs text-[#64748B]">
                        {apt.focusArea} · {apt.studentFaculty}, year {apt.studentYear}
                      </div>
                    </div>
                    <span className={`self-start text-xs font-bold px-3 py-1 rounded-full border ${status.cls}`}>{status.label}</span>
                  </div>
                  {apt.intakeNotes && <p className="text-xs text-[#172033] bg-white border border-slate-200 rounded-lg p-2.5">“{apt.intakeNotes}”</p>}
                  {apt.rating && (
                    <p className="text-xs text-[#64748B] flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-amber-500" /> Student rated {apt.rating}/5{apt.feedback ? `: “${apt.feedback}”` : ''}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {needsAttendance(apt) && (
                      <>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => act(apt.id + 'a', () => onRecordAttendance(apt.id, 'attended'))}
                          className="px-3 py-1.5 bg-[#16A34A] hover:bg-green-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 disabled:opacity-50"
                        >
                          <UserCheck className="w-3.5 h-3.5" /> Attended
                        </button>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => act(apt.id + 'n', () => onRecordAttendance(apt.id, 'no_show'))}
                          className="px-3 py-1.5 bg-white border border-amber-300 text-[#B45309] text-xs font-semibold rounded-lg flex items-center gap-1 disabled:opacity-50"
                        >
                          <UserX className="w-3.5 h-3.5" /> No-show
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openNotes(apt)}
                      className="px-3 py-1.5 bg-white border border-slate-200 text-xs font-semibold text-[#172033] rounded-lg flex items-center gap-1"
                    >
                      <FileText className="w-3.5 h-3.5" /> {apt.status === 'attended' ? 'Notes & follow-up' : 'Student summary'}
                    </button>
                    {(apt.status === 'attended' || apt.status === 'no_show') && (
                      <button
                        type="button"
                        onClick={() => onBookFollowUp(apt)}
                        className="px-3 py-1.5 bg-white border border-blue-200 text-xs font-semibold text-[#1D4ED8] rounded-lg flex items-center gap-1"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" /> Book follow-up
                      </button>
                    )}
                    {isUpcoming(apt) && !needsAttendance(apt) && (
                      <>
                        <button type="button" onClick={() => onReschedule(apt)} className="px-3 py-1.5 bg-white border border-slate-200 text-xs font-semibold rounded-lg">
                          Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => window.confirm('Cancel this appointment?') && act(apt.id + 'c', () => onCancel(apt.id))}
                          className="px-3 py-1.5 bg-white border border-rose-200 text-[#DC2626] text-xs font-semibold rounded-lg"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold font-heading text-[#172033]">{selected.studentName}</h3>
                <p className="text-xs text-[#64748B]">
                  {selected.formattedDate} {selected.formattedTime} · {selected.focusArea}
                </p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setSelected(null)} className="p-1 text-[#64748B] hover:text-[#172033]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Screening history</div>
              {selectedScreenings.length === 0 ? (
                <p className="text-xs text-[#64748B]">This student has not completed a well-being check.</p>
              ) : (
                <div className="space-y-2">
                  {selectedScreenings.slice(0, 3).map((s) => (
                    <div key={s.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">
                          {new Date(s.timestamp).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full border ${BAND[s.stressBand].cls}`}>
                          {BAND[s.stressBand].label} · index {s.pulseScore}
                        </span>
                      </div>
                      {s.contributingFactors && s.contributingFactors.length > 0 && (
                        <div className="text-[#64748B]">
                          {s.contributingFactors
                            .filter((f) => f.impact === 'elevating')
                            .map((f) => f.description)
                            .join(' · ') || 'No major stress factors'}
                        </div>
                      )}
                      {s.input.feelingText && <div className="italic">“{s.input.feelingText}”</div>}
                      {s.safetyFlag && <div className="text-[#B91C1C] font-semibold">Free text mentioned possible self-harm. Follow your safety protocol.</div>}
                    </div>
                  ))}
                  <p className="text-[11px] text-[#64748B]">Screening indicators support, but do not replace, your professional judgement.</p>
                </div>
              )}
            </div>

            {selected.status === 'attended' || selected.status === 'no_show' ? (
              <>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#172033]">Session notes (visible to counsellors only)</span>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={4}
                    className="w-full text-sm p-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-[#172033]">Follow-up requirement (shown to the student)</span>
                  <input
                    value={followUp}
                    onChange={(e) => setFollowUp(e.target.value)}
                    placeholder="e.g. Follow-up session in two weeks"
                    className="w-full text-sm p-3 rounded-xl border border-slate-200"
                  />
                </label>
                <label className="flex items-start gap-2 p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs cursor-pointer">
                  <input type="checkbox" checked={rescreen} onChange={(e) => setRescreen(e.target.checked)} className="mt-0.5 w-4 h-4" />
                  <span>
                    <span className="font-bold text-[#173B57] block">Ask the student to re-screen</span>
                    The student's dashboard will prompt them to take a new well-being check so progress can be compared.
                  </span>
                </label>
                {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#DC2626]">{error}</div>}
                <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setSelected(null)} className="px-4 py-2 text-sm text-[#64748B]">
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      act('notes', async () => {
                        await onSaveNotes(selected.id, { counsellorSessionNotes: notes, followUpRecommended: followUp, rescreeningRequested: rescreen });
                        setSelected(null);
                      })
                    }
                    className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl"
                  >
                    {busy === 'notes' ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-[#64748B] border-t border-slate-100 pt-3">Notes and follow-up can be added once attendance has been recorded.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
