import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Appointment } from '../types/index.ts';
import { SlotPicker } from './SlotPicker.tsx';

interface ScheduleModalProps {
  appointment: Appointment | null;
  isOpen: boolean;
  mode: 'reschedule' | 'follow_up';
  onClose: () => void;
  onConfirm: (appointment: Appointment, dateTime: string) => Promise<void>;
}

/** Reschedule an appointment, or (counsellor) book a follow-up session with the same student. */
export const RescheduleModal: React.FC<ScheduleModalProps> = ({ appointment, isOpen, mode, onClose, onConfirm }) => {
  const [dateTime, setDateTime] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDateTime(null);
    setLabel('');
    setError(null);
  }, [appointment?.id, isOpen]);

  if (!isOpen || !appointment) return null;

  const submit = async () => {
    if (!dateTime) return;
    try {
      setIsSubmitting(true);
      setError(null);
      await onConfirm(appointment, dateTime);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save the new time.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-[#F8FAFC]">
          <div>
            <h3 className="text-base font-bold font-heading text-[#172033]">
              {mode === 'reschedule' ? 'Reschedule appointment' : 'Book a follow-up session'}
            </h3>
            <p className="text-xs text-[#64748B]">
              {mode === 'reschedule'
                ? `Currently ${appointment.formattedDate} at ${appointment.formattedTime} with ${appointment.counsellorName}`
                : `With ${appointment.studentName} · ${appointment.focusArea}`}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-lg text-[#64748B] hover:bg-slate-200/60">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 space-y-5 overflow-y-auto">
          <SlotPicker
            counsellorId={appointment.counsellorId}
            value={dateTime}
            ignoreAppointmentId={mode === 'reschedule' ? appointment.id : undefined}
            onChange={(dt, l) => {
              setDateTime(dt);
              setLabel(l);
            }}
          />
          {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#DC2626]">{error}</div>}
          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            <span className="text-xs text-[#64748B]">{label || 'Choose a new time'}</span>
            <button
              type="button"
              disabled={!dateTime || isSubmitting}
              onClick={submit}
              className="px-5 py-2.5 bg-[#2563EB] hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl"
            >
              {isSubmitting ? 'Saving…' : mode === 'reschedule' ? 'Confirm new time' : 'Book follow-up'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
