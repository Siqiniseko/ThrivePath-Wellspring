import React from 'react';
import type { StudentProfile, ScreeningRecord, Appointment } from '../types/index.ts';
import { FileText, Activity, Heart, Calendar, RotateCcw, ArrowRight, ChevronRight, Star, AlertTriangle } from 'lucide-react';

interface StudentDashboardProps {
  student: StudentProfile | null;
  latestScreening: ScreeningRecord | null;
  appointments: Appointment[];
  onStartScreening: () => void;
  onBookAppointment: () => void;
  onNavigateTab: (tab: string) => void;
  onOpenCrisis: () => void;
  onCompleteRegistration: () => void;
  onGiveFeedback: (apt: Appointment) => void;
}

const BAND: Record<string, { label: string; cls: string }> = {
  low: { label: 'Low', cls: 'bg-emerald-100 text-emerald-800' },
  moderate: { label: 'Medium', cls: 'bg-amber-100 text-amber-800' },
  high: { label: 'High', cls: 'bg-rose-100 text-rose-800' },
  neutral: { label: 'Recorded', cls: 'bg-blue-100 text-blue-800' },
};

function greeting() {
  const h = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Johannesburg' }));
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  student,
  latestScreening,
  appointments,
  onStartScreening,
  onBookAppointment,
  onNavigateTab,
  onOpenCrisis,
  onCompleteRegistration,
  onGiveFeedback,
}) => {
  const firstName = student?.fullName?.split(' ')[0] || 'there';
  const hasScreened = Boolean(latestScreening);
  const band = latestScreening ? BAND[latestScreening.stressBand] : null;
  const upcoming = appointments.filter((a) => a.status === 'booked' || a.status === 'rescheduled');
  const next = upcoming[0];
  const attended = appointments.filter((a) => a.status === 'attended');
  const awaitingFeedback = attended.find((a) => !a.rating);
  const followUp = attended.find((a) => a.followUpRecommended);
  const registrationDone = student?.registrationStatus === 'completed';
  const rescreenDue = student?.screeningStatus === 'rescreening_due';
  const progress = student?.registrationProgressPercent ?? 0;

  const journey = [
    { label: 'Registration', done: registrationDone },
    { label: 'Well-being screening', done: hasScreened },
    { label: 'Stress feedback', done: hasScreened },
    { label: 'Counselling booking', done: appointments.length > 0 },
    { label: 'Attendance', done: attended.length > 0 },
    { label: 'Follow-up', done: Boolean(followUp) || appointments.some((a) => a.followUpOf) },
    { label: 'Re-screening', done: attended.length > 0 && Boolean(latestScreening) && latestScreening!.timestamp > (attended[attended.length - 1]?.dateTime || '') },
  ];
  const currentIndex = journey.findIndex((j) => !j.done);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="text-xs font-medium text-slate-500 mb-1">
            {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-[#0A2E23] tracking-tight">
            {greeting()}, {firstName}.
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">Your registration and well-being support, in one place.</p>
        </div>
        {student?.studentId && (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#D1F2E2] text-[#0A5737]">
            {student.studentId}
          </span>
        )}
      </div>

      {latestScreening?.safetyFlag && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 text-sm text-rose-950">
            <AlertTriangle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
            <span>If you are thinking about harming yourself, please reach out now. Free 24-hour support: 0800 567 567.</span>
          </div>
          <button type="button" onClick={onOpenCrisis} className="px-4 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-semibold shrink-0">
            Crisis contacts
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Registration */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 sm:p-7 border border-slate-200/90 shadow-2xs flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Registration</span>
              <FileText className="w-5 h-5 text-slate-400" />
            </div>
            <div className="text-4xl sm:text-5xl font-extrabold text-[#0A2E23] tracking-tight mb-4 tabular-nums">{progress}%</div>
            <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
              <div className="bg-[#0B3B2C] h-2 rounded-full transition-all duration-700" style={{ width: `${progress}%` }} />
            </div>
          </div>

          {!registrationDone ? (
            <div className="bg-[#FAFDFB] border border-emerald-100 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-[#0A2E23]">Final step: optional well-being check</div>
                <div className="text-xs text-slate-500 mt-0.5">Take the 3-minute check, or skip it. Either way your registration completes.</div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button type="button" onClick={onStartScreening} className="px-4 py-2 bg-[#0B3B2C] text-white text-xs font-semibold rounded-lg">
                  Take check
                </button>
                <button type="button" onClick={onCompleteRegistration} className="px-4 py-2 bg-slate-100 text-[#0A2E23] text-xs font-semibold rounded-lg">
                  Skip & finish
                </button>
              </div>
            </div>
          ) : rescreenDue || !hasScreened ? (
            <div className="bg-[#FAFDFB] border border-emerald-100 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-[#0A2E23]">{rescreenDue ? 'Your counsellor suggested a re-screening' : 'Well-being check available'}</div>
                <div className="text-xs text-slate-500 mt-0.5">Confidential and voluntary. It never affects your registration.</div>
              </div>
              <button type="button" onClick={onStartScreening} className="px-4 py-2 bg-[#0B3B2C] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0">
                Start check <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="text-xs text-slate-500">Registration complete. You can take a new well-being check at any time.</div>
          )}
        </div>

        {/* Stress indicator */}
        <div className="lg:col-span-5 bg-[#0B3B2C] text-white rounded-2xl p-6 sm:p-7 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-emerald-200 mb-3">
              <span className="text-[11px] font-bold uppercase tracking-wider">Latest stress indicator</span>
              <Activity className="w-5 h-5 text-emerald-400" />
            </div>
            {hasScreened && band ? (
              <>
                <div className="flex items-baseline gap-3 mb-2">
                  <span className="text-4xl font-extrabold tracking-tight">{band.label}</span>
                  <span className="text-sm text-emerald-200">index {latestScreening!.pulseScore}/100</span>
                </div>
                <p className="text-xs text-emerald-100/90 leading-relaxed">{latestScreening!.aiAnalysis.clinicalSummary}</p>
                <p className="text-[11px] text-emerald-200/80 mt-2">
                  Checked {new Date(latestScreening!.timestamp).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · Main area:{' '}
                  {latestScreening!.primaryIndicator}
                </p>
              </>
            ) : (
              <>
                <div className="text-4xl font-extrabold mb-2">—</div>
                <p className="text-xs text-emerald-100/90">Complete a well-being check to see your private result.</p>
              </>
            )}
          </div>
          <div className="pt-5">
            <button
              type="button"
              onClick={() => onNavigateTab('wellbeing')}
              className="px-4 py-2 bg-[#D1F2E2] hover:bg-[#bbf0d5] text-[#0A5737] text-xs font-bold rounded-lg flex items-center gap-1.5"
            >
              View details <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between min-h-40">
          <div>
            <div className="w-8 h-8 rounded-lg bg-[#E2F7EC] text-[#0A5737] flex items-center justify-center mb-3">
              <Heart className="w-4 h-4" />
            </div>
            <div className="text-[11px] font-semibold text-slate-400">Recommended support</div>
            <div className="text-sm font-bold text-[#0A2E23] mt-1">
              {!hasScreened
                ? 'Self-help tools are open to everyone'
                : latestScreening!.stressBand === 'high'
                ? 'Talk to a counsellor'
                : latestScreening!.stressBand === 'moderate'
                ? 'Counsellor or peer support circle'
                : 'Self-help tools'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => (hasScreened && latestScreening!.stressBand === 'high' ? onBookAppointment() : onNavigateTab('resources'))}
            className="text-xs font-semibold text-[#0B3B2C] flex items-center gap-1 mt-3"
          >
            {hasScreened && latestScreening!.stressBand === 'high' ? 'Book a session' : 'Open resources'} <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between min-h-40">
          <div>
            <div className="w-8 h-8 rounded-lg bg-[#E2F7EC] text-[#0A5737] flex items-center justify-center mb-3">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="text-[11px] font-semibold text-slate-400">Next appointment</div>
            <div className="text-sm font-bold text-[#0A2E23] mt-1">
              {next ? `${next.formattedDate}, ${next.formattedTime}` : 'No session booked'}
            </div>
            {next && <div className="text-xs text-slate-500">{next.counsellorName}</div>}
          </div>
          <button
            type="button"
            onClick={() => (next ? onNavigateTab('appointments') : onBookAppointment())}
            className="text-xs font-semibold text-[#0B3B2C] flex items-center gap-1 mt-3"
          >
            {next ? 'Manage appointments' : 'Book counselling'} <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between min-h-40">
          <div>
            <div className="w-8 h-8 rounded-lg bg-[#E2F7EC] text-[#0A5737] flex items-center justify-center mb-3">
              {awaitingFeedback ? <Star className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
            </div>
            <div className="text-[11px] font-semibold text-slate-400">{awaitingFeedback ? 'Feedback' : 'Follow-up'}</div>
            <div className="text-sm font-bold text-[#0A2E23] mt-1">
              {awaitingFeedback
                ? `How was your session on ${awaitingFeedback.formattedDate}?`
                : followUp?.followUpRecommended || 'Follow-up appears here after a session'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => (awaitingFeedback ? onGiveFeedback(awaitingFeedback) : onNavigateTab('history'))}
            className="text-xs font-semibold text-[#0B3B2C] flex items-center gap-1 mt-3"
          >
            {awaitingFeedback ? 'Rate your session' : 'View timeline'} <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <div className="text-sm font-bold text-[#0A2E23]">Your support journey</div>
          <div className="text-xs font-medium text-slate-400">
            {currentIndex === -1 ? 'All steps complete' : `Step ${currentIndex + 1} of ${journey.length}`}
          </div>
        </div>
        <ol className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {journey.map((item, i) => (
            <li
              key={item.label}
              className={`p-2.5 rounded-lg border text-center ${
                item.done
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-800'
                  : i === currentIndex
                  ? 'bg-[#0B3B2C] border-[#0B3B2C] text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
              }`}
            >
              <div className="text-[10px] font-bold uppercase opacity-80">Step {i + 1}</div>
              <div className="text-xs font-semibold mt-0.5">{item.label}</div>
            </li>
          ))}
        </ol>
        <p className="text-[11px] text-slate-400 mt-3">
          The model supports screening only. Qualified counsellors remain responsible for counselling and any intervention.
        </p>
      </div>
    </div>
  );
};
