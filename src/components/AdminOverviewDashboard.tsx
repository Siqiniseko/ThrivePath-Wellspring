import React, { useState } from 'react';
import type { UniversityAnalytics, UserAccount } from '../types/index.ts';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, ComposedChart, Line, Legend } from 'recharts';
import { Check, ShieldCheck, Cpu, RefreshCw } from 'lucide-react';

interface AdminOverviewDashboardProps {
  analytics: UniversityAnalytics | null;
  counsellors: UserAccount[];
  onApproveCounsellor: (id: string) => Promise<void>;
  onRejectCounsellor: (id: string) => Promise<void>;
  onOpenMLInfo: () => void;
  onOpenSafetyTests: () => void;
  onRefresh: () => Promise<void>;
}

const Card: React.FC<{ value: React.ReactNode; label: string; sub: string; cls?: string }> = ({ value, label, sub, cls = 'text-[#173B57]' }) => (
  <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-1">
    <div className={`text-3xl font-bold font-heading tabular-nums ${cls}`}>{value}</div>
    <div className="text-xs font-semibold text-[#172033]">{label}</div>
    <div className="text-[11px] text-[#64748B]">{sub}</div>
  </div>
);

export const AdminOverviewDashboard: React.FC<AdminOverviewDashboardProps> = ({
  analytics: a,
  counsellors,
  onApproveCounsellor,
  onRejectCounsellor,
  onOpenMLInfo,
  onOpenSafetyTests,
  onRefresh,
}) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (id: string, fn: () => Promise<void>) => {
    try {
      setBusy(id);
      setError(null);
      await fn();
    } catch (err: any) {
      setError(err?.message || 'Action failed.');
    } finally {
      setBusy(null);
    }
  };

  if (!a) {
    return <div className="text-sm text-[#64748B] text-center py-16">Loading analytics…</div>;
  }

  const rsSmall = a.reScreeningMetrics.studentsReScreened < 3;
  const dist = [
    { name: 'Low', value: a.stressBandDistribution.lowCount, pct: a.stressBandDistribution.lowPercent, color: '#16A34A' },
    { name: 'Medium', value: a.stressBandDistribution.moderateCount, pct: a.stressBandDistribution.moderatePercent, color: '#F59E0B' },
    { name: 'High', value: a.stressBandDistribution.highCount, pct: a.stressBandDistribution.highPercent, color: '#DC2626' },
  ];
  const outcomes = [
    { name: 'Attended', value: a.appointmentMetrics.attendedCount, color: '#16A34A' },
    { name: 'No-show', value: a.appointmentMetrics.noShowCount, color: '#F59E0B' },
    { name: 'Cancelled', value: a.appointmentMetrics.cancelledCount, color: '#64748B' },
    { name: 'Upcoming', value: a.appointmentMetrics.upcomingCount, color: '#2563EB' },
  ];
  const pending = counsellors.filter((c) => !c.approved);

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold font-heading text-[#172033]">Well-being overview</h1>
          <p className="text-sm text-[#64748B] mt-1">
            Aggregated and de-identified. Individual screening results are never shown to administrators.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onOpenMLInfo} className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-[#2563EB]" /> Model evaluation
          </button>
          <button type="button" onClick={onOpenSafetyTests} className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#16A34A]" /> Safety checks
          </button>
          <button
            type="button"
            onClick={() => act('refresh', onRefresh)}
            aria-label="Refresh"
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold"
          >
            <RefreshCw className={`w-4 h-4 ${busy === 'refresh' ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#DC2626]">{error}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card value={a.totalScreened} label="Students screened" sub={`${a.screeningRatePercent}% of ${a.totalStudents} registered students`} />
        <Card
          value={a.appointmentMetrics.totalBooked}
          label="Counselling appointments"
          sub={`${a.appointmentMetrics.upcomingCount} upcoming · ${a.appointmentMetrics.followUpsScheduled} follow-ups`}
          cls="text-[#2563EB]"
        />
        <Card
          value={`${a.appointmentMetrics.attendedPercent}%`}
          label="Attendance rate"
          sub={`${a.appointmentMetrics.attendedCount} attended · ${a.appointmentMetrics.noShowCount} no-shows`}
          cls="text-[#16A34A]"
        />
        <Card
          value={a.averageSatisfactionRating ?? '—'}
          label="Average session rating (1–5)"
          sub={`${a.feedbackCount} feedback responses`}
          cls="text-[#B45309]"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-3">
          <div>
            <h2 className="text-base font-bold font-heading text-[#172033]">Latest stress indicator per student</h2>
            <p className="text-xs text-[#64748B]">Most recent screening of each screened student</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dist} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} tickLine={false} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} tickLine={false} />
                <Tooltip formatter={(v: any, _n, p: any) => [`${v} students (${p.payload.pct}%)`, 'Students']} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {dist.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-3">
          <div>
            <h2 className="text-base font-bold font-heading text-[#172033]">Appointment outcomes</h2>
            <p className="text-xs text-[#64748B]">All appointments in the system</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={outcomes} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} tickLine={false} />
                <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={11} tickLine={false} />
                <Tooltip formatter={(v: any) => [`${v}`, 'Appointments']} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {outcomes.map((d) => (
                    <Cell key={d.name} fill={d.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-3">
          <div>
            <h2 className="text-base font-bold font-heading text-[#172033]">Weekly screenings and average stress index</h2>
            <p className="text-xs text-[#64748B]">
              Last 8 weeks. Stress index 0 = Low, 50 = Medium, 100 = High; the average is hidden for weeks with fewer than 3 screenings.
            </p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={a.weeklyTrend} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="week" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis yAxisId="idx" domain={[0, 100]} stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis yAxisId="n" orientation="right" allowDecimals={false} stroke="#94a3b8" fontSize={11} tickLine={false} />
                <Tooltip
                  formatter={(v: any, name: any) => (name === 'Avg stress index' && v == null ? ['hidden (<3 screenings)', name] : [v, name])}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="n" dataKey="screeningsCount" name="Screenings" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                <Line yAxisId="idx" type="monotone" dataKey="avgStressScore" name="Avg stress index" stroke="#2563EB" strokeWidth={2} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-4">
          <div>
            <h2 className="text-base font-bold font-heading text-[#172033]">Follow-up and re-screening</h2>
            <p className="text-xs text-[#64748B]">First vs latest screening for students who checked in more than once</p>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-2xl font-bold font-heading">{a.reScreeningMetrics.studentsReScreened}</div>
              <div className="text-[11px] text-[#64748B]">students re-screened</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="text-2xl font-bold font-heading text-[#15803D]">{rsSmall ? '—' : `${a.reScreeningMetrics.improvedOutcomePercent}%`}</div>
              <div className="text-[11px] text-[#64748B]">lower stress index</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-2xl font-bold font-heading">{rsSmall ? '—' : `${a.reScreeningMetrics.avgStressIndexChange > 0 ? '+' : ''}${a.reScreeningMetrics.avgStressIndexChange}`}</div>
              <div className="text-[11px] text-[#64748B]">avg index change</div>
            </div>
          </div>
          <p className="text-[11px] text-[#64748B] leading-relaxed">
            {rsSmall && 'Outcome figures appear once at least 3 students have re-screened, to protect privacy. '}
            These records describe changes over time only. They cannot show that counselling caused a change in stress.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-3">
        <h2 className="text-base font-bold font-heading text-[#172033]">By faculty</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-[#64748B] border-b border-slate-200">
              <tr>
                <th className="text-left py-2 font-semibold">Faculty</th>
                <th className="text-right py-2 font-semibold">Registered</th>
                <th className="text-right py-2 font-semibold">Screened</th>
                <th className="text-right py-2 font-semibold">High stress</th>
                <th className="text-right py-2 font-semibold">Avg index</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {a.facultyBreakdown.map((f) => (
                <tr key={f.faculty}>
                  <td className="py-2">{f.faculty}</td>
                  <td className="py-2 text-right tabular-nums">{f.totalStudents}</td>
                  <td className="py-2 text-right tabular-nums">{f.screenedStudents}</td>
                  <td className="py-2 text-right tabular-nums">{f.suppressed ? <span className="text-[#94A3B8]">hidden</span> : `${f.highStressPercent}%`}</td>
                  <td className="py-2 text-right tabular-nums">{f.suppressed ? <span className="text-[#94A3B8]">hidden</span> : f.avgScore}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-[#64748B]">Groups with fewer than 3 screened students are hidden to protect privacy.</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h2 className="text-base font-bold font-heading text-[#172033]">Counsellor accounts</h2>
          <p className="text-xs text-[#64748B]">
            {pending.length ? `${pending.length} application(s) waiting for approval.` : 'No applications waiting.'} Counsellors can only sign in once approved.
          </p>
        </div>
        <div className="space-y-3">
          {[...pending, ...counsellors.filter((c) => c.approved)].map((c) => (
            <div key={c.id} className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
              <div className="space-y-0.5">
                <div className="font-bold text-[#172033] flex items-center gap-2">
                  {c.fullName}
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${c.approved ? 'bg-emerald-100 text-[#15803D]' : 'bg-amber-100 text-[#B45309]'}`}>
                    {c.approved ? 'Approved' : 'Pending review'}
                  </span>
                </div>
                <div className="text-xs text-[#64748B]">
                  {c.title || 'Counsellor'} · {c.email}
                </div>
                {c.notes && <div className="text-xs text-[#64748B]">{c.notes}</div>}
              </div>
              {c.approved ? (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => window.confirm(`Revoke access for ${c.fullName}?`) && act(c.id, () => onRejectCounsellor(c.id))}
                  className="px-3 py-1.5 bg-slate-100 text-[#64748B] hover:text-[#DC2626] text-xs font-medium rounded-lg hover:bg-rose-50 self-end sm:self-center"
                >
                  Revoke access
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => act(c.id, () => onApproveCounsellor(c.id))}
                  className="px-3.5 py-1.5 bg-[#16A34A] text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 flex items-center gap-1.5 self-end sm:self-center disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" /> Approve
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
