import React from 'react';
import type { ScreeningRecord, Appointment } from '../types/index.ts';
import { ArrowRight } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from 'recharts';

interface HistoryTimelineViewProps {
  screenings: ScreeningRecord[];
  appointments: Appointment[];
  rescreeningDue: boolean;
  onStartReScreening: () => void;
}

const BAND: Record<string, { label: string; cls: string; dot: string }> = {
  low: { label: 'Low', cls: 'text-emerald-800 bg-emerald-50 border-emerald-200', dot: 'bg-[#16A34A]' },
  moderate: { label: 'Medium', cls: 'text-amber-800 bg-amber-50 border-amber-200', dot: 'bg-[#F59E0B]' },
  high: { label: 'High', cls: 'text-rose-800 bg-rose-50 border-rose-200', dot: 'bg-[#DC2626]' },
  neutral: { label: 'Recorded', cls: 'text-blue-800 bg-blue-50 border-blue-200', dot: 'bg-[#2563EB]' },
};

const STATUS: Record<string, string> = {
  booked: 'Booked',
  rescheduled: 'Rescheduled',
  attended: 'Attended',
  no_show: 'Missed',
  cancelled: 'Cancelled',
};

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export const HistoryTimelineView: React.FC<HistoryTimelineViewProps> = ({ screenings, appointments, rescreeningDue, onStartReScreening }) => {
  const chronological = [...screenings].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const latest = screenings[0];

  type Event =
    | { kind: 'screening'; at: string; s: ScreeningRecord; index: number }
    | { kind: 'appointment'; at: string; a: Appointment };
  const events: Event[] = [
    ...chronological.map((s, index) => ({ kind: 'screening' as const, at: s.timestamp, s, index })),
    ...appointments.map((a) => ({ kind: 'appointment' as const, at: a.dateTime, a })),
  ].sort((x, y) => y.at.localeCompare(x.at));

  const trend = chronological.map((s) => ({
    date: new Date(s.timestamp).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
    index: s.pulseScore,
    band: BAND[s.stressBand].label,
  }));

  return (
    <div className="space-y-8 max-w-3xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold font-heading text-[#172033]">My well-being journey</h1>
        <p className="text-sm text-[#64748B] mt-1">Your screenings, counselling sessions and follow-ups over time.</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 shadow-2xs space-y-4">
        <span className="text-xs font-bold uppercase tracking-wider text-[#2563EB]">{rescreeningDue ? 'Re-screening requested' : 'Check in again'}</span>
        <p className="text-sm text-[#64748B] leading-relaxed">
          {latest
            ? `Your last well-being check was on ${fmt(latest.timestamp)}. ${
                rescreeningDue ? 'Your counsellor asked you to check in again so you can both see how things have changed.' : 'You can check in again at any time.'
              }`
            : 'You have not completed a well-being check yet.'}
        </p>
        <button
          type="button"
          onClick={onStartReScreening}
          className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2"
        >
          {latest ? 'Start re-screening' : 'Start well-being check'} <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {trend.length > 1 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Stress index over time</div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={11} tickLine={false} />
                <ReferenceLine y={50} stroke="#F59E0B" strokeDasharray="4 4" />
                <Tooltip formatter={(v: any, _n, p: any) => [`${v} (${p.payload.band})`, 'Stress index']} />
                <Line type="monotone" dataKey="index" stroke="#2563EB" strokeWidth={2} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[11px] text-[#64748B]">0 means the model is confident your stress is Low, 50 Medium, 100 High. Lower is better.</p>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-2xs space-y-6">
        <div className="text-xs font-bold uppercase tracking-wider text-[#64748B] pb-2 border-b border-slate-100">Timeline</div>
        {events.length === 0 ? (
          <p className="text-sm text-[#64748B]">Nothing yet. Your screenings and sessions will appear here.</p>
        ) : (
          <ol className="relative pl-6 space-y-7 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200">
            {events.map((e) =>
              e.kind === 'screening' ? (
                <li key={e.s.id} className="relative space-y-1">
                  <div className={`absolute -left-6 top-1 w-3.5 h-3.5 rounded-full ring-4 ring-white ${BAND[e.s.stressBand].dot}`} />
                  <div className="text-xs font-bold uppercase tracking-wide text-[#64748B]">{fmt(e.at)}</div>
                  <div className="text-base font-bold text-[#172033] font-heading">{e.index === 0 ? 'First well-being check' : 'Re-screening'}</div>
                  <span className={`text-sm font-medium inline-block px-2.5 py-0.5 rounded-md border ${BAND[e.s.stressBand].cls}`}>
                    {BAND[e.s.stressBand].label} stress · index {e.s.pulseScore}
                    {typeof e.s.previousScoreDelta === 'number' && ` (${e.s.previousScoreDelta > 0 ? '+' : ''}${e.s.previousScoreDelta})`}
                  </span>
                  <p className="text-xs text-[#64748B] pt-1">Main area: {e.s.primaryIndicator}</p>
                </li>
              ) : (
                <li key={e.a.id} className="relative space-y-1">
                  <div className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full ring-4 ring-white bg-[#173B57]" />
                  <div className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
                    {e.a.formattedDate} · {e.a.formattedTime}
                  </div>
                  <div className="text-base font-bold text-[#172033] font-heading">
                    {e.a.followUpOf ? 'Follow-up session' : 'Counselling session'} with {e.a.counsellorName}
                  </div>
                  <span className="text-sm font-medium inline-block px-2.5 py-0.5 rounded-md border border-slate-200 bg-slate-50">{STATUS[e.a.status]}</span>
                  {e.a.followUpRecommended && <p className="text-xs text-blue-800 pt-1">Follow-up: {e.a.followUpRecommended}</p>}
                  {e.a.rating && <p className="text-xs text-[#64748B]">You rated this session {e.a.rating}/5</p>}
                </li>
              )
            )}
          </ol>
        )}
      </div>
    </div>
  );
};
