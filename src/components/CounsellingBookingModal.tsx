import React, { useEffect, useState } from 'react';
import { useToast } from './ToastNotification.tsx';
import type { UserAccount, AppointmentModality, Appointment } from '../types/index.ts';
import { SlotPicker } from './SlotPicker.tsx';
import { X, ArrowRight, Check, CheckCircle2, Video, MapPin, Footprints } from 'lucide-react';

interface CounsellingBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  counsellors: UserAccount[];
  onConfirmBooking: (payload: {
    counsellorId: string;
    dateTime: string;
    modality: AppointmentModality;
    focusArea: string;
    intakeNotes?: string;
  }) => Promise<Appointment>;
  onViewAppointments: () => void;
}

const FOCUS_AREAS = [
  'Academic workload and stress',
  'Exam or test anxiety',
  'Sleep and energy',
  'Family or relationships',
  'Finances or basic needs',
  'Adjusting to university',
  'Something else',
];

const MODALITY_LABEL: Record<AppointmentModality, string> = {
  in_person: 'In person (Student Wellness Centre)',
  video: 'Video call',
  walk_and_talk: 'Walk & talk on campus',
};

function icsDate(iso: string) {
  return iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export const CounsellingBookingModal: React.FC<CounsellingBookingModalProps> = ({
  isOpen,
  onClose,
  counsellors,
  onConfirmBooking,
  onViewAppointments,
}) => {
  const { showToast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3 | 'confirmed'>(1);
  const [counsellor, setCounsellor] = useState<UserAccount | null>(null);
  const [dateTime, setDateTime] = useState<string | null>(null);
  const [slotLabel, setSlotLabel] = useState('');
  const [modality, setModality] = useState<AppointmentModality>('in_person');
  const [focusArea, setFocusArea] = useState(FOCUS_AREAS[0]);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<Appointment | null>(null);

  const available = counsellors.filter((c) => c.approved);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setCounsellor(available[0] || null);
      setDateTime(null);
      setSlotLabel('');
      setNotes('');
      setError(null);
      setBooked(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const confirm = async () => {
    if (!counsellor || !dateTime) return;
    try {
      setIsSubmitting(true);
      setError(null);
      const apt = await onConfirmBooking({ counsellorId: counsellor.id, dateTime, modality, focusArea, intakeNotes: notes.trim() });
      setBooked(apt);
      setStep('confirmed');
    } catch (err: any) {
      setError(err?.message || 'Booking failed. Please try again.');
      if (/booked|passed/i.test(err?.message || '')) {
        setDateTime(null);
        setStep(2);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const downloadCalendar = () => {
    if (!booked) return;
    const end = new Date(new Date(booked.dateTime).getTime() + 50 * 60000).toISOString();
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ThrivePath//Wellspring//EN',
      'BEGIN:VEVENT',
      `UID:${booked.id}@thrivepath`,
      `DTSTAMP:${icsDate(new Date().toISOString())}`,
      `DTSTART:${icsDate(booked.dateTime)}`,
      `DTEND:${icsDate(end)}`,
      `SUMMARY:Counselling session with ${booked.counsellorName}`,
      `LOCATION:${booked.modality === 'in_person' ? 'Student Wellness Centre' : MODALITY_LABEL[booked.modality]}`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'counselling-appointment.ics';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Calendar file downloaded.', 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-[#F8FAFC]">
          <span className="text-xs font-semibold text-[#173B57] uppercase tracking-wider">
            {step === 'confirmed' ? 'Booking confirmed' : `Step ${step} of 3 · Book counselling`}
          </span>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-lg text-[#64748B] hover:bg-slate-200/60">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#DC2626]">{error}</div>}

          {step === 1 && (
            <>
              <div>
                <h2 className="text-xl font-bold font-heading text-[#172033]">Choose a counsellor</h2>
                <p className="text-xs text-[#64748B] mt-1">All sessions are free and confidential.</p>
              </div>
              {available.length === 0 ? (
                <p className="text-sm text-[#64748B]">No counsellors are available right now. Please try again later or use the crisis line if you need urgent help.</p>
              ) : (
                <div className="space-y-2.5">
                  {available.map((c) => {
                    const sel = counsellor?.id === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={sel}
                        onClick={() => setCounsellor(c)}
                        className={`w-full text-left p-4 rounded-xl border flex items-center justify-between ${
                          sel ? 'border-[#2563EB] bg-blue-50/70 ring-1 ring-[#2563EB]' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-[#173B57] text-white flex items-center justify-center font-bold text-xs">
                            {c.fullName.replace(/^Dr\.?\s*/, '').charAt(0)}
                          </div>
                          <div>
                            <div className="text-sm font-bold text-[#172033]">{c.fullName}</div>
                            <div className="text-xs text-[#64748B]">{c.title || 'Counsellor'}</div>
                          </div>
                        </div>
                        {sel && <Check className="w-4 h-4 text-[#2563EB]" />}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!counsellor}
                  onClick={() => setStep(2)}
                  className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl flex items-center gap-1.5"
                >
                  Choose a time <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </>
          )}

          {step === 2 && counsellor && (
            <>
              <div>
                <h2 className="text-xl font-bold font-heading text-[#172033]">Choose a time</h2>
                <p className="text-xs text-[#64748B] mt-1">Sessions last 50 minutes. Greyed-out times are already booked.</p>
              </div>
              <SlotPicker
                counsellorId={counsellor.id}
                value={dateTime}
                onChange={(dt, l) => {
                  setDateTime(dt);
                  setSlotLabel(l);
                  setError(null);
                }}
              />
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <span className="text-xs font-semibold text-[#172033] block">Session format</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['in_person', 'In person', MapPin],
                      ['video', 'Video call', Video],
                      ['walk_and_talk', 'Walk & talk', Footprints],
                    ] as const
                  ).map(([value, label, Icon]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={modality === value}
                      onClick={() => setModality(value)}
                      className={`p-3 rounded-xl border text-xs flex flex-col items-center gap-1.5 ${
                        modality === value ? 'border-[#2563EB] bg-blue-50 text-[#173B57] font-semibold' : 'border-slate-200 text-[#64748B] hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setStep(1)} className="px-4 py-2 text-sm font-medium text-[#172033] hover:bg-slate-100 rounded-xl">
                  Back
                </button>
                <button
                  type="button"
                  disabled={!dateTime}
                  onClick={() => setStep(3)}
                  className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl flex items-center gap-1.5"
                >
                  Review <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </>
          )}

          {step === 3 && counsellor && (
            <>
              <h2 className="text-xl font-bold font-heading text-[#172033]">Confirm appointment</h2>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#172033]">What would you like to talk about?</span>
                <select value={focusArea} onChange={(e) => setFocusArea(e.target.value)} className="w-full text-sm p-3 rounded-xl border border-slate-200 bg-white">
                  {FOCUS_AREAS.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-[#172033]">
                  Anything you'd like the counsellor to know beforehand? <span className="font-normal text-[#64748B]">(optional)</span>
                </span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  className="w-full text-sm p-3 rounded-xl border border-slate-200"
                />
              </label>
              <div className="bg-[#F8FAFC] rounded-2xl border border-slate-200 p-4 space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-[#64748B]">Counsellor</span>
                  <span className="font-semibold text-right">{counsellor.fullName}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#64748B]">When</span>
                  <span className="font-semibold text-right">{slotLabel}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[#64748B]">Format</span>
                  <span className="font-semibold text-right">{MODALITY_LABEL[modality]}</span>
                </div>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Your counsellor will be able to see your well-being check results to prepare for the session.
              </p>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setStep(2)} className="px-4 py-2 text-sm font-medium text-[#172033] hover:bg-slate-100 rounded-xl">
                  Back
                </button>
                <button
                  type="button"
                  onClick={confirm}
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl"
                >
                  {isSubmitting ? 'Booking…' : 'Confirm appointment'}
                </button>
              </div>
            </>
          )}

          {step === 'confirmed' && booked && (
            <div className="text-center space-y-5 py-2">
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-[#16A34A] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h2 className="text-2xl font-bold font-heading text-[#172033]">Appointment confirmed</h2>
                <p className="text-sm text-[#64748B]">You'll find it under Appointments. You can reschedule or cancel there.</p>
              </div>
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 max-w-sm mx-auto">
                <div className="text-lg font-bold font-heading text-[#173B57]">{booked.formattedDate}</div>
                <div className="text-base font-semibold">{booked.formattedTime}</div>
                <div className="text-xs text-[#64748B] mt-2">
                  {booked.counsellorName} · {MODALITY_LABEL[booked.modality]}
                </div>
              </div>
              <div className="space-y-2.5 max-w-sm mx-auto">
                <button type="button" onClick={downloadCalendar} className="w-full py-3 bg-slate-100 hover:bg-slate-200/80 text-sm font-semibold rounded-xl">
                  Add to calendar (.ics)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewAppointments();
                  }}
                  className="w-full py-3 bg-[#2563EB] hover:bg-blue-700 text-white text-sm font-semibold rounded-xl"
                >
                  View my appointments
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
